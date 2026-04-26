import json
import logging
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Optional

from config import STORE_DIR, ELECTION_REGISTRY

logger = logging.getLogger(__name__)

# ── Path helpers ───────────────────────────────────────────────────────────

def _race_path(key: str) -> Path:
    return STORE_DIR / key


def _history_path(key: str) -> Path:
    return _race_path(key) / "history"


def _geo_folder(key: str, level: str) -> Path:
    return _race_path(key) / "geographic" / level


# ── JSON I/O ───────────────────────────────────────────────────────────────

def _persist(path: Path, data: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(data, indent=2, ensure_ascii=False), encoding="utf-8")
    tmp.replace(path)


def _fetch(path: Path) -> Optional[Any]:
    if not path.exists():
        return None
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (json.JSONDecodeError, OSError) as exc:
        logger.warning("Could not read %s: %s", path, exc)
        return None


# ── Registry (metadata) ────────────────────────────────────────────────────

REGISTRY_FILE = STORE_DIR / "metadata.json"

_BLANK_REGISTRY: dict = {
    "last_full_fetch": None,
    "elections": {
        key: {"last_actas_pct": None, "last_snapshot_time": None, "snapshot_count": 0}
        for key in ELECTION_REGISTRY
    },
}


def load_registry() -> dict:
    data = _fetch(REGISTRY_FILE)
    if data is None:
        return dict(_BLANK_REGISTRY)
    for key in ELECTION_REGISTRY:
        data.setdefault("elections", {})
        data["elections"].setdefault(
            key,
            {"last_actas_pct": None, "last_snapshot_time": None, "snapshot_count": 0},
        )
    return data


def save_registry(meta: dict) -> None:
    _persist(REGISTRY_FILE, meta)


# ── Current snapshots ──────────────────────────────────────────────────────

def write_current(key: str, snapshot: dict) -> None:
    path     = _race_path(key) / "current.json"
    existing = _fetch(path)
    if existing:
        if (existing.get("snapshot_time", "") or "") > (snapshot.get("snapshot_time", "") or ""):
            logger.warning("[STORE] Skipping stale write for %s", key)
            return
    _persist(path, snapshot)
    logger.info("[STORE] %s/current.json updated", key)


def get_current(key: str) -> Optional[dict]:
    return _fetch(_race_path(key) / "current.json")


# ── History checkpoints ────────────────────────────────────────────────────

def write_checkpoint(key: str, snapshot: dict, pct: float) -> None:
    hdir = _history_path(key)
    if hdir.exists():
        files = sorted(hdir.glob("*.json"))
        if files:
            latest = _fetch(files[-1])
            if latest:
                last_pct = latest.get("actas", {}).get("actas_contabilizadas_pct", -1)
                if abs(last_pct - pct) < 0.001:
                    logger.debug("[STORE] Skipping duplicate checkpoint for %s at %.3f%%", key, pct)
                    return
    ts       = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    filename = f"{pct:.3f}_{ts}.json"
    _persist(hdir / filename, snapshot)
    logger.info("[STORE] Checkpoint: %s/%s", key, filename)


def get_checkpoints(key: str) -> list[dict]:
    hdir = _history_path(key)
    if not hdir.exists():
        return []
    return [d for f in sorted(hdir.glob("*.json")) if (d := _fetch(f))]


# ── Geographic data ────────────────────────────────────────────────────────

def write_geo(key: str, level: str, ubigeo: str, snapshot: dict) -> None:
    _persist(_geo_folder(key, level) / f"{ubigeo}.json", snapshot)


def get_geo(key: str, level: str, ubigeo: str) -> Optional[dict]:
    return _fetch(_geo_folder(key, level) / f"{ubigeo}.json")


def get_all_geo(key: str, level: str) -> dict[str, dict]:
    folder = _geo_folder(key, level)
    if not folder.exists():
        return {}
    return {f.stem: d for f in folder.glob("*.json") if (d := _fetch(f))}


# ── Overseas data ──────────────────────────────────────────────────────────

def write_overseas(key: str, snapshot: dict) -> None:
    _persist(_race_path(key) / "geographic" / "abroad.json", snapshot)
    logger.info("[STORE] %s/geographic/abroad.json updated", key)


def get_overseas(key: str) -> Optional[dict]:
    return _fetch(_race_path(key) / "geographic" / "abroad.json")


# ── Timeline ───────────────────────────────────────────────────────────────

_ID_ALIAS: dict[str, str] = {
    "10001088": "fuji",
    "07845838": "rla",
    "06506278": "nieto",
    "09177250": "belm",
    "16002918": "sanch",
}


def update_timeline(key: str) -> None:
    snapshots = get_checkpoints(key)
    if not snapshots:
        return

    cand_info: dict[str, dict] = {}
    max_total = 0
    cuts = []

    for snap in snapshots:
        actas         = snap.get("actas", {})
        pct           = actas.get("actas_contabilizadas_pct", 0.0)
        counted       = actas.get("actas_contabilizadas", 0)
        jee           = actas.get("actas_enviadas_jee", 0) or 0
        votes_cast    = actas.get("total_votes_cast", 0) or 0
        max_total     = max(max_total, actas.get("actas_total", 0))

        cand_pcts: dict[str, float] = {}
        for c in snap.get("candidates", []):
            cid   = c.get("candidate_id", "")
            alias = _ID_ALIAS.get(cid)
            if not alias:
                continue
            cand_pcts[alias] = c.get("percentage", 0.0)
            if alias not in cand_info:
                cand_info[alias] = {
                    "candidate_id": cid,
                    "name":         c.get("name", ""),
                    "party":        c.get("party", ""),
                }

        cuts.append({
            "ts":             snap.get("snapshot_time", ""),
            "actas_pct":      pct,
            "contabilizadas": counted,
            "jee":            jee,
            "votos_emitidos": votes_cast,
            "candidates":     cand_pcts,
        })

    cuts.sort(key=lambda c: c["actas_pct"])

    timeline = {
        "description":    "Historical evolution of national candidate % per actas cut",
        "total_actas":    max_total,
        "candidate_info": cand_info,
        "cuts_count":     len(cuts),
        "cuts":           cuts,
    }
    _persist(_race_path(key) / "timeline.json", timeline)
    logger.info(
        "[TIMELINE] Rebuilt %s: %d cuts, last=%.3f%%",
        key, len(cuts), cuts[-1]["actas_pct"] if cuts else 0,
    )
