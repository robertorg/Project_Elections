import json
import logging
import threading
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Optional

from config import ROOT_DIR, STORE_DIR

logger = logging.getLogger(__name__)

# ── Paths ─────────────────────────────────────────────────────────────────────

STATUS_PATH    = STORE_DIR / "actas_status.json"
ACTAS_DATA_DIR = ROOT_DIR / "Actas_Data"

_TOTAL_DISTRICTS = 1874

# ── Internal state ─────────────────────────────────────────────────────────────

_dl_thread: Optional[threading.Thread] = None
_halt        = threading.Event()
_mutex       = threading.Lock()
_status: dict = {}
_pending_init = False

# ── Status helpers ─────────────────────────────────────────────────────────────

def _blank_status() -> dict:
    return {
        "status":           "idle",
        "triggered_at_pct": None,
        "session_date":     None,
        "started_at":       None,
        "completed_at":     None,
        "last_updated":     None,
        "progress": {
            "completed_districts": 0,
            "total_districts":     _TOTAL_DISTRICTS,
            "total_downloaded":    0,
            "total_errors":        0,
            "total_skipped":       0,
            "current_location":    None,
            "eta_seconds":         None,
        },
        "history": [],
    }


def _read_status() -> dict:
    if STATUS_PATH.exists():
        try:
            with open(STATUS_PATH, encoding="utf-8") as f:
                data = json.load(f)
            base = _blank_status()
            for k, v in base.items():
                data.setdefault(k, v)
            data["progress"].setdefault("total_districts", _TOTAL_DISTRICTS)
            return data
        except Exception:
            pass
    return _blank_status()


def _flush_status() -> None:
    _status["last_updated"] = datetime.now(timezone.utc).isoformat()
    try:
        STATUS_PATH.parent.mkdir(parents=True, exist_ok=True)
        with open(STATUS_PATH, "w", encoding="utf-8") as f:
            json.dump(_status, f, indent=2, ensure_ascii=False)
    except Exception as exc:
        logger.warning("[ACTAS] Could not save status: %s", exc)


def _scraper_progress() -> dict:
    state_path = ACTAS_DATA_DIR / "download_state.json"
    if not state_path.exists():
        return {}
    try:
        with open(state_path, encoding="utf-8") as f:
            data = json.load(f)
        completed = data.get("completed_keys", [])
        return {
            "completed_districts": len(completed),
            "total_downloaded":    data.get("total_downloaded", 0),
            "total_errors":        data.get("total_errors", 0),
            "total_skipped":       data.get("total_skipped", 0),
            "current_location":    completed[-1] if completed else None,
        }
    except Exception:
        return {}


# ── Public: get_status ────────────────────────────────────────────────────────

def get_status() -> dict:
    with _mutex:
        s = dict(_status)
        s["progress"] = dict(_status["progress"])

    if s.get("status") == "downloading":
        prog = _scraper_progress()
        if prog:
            s["progress"].update(prog)
            started = s.get("started_at")
            done    = s["progress"].get("completed_districts", 0)
            total   = s["progress"].get("total_districts", _TOTAL_DISTRICTS)
            if started and done > 0:
                try:
                    elapsed = (
                        datetime.now(timezone.utc)
                        - datetime.fromisoformat(started)
                    ).total_seconds()
                    pending  = max(total - done, 0)
                    eta_secs = int(elapsed / done * pending)
                    s["progress"]["eta_seconds"] = eta_secs
                    s["progress"]["eta_human"]   = str(timedelta(seconds=eta_secs))
                except Exception:
                    pass

    return s


# ── Download thread ────────────────────────────────────────────────────────────

def _download_worker(trigger_pct: float, resume: bool) -> None:
    global _status

    from ImageRecognition.acta_scraper import ActaScraper

    logger.info(
        "[ACTAS] Download thread starting (int_pct=%d%%, resume=%s)",
        int(trigger_pct), resume,
    )

    outcome: str = "error"
    scraper: Optional[ActaScraper] = None

    try:
        if not resume:
            state_path = ACTAS_DATA_DIR / "download_state.json"
            if state_path.exists():
                state_path.unlink()
                logger.info("[ACTAS] Cleared old download state (fresh start)")

        scraper = ActaScraper(
            output_dir=ACTAS_DATA_DIR,
            headless=True,
            rate_limit=0.25,
        )
        scraper.setup()

        with _mutex:
            _status["session_date"] = scraper.session_date
            _flush_status()

        logger.info("[ACTAS] Scraper ready, session=%s", scraper.session_date)

        scraper.run_peru()
        if not _halt.is_set():
            scraper.run_abroad()

        outcome = "completed" if not _halt.is_set() else "interrupted"
        with _mutex:
            _status.pop("error", None)

    except Exception as exc:
        logger.error("[ACTAS] Download error: %s", exc, exc_info=True)
        with _mutex:
            _status["error"] = str(exc)

    finally:
        if scraper:
            try:
                scraper.cleanup()
            except Exception:
                pass

    prog = _scraper_progress()

    with _mutex:
        _status["status"]       = outcome
        _status["completed_at"] = datetime.now(timezone.utc).isoformat()
        if prog:
            _status["progress"].update(prog)
        _status["progress"]["current_location"] = None
        _status["progress"]["eta_seconds"]      = 0 if outcome == "completed" else None
        _status["history"].append({
            "pct_trigger":      int(trigger_pct),
            "started_at":       _status["started_at"],
            "completed_at":     _status["completed_at"],
            "total_downloaded": prog.get("total_downloaded", 0),
            "result":           outcome,
        })
        _flush_status()

    logger.info("[ACTAS] Download thread finished with status=%s", outcome)


# ── Public: notify_pct_change ─────────────────────────────────────────────────

def notify_pct_change(new_pct: float) -> None:
    global _dl_thread, _status, _pending_init

    new_int = int(new_pct)

    with _mutex:
        cur_status       = _status.get("status", "idle")
        last_trigger_int = _status.get("triggered_at_pct")
        first_dl         = _pending_init

    if cur_status == "downloading" and _dl_thread and _dl_thread.is_alive():
        return

    state_path   = ACTAS_DATA_DIR / "download_state.json"
    should_start = False
    resume       = False

    if first_dl:
        should_start = True
        resume       = False

    elif cur_status == "interrupted":
        should_start = True
        resume       = state_path.exists() and (last_trigger_int == new_int)

    elif last_trigger_int is None or last_trigger_int != new_int:
        should_start = True
        resume       = False

    if not should_start:
        return

    if not resume and state_path.exists():
        state_path.unlink()
        logger.info("[ACTAS] Cleared stale download state")

    with _mutex:
        _pending_init                        = False
        _status["status"]                    = "downloading"
        _status["triggered_at_pct"]          = new_int
        _status["started_at"]                = datetime.now(timezone.utc).isoformat()
        _status["completed_at"]              = None
        if not resume:
            _status["progress"] = _blank_status()["progress"]
        _flush_status()

    _halt.clear()
    _dl_thread = threading.Thread(
        target=_download_worker,
        args=(new_pct, resume),
        name="actas-downloader",
        daemon=True,
    )
    _dl_thread.start()

    action = "Resuming" if resume else "Starting fresh"
    logger.info("[ACTAS] %s download (int_pct=%d%%)", action, new_int)


# ── Public: lifecycle ─────────────────────────────────────────────────────────

def start() -> None:
    global _status, _pending_init

    _status = _read_status()
    cur_status = _status.get("status", "idle")

    if cur_status == "downloading":
        with _mutex:
            _status["status"] = "interrupted"
            _flush_status()
        logger.info("[ACTAS] Found in-progress download at startup — will resume on next tick")

    elif cur_status == "idle" and not _status.get("triggered_at_pct"):
        _pending_init = True
        logger.info("[ACTAS] No prior download found — will start on first scheduler tick")

    logger.info("[ACTAS] Controller initialized (status=%s)", _status.get("status"))


def stop() -> None:
    global _pending_init
    _halt.set()
    if _dl_thread and _dl_thread.is_alive():
        logger.info("[ACTAS] Waiting for download thread…")
        _dl_thread.join(timeout=15)
    _pending_init = False
    logger.info("[ACTAS] Controller stopped.")
