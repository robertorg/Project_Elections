import logging
import random
import threading
import time
from datetime import datetime, timedelta, timezone
from typing import Optional

import fetcher
import processor
import storage
import predictor
from AI.rag import retrieval_engine
from config import (
    DEPT_MAP,
    ELECTION_REGISTRY,
    SAVE_THRESHOLD,
    INTERVAL_SECS,
    JITTER_SECS,
    ubigeo_for,
)

logger = logging.getLogger(__name__)

# ── Internal state ─────────────────────────────────────────────────────────
_worker_thread: Optional[threading.Thread] = None
_shutdown   = threading.Event()
_current_pct: Optional[float] = None
_mutex      = threading.Lock()
_polled_at:  Optional[datetime] = None
_changed_at: Optional[datetime] = None
_poll_due:   Optional[datetime] = None


def _recover_pct() -> Optional[float]:
    meta = storage.load_registry()
    pct  = meta.get("elections", {}).get("presidential", {}).get("last_actas_pct")
    if pct is not None:
        return pct
    hdir = storage._history_path("presidential")
    if hdir.exists():
        files = sorted(hdir.glob("*.json"))
        if files:
            data = storage._fetch(files[-1])
            if data:
                return data.get("actas", {}).get("actas_contabilizadas_pct")
    return None


# ── Core poll helpers ──────────────────────────────────────────────────────

def _update_election(key: str) -> Optional[float]:
    cfg = ELECTION_REGISTRY[key]
    if cfg.get("skip_national"):
        logger.debug("[POLL] Skipping national for %s (multi-district).", key)
        return None
    try:
        raw = fetcher.fetch_national_data(key)
    except Exception as exc:
        logger.error("[POLL] fetch_national_data(%s) failed: %s", key, exc)
        return None

    snap = processor.create_snapshot(
        election_key   = key,
        election_label = cfg["label"],
        scope          = "national",
        raw_totales    = raw["totales"],
        raw_participantes = raw["participantes"],
    )
    pct = processor.counted_pct(snap)
    storage.write_current(key, snap)

    meta     = storage.load_registry()
    prev_pct = meta.get("elections", {}).get(key, {}).get("last_actas_pct")
    if prev_pct is None or abs(pct - prev_pct) >= SAVE_THRESHOLD:
        storage.write_checkpoint(key, snap, pct)
        try:
            storage.update_timeline(key)
        except Exception as exc:
            logger.error("[POLL] Timeline rebuild failed for %s: %s", key, exc)
        meta["elections"][key]["snapshot_count"] = (
            meta["elections"][key].get("snapshot_count", 0) + 1
        )
        logger.info("[POLL] %s checkpoint at %.3f%%", key, pct)
    else:
        logger.debug("[POLL] %s pct unchanged (%.3f%%), skipping checkpoint.", key, pct)

    meta["elections"][key]["last_actas_pct"]     = pct
    meta["elections"][key]["last_snapshot_time"] = snap["snapshot_time"]
    storage.save_registry(meta)
    logger.info("[POLL] %s current.json saved. actas=%.3f%%", key, pct)
    return pct


def _update_regions(key: str) -> None:
    cfg = ELECTION_REGISTRY[key]
    for dept_id, dept_name in DEPT_MAP.items():
        ubigeo = ubigeo_for(dept_id)
        try:
            raw = fetcher.fetch_geo_data(key, "region", ubigeo)
        except Exception as exc:
            logger.warning("[POLL] region %s (%s) failed: %s", dept_name, ubigeo, exc)
            continue
        snap = processor.create_snapshot(
            election_key      = key,
            election_label    = cfg["label"],
            scope             = f"region:{ubigeo}:{dept_name}",
            raw_totales       = raw["totales"],
            raw_participantes = raw["participantes"],
        )
        storage.write_geo(key, "regions", ubigeo, snap)
        logger.debug("[POLL] %s region %s saved.", key, dept_name)
        time.sleep(0.3)

    try:
        raw_ov = fetcher.fetch_overseas_data(key)
        ov_snap = processor.create_snapshot(
            election_key      = key,
            election_label    = cfg["label"],
            scope             = "abroad",
            raw_totales       = raw_ov["totales"],
            raw_participantes = raw_ov["participantes"],
        )
        storage.write_overseas(key, ov_snap)
        logger.info("[POLL] %s overseas saved.", key)
    except Exception as exc:
        logger.warning("[POLL] overseas(%s) failed: %s", key, exc)


def _try_predict() -> None:
    try:
        predictor.generate_forecast()
    except Exception as exc:
        logger.error("[POLL] Prediction failed: %s", exc, exc_info=True)


def _refresh_all() -> None:
    logger.info("[POLL] Starting full refresh…")
    results = []
    for key in ELECTION_REGISTRY:
        pct = _update_election(key)
        if pct is not None:
            results.append(pct)

    _update_regions("presidential")

    meta = storage.load_registry()
    meta["last_full_fetch"] = datetime.now(timezone.utc).isoformat()
    storage.save_registry(meta)

    _try_predict()

    if results:
        logger.info("[POLL] Full refresh done. presidential≈%.3f%%", results[0])


# ── Poll loop ──────────────────────────────────────────────────────────────

def _sample_pct() -> Optional[float]:
    try:
        totals = fetcher.quick_fetch_totals("presidential")
        return float(totals.get("actasContabilizadas", 0.0))
    except Exception as exc:
        logger.warning("[POLL] Quick check failed: %s", exc)
        return None


def _run_loop() -> None:
    global _current_pct, _polled_at, _changed_at, _poll_due

    logger.info("[POLL] Thread started (interval=%ds).", INTERVAL_SECS)

    with _mutex:
        if _current_pct is None:
            _current_pct = _recover_pct()
            if _current_pct is not None:
                logger.info("[POLL] Restored pct=%.3f%% from registry.", _current_pct)

    while not _shutdown.is_set():
        try:
            now = datetime.now(timezone.utc)
            with _mutex:
                _polled_at = now
                if _poll_due is None or _poll_due <= now:
                    _poll_due = now + timedelta(seconds=INTERVAL_SECS)

            sampled = _sample_pct()
            if sampled is None:
                logger.warning("[POLL] Could not read actas %%, retrying next tick.")
            else:
                logger.info("[POLL] Sampled actas=%.3f%%", sampled)
                try:
                    import actas_controller
                    actas_controller.notify_pct_change(sampled)
                except Exception as exc:
                    logger.warning("[POLL] actas notify failed: %s", exc)

                with _mutex:
                    prev = _current_pct
                changed = prev is None or abs(sampled - prev) >= SAVE_THRESHOLD
                if changed:
                    logger.info(
                        "[POLL] Change detected: %.3f%% → %.3f%%. Running full refresh.",
                        prev or 0.0, sampled,
                    )
                    _refresh_all()
                    retrieval_engine.schedule_rebuild()
                    with _mutex:
                        _current_pct = sampled
                        _changed_at  = datetime.now(timezone.utc)
                    logger.info("[POLL] Refresh done. New pct=%.3f%%", sampled)
                else:
                    logger.info("[POLL] No change (%.3f%%). Skipping refresh.", sampled)

        except Exception as exc:
            logger.error("[POLL] Unhandled error: %s", exc, exc_info=True)

        wait = INTERVAL_SECS + random.randint(-JITTER_SECS, JITTER_SECS)
        wait = max(wait, 10)
        with _mutex:
            _poll_due = datetime.now(timezone.utc) + timedelta(seconds=wait)
        logger.info(
            "[POLL] Next check in %ds (at %s)", wait, _poll_due.strftime("%H:%M:%S")
        )
        for _ in range(wait):
            if _shutdown.is_set():
                break
            time.sleep(1)

    logger.info("[POLL] Thread exiting.")


# ── Status ─────────────────────────────────────────────────────────────────

def scheduler_status() -> dict:
    with _mutex:
        polled  = _polled_at
        changed = _changed_at
        due     = _poll_due
    return {
        "poll_interval_seconds":  INTERVAL_SECS,
        "poll_jitter_seconds":    JITTER_SECS,
        "last_check_time":        polled.isoformat() if polled else None,
        "next_check_time":        due.isoformat() if due else None,
        "last_change_detected":   changed.isoformat() if changed else None,
        "is_running":             _worker_thread is not None and _worker_thread.is_alive(),
    }


# ── Lifecycle ──────────────────────────────────────────────────────────────

def _sync_timeline() -> None:
    try:
        meta        = storage.load_registry()
        current_pct = meta.get("elections", {}).get("presidential", {}).get("last_actas_pct")
        if current_pct is None:
            return
        timeline    = storage._fetch(storage._race_path("presidential") / "timeline.json")
        tl_pct      = timeline["cuts"][-1]["actas_pct"] if timeline and timeline.get("cuts") else None
        if tl_pct is None or abs(current_pct - tl_pct) >= 0.001:
            logger.info(
                "[TIMELINE] Stale detected (tl=%.3f%% vs current=%.3f%%). Rebuilding…",
                tl_pct or 0, current_pct,
            )
            storage.update_timeline("presidential")
    except Exception as exc:
        logger.error("[TIMELINE] Startup rebuild failed: %s", exc)


def start() -> None:
    global _worker_thread
    if _worker_thread and _worker_thread.is_alive():
        logger.warning("[POLL] Already running.")
        return
    _shutdown.clear()
    _worker_thread = threading.Thread(
        target=_run_loop, name="onpe-poll-worker", daemon=True
    )
    _worker_thread.start()
    logger.info("[POLL] Started.")
    threading.Thread(target=_sync_timeline,  name="timeline-boot",    daemon=True).start()
    threading.Thread(target=_try_predict,    name="predictor-boot",   daemon=True).start()


def stop() -> None:
    _shutdown.set()
    if _worker_thread:
        _worker_thread.join(timeout=10)
    fetcher.release_browser()
    logger.info("[POLL] Stopped.")


def force_refresh() -> None:
    global _current_pct
    logger.info("[POLL] Manual refresh triggered.")
    try:
        _refresh_all()
        retrieval_engine.schedule_rebuild()
        with _mutex:
            _current_pct = _recover_pct()
    except Exception as exc:
        logger.error("[POLL] Manual refresh failed: %s", exc, exc_info=True)
        raise


def on_demand_geo(key: str, level: str, ubigeo: str) -> dict:
    cfg  = ELECTION_REGISTRY[key]
    raw  = fetcher.fetch_geo_data(key, level, ubigeo)
    snap = processor.create_snapshot(
        election_key      = key,
        election_label    = cfg["label"],
        scope             = f"{level}:{ubigeo}",
        raw_totales       = raw["totales"],
        raw_participantes = raw["participantes"],
    )
    storage.write_geo(key, f"{level}s", ubigeo, snap)
    return snap
