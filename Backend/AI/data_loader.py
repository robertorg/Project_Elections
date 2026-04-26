import json
from pathlib import Path
from typing import Optional

VERSION  = "1"
BASE_DIR = Path(__file__).parent.parent / "data"

REGION_NAMES: dict[str, str] = {
    "010000": "Amazonas",    "020000": "Áncash",       "030000": "Apurímac",
    "040000": "Arequipa",    "050000": "Ayacucho",     "060000": "Cajamarca",
    "070000": "Callao",      "080000": "Cusco",        "090000": "Huancavelica",
    "100000": "Huánuco",     "110000": "Ica",          "120000": "Junín",
    "130000": "La Libertad", "140000": "Lambayeque",   "150000": "Lima",
    "160000": "Loreto",      "170000": "Madre de Dios","180000": "Moquegua",
    "190000": "Pasco",       "200000": "Piura",        "210000": "Puno",
    "220000": "San Martín",  "230000": "Tacna",        "240000": "Tumbes",
    "250000": "Ucayali",
}

_POSITION_LABELS = {
    1: "PRIMER LUGAR", 2: "SEGUNDO LUGAR", 3: "TERCER LUGAR",
    4: "CUARTO LUGAR", 5: "QUINTO LUGAR",
}


def _load_file(path: Path) -> Optional[dict]:
    if not path.exists():
        return None
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except Exception:
        return None


def _to_title(name: str) -> str:
    return name.strip().title() if name else "Desconocido"


def _cand_name(c: dict) -> str:
    return _to_title(c.get("name", "Desconocido"))


def _cand_party(c: dict) -> str:
    return c.get("party", "").strip()


def _ballot_info(actas: dict) -> str:
    pct   = actas.get("actas_contabilizadas_pct", 0)
    done  = actas.get("actas_contabilizadas", 0)
    total = actas.get("actas_total", 0)
    return f"{pct:.2f}% ({done:,}/{total:,} actas)"


def _format_candidates(candidates: list[dict], limit: int = 10) -> str:
    rows = []
    for c in candidates[:limit]:
        name  = _cand_name(c)
        party = _cand_party(c)
        votes = c.get("votes") or 0
        pct   = c.get("percentage", 0)
        rank  = c.get("rank", "?")
        tag   = f" [{party}]" if party else ""
        rows.append(f"  {rank}. {name}{tag}: {votes:,} votos ({pct:.3f}%)")
    return "\n".join(rows)


def _format_candidates_ranked(candidates: list[dict], limit: int = 15) -> str:
    rows = []
    for c in candidates[:limit]:
        name  = _cand_name(c)
        party = _cand_party(c)
        votes = c.get("votes") or 0
        pct   = c.get("percentage", 0)
        rank  = c.get("rank", 0)
        label = _POSITION_LABELS.get(rank, f"PUESTO {rank}")
        tag   = f" [{party}]" if party else ""
        rows.append(f"  {rank}. {name}{tag}: {votes:,} votos ({pct:.3f}%) — {label} NACIONAL")
    return "\n".join(rows)


def _brief_candidates(candidates: list[dict], limit: int = 5) -> str:
    parts = [
        f"{_cand_name(c)} {c.get('percentage', 0):.2f}%"
        for c in candidates[:limit]
    ]
    return " | ".join(parts)


# ── Chunk builders ────────────────────────────────────────────────────────

def _national_results_chunk() -> list[dict]:
    data = _load_file(BASE_DIR / "presidential" / "current.json")
    if not data:
        return []
    actas      = data.get("actas", {})
    ts         = data.get("snapshot_time", "desconocido")
    candidates = data.get("candidates", [])
    summary    = " > ".join(
        f"{_cand_name(c)} ({c.get('percentage', 0):.2f}%)"
        for c in candidates[:5]
    )
    text = (
        f"[FUENTE AUTORITATIVA] RANKING NACIONAL PRESIDENCIAL OFICIAL\n"
        f"ADVERTENCIA: Este ranking nacional prevalece sobre cualquier dato regional.\n"
        f"Actas: {_ballot_info(actas)} | Actualizado: {ts}\n"
        f"Orden nacional: {summary}\n"
        f"Detalle completo:\n"
        + _format_candidates_ranked(candidates, limit=15)
    )
    return [{"text": text, "source": "presidential_current"}]


def _forecast_chunk() -> list[dict]:
    pred = _load_file(BASE_DIR / "presidential" / "prediction.json")
    if not pred:
        return []
    sim      = pred.get("simulation", {})
    meta     = sim.get("meta", {})
    nat_pct  = pred.get("national_actas_pct", 0)
    ts       = pred.get("prediction_time", "")
    n_runs   = meta.get("n_simulations", 0)
    unc      = meta.get("uncertainty_factor", 0) * 100

    lines = [
        "PREDICCIÓN MONTE CARLO PRESIDENCIAL",
        f"Simulaciones: {n_runs:,} | Actas base: {nat_pct:.2f}% | Incertidumbre: {unc:.1f}% | Generada: {ts}",
        "Proyección al 100% de actas:",
    ]
    cands = sim.get("candidates", {})
    sorted_cands = sorted(cands.values(), key=lambda x: x.get("predicted_pct", 0), reverse=True)
    for i, c in enumerate(sorted_cands[:10], 1):
        name      = _cand_name(c)
        p_votes   = c.get("predicted_votes", 0)
        p_pct     = c.get("predicted_pct", 0)
        curr_pct  = c.get("current_pct", 0)
        ci        = c.get("confidence_interval", {})
        p5, p95   = ci.get("p5_pct", 0), ci.get("p95_pct", 0)
        mom       = c.get("trend", {}).get("momentum", 0)
        diff      = p_pct - curr_pct
        rp        = c.get("rank_probabilities", {})
        rp_str    = ", ".join(
            f"P(#{k})={v*100:.1f}%"
            for k, v in sorted(rp.items(), key=lambda x: int(x[0]))
            if v > 0.001
        )
        lines.append(
            f"  {i}. {name}: {p_pct:.3f}% ({p_votes:,} votos est.) "
            f"[actual {curr_pct:.3f}%, diff {diff:+.3f}%] "
            f"IC90%: [{p5:.3f}%–{p95:.3f}%], momentum: {mom:+.4f}"
            + (f" | Prob.posición: {rp_str}" if rp_str else "")
        )
    rank_changes = sim.get("rank_changes", [])
    if rank_changes:
        lines.append("\nPROBABILIDAD DE CAMBIO DE POSICIÓN:")
        for rc in rank_changes[:8]:
            chall = rc.get("challenger", {})
            defen = rc.get("defender", {})
            prob  = rc.get("overtake_probability", 0) * 100
            cn    = chall.get("name", "?").split()[-1]
            dn    = defen.get("name", "?").split()[-1]
            lines.append(
                f"  {cn} (#{chall.get('current_rank', '?')}) supere a "
                f"{dn} (#{defen.get('current_rank', '?')}): {prob:.1f}%"
            )
    return [{"text": "\n".join(lines), "source": "prediction"}]


def _history_chunks() -> list[dict]:
    hist_dir = BASE_DIR / "presidential" / "history"
    if not hist_dir.exists():
        return []
    chunks = []
    for f in sorted(hist_dir.glob("*.json"))[-8:]:
        snap = _load_file(f)
        if not snap:
            continue
        actas = snap.get("actas", {})
        pct   = actas.get("actas_contabilizadas_pct", 0)
        ts    = snap.get("snapshot_time", f.stem)
        top5  = snap.get("candidates", [])[:5]
        ranking = "; ".join(
            f"{_cand_name(c)}: {c.get('percentage', 0):.3f}%"
            for c in top5
        )
        chunks.append({
            "text":   f"HISTORIAL PRESIDENCIAL | Actas: {pct:.2f}% | {ts}\nTop 5: {ranking}",
            "source": f"history_{f.stem}",
        })
    return chunks


def _regional_chunks() -> list[dict]:
    regions_dir = BASE_DIR / "presidential" / "geographic" / "regions"
    if not regions_dir.exists():
        return []

    region_files = sorted(regions_dir.glob("*.json"))
    chunks = []

    for f in region_files:
        snap = _load_file(f)
        if not snap:
            continue
        scope       = snap.get("scope", f.stem)
        region_name = scope.split(":")[-1].strip() if ":" in scope else scope
        ubigeo      = f.stem
        actas       = snap.get("actas", {})
        ts          = snap.get("snapshot_time", "")
        candidates  = snap.get("candidates", [])
        text = (
            f"DEPARTAMENTO: {region_name.upper()} (ubigeo {ubigeo})\n"
            f"Actas: {_ballot_info(actas)} | Actualizado: {ts}\n"
            f"Resultados presidenciales en {region_name}:\n"
            + _format_candidates(candidates, limit=10)
        )
        chunks.append({"text": text, "source": f"region_{ubigeo}"})

    nat     = _load_file(BASE_DIR / "presidential" / "current.json")
    nat_top = ""
    if nat:
        nat_top = " | ".join(
            f"{_cand_name(c)}: {c.get('percentage', 0):.2f}%"
            for c in nat.get("candidates", [])[:3]
        )

    summary = [
        "RESUMEN PRESIDENCIAL POR DEPARTAMENTO:",
        f"[RECORDATORIO RANKING NACIONAL: {nat_top}]",
        "Nota: los porcentajes siguientes son LOCALES (un candidato puede liderar en una región y ser 4to o 5to nacionalmente)",
    ]
    leaders: dict[str, list[str]] = {}
    for f in region_files:
        snap = _load_file(f)
        if not snap:
            continue
        scope       = snap.get("scope", f.stem)
        region_name = scope.split(":")[-1].strip() if ":" in scope else scope
        pct_counted = snap.get("actas", {}).get("actas_contabilizadas_pct", 0)
        cands       = snap.get("candidates", [])
        summary.append(
            f"  {region_name}: {pct_counted:.1f}% actas → {_brief_candidates(cands, limit=3)}"
        )
        if cands:
            leaders.setdefault(_cand_name(cands[0]), []).append(region_name)

    if leaders:
        summary.append("\nCandidato que va primero por departamento:")
        for name, depts in sorted(leaders.items(), key=lambda x: len(x[1]), reverse=True):
            summary.append(f"  {name}: lidera en {', '.join(sorted(depts))}")

    chunks.append({"text": "\n".join(summary), "source": "regions_overview"})
    return chunks


def _province_chunks() -> list[dict]:
    prov_dir = BASE_DIR / "presidential" / "geographic" / "provinces"
    if not prov_dir.exists():
        return []
    prov_files = sorted(prov_dir.glob("*.json"))
    if not prov_files:
        return []

    chunks = []
    for f in prov_files:
        snap = _load_file(f)
        if not snap:
            continue
        scope      = snap.get("scope", f.stem)
        prov_name  = scope.split(":")[-1].strip() if ":" in scope else scope
        ubigeo     = f.stem
        dep_key    = ubigeo[:2] + "0000"
        dep_name   = REGION_NAMES.get(dep_key, "")
        dep_tag    = f" (Departamento: {dep_name})" if dep_name else ""
        actas      = snap.get("actas", {})
        candidates = snap.get("candidates", [])
        text = (
            f"PROVINCIA: {prov_name.upper()}{dep_tag} (ubigeo {ubigeo})\n"
            f"Actas: {_ballot_info(actas)}\n"
            f"Resultados presidenciales en {prov_name}:\n"
            + _format_candidates(candidates, limit=10)
        )
        chunks.append({"text": text, "source": f"province_{ubigeo}"})

    by_dept: dict[str, list[str]] = {}
    for f in prov_files:
        snap = _load_file(f)
        if not snap:
            continue
        ubigeo    = f.stem
        dep_key   = ubigeo[:2] + "0000"
        dep_label = REGION_NAMES.get(dep_key, dep_key)
        scope     = snap.get("scope", f.stem)
        prov_name = scope.split(":")[-1].strip() if ":" in scope else f.stem
        pct       = snap.get("actas", {}).get("actas_contabilizadas_pct", 0)
        cands     = snap.get("candidates", [])
        brief     = _brief_candidates(cands, limit=2)
        by_dept.setdefault(dep_label, []).append(f"    {prov_name} ({pct:.1f}%): {brief}")

    if by_dept:
        prov_summary = ["RESUMEN PRESIDENCIAL POR PROVINCIA:"]
        for dept, lines in sorted(by_dept.items()):
            prov_summary.append(f"  {dept}:")
            prov_summary.extend(lines)
        chunks.append({"text": "\n".join(prov_summary), "source": "provinces_overview"})

    return chunks


def _senate_chunk() -> list[dict]:
    data = _load_file(BASE_DIR / "senate_national" / "current.json")
    if not data:
        return []
    actas = data.get("actas", {})
    ts    = data.get("snapshot_time", "")
    text  = (
        f"SENADO NACIONAL\n"
        f"Actas: {_ballot_info(actas)} | Actualizado: {ts}\n"
        + _format_candidates(data.get("candidates", []), limit=15)
    )
    return [{"text": text, "source": "senate_national_current"}]


def _parliament_chunk() -> list[dict]:
    data = _load_file(BASE_DIR / "parlamento_andino" / "current.json")
    if not data:
        return []
    actas = data.get("actas", {})
    ts    = data.get("snapshot_time", "")
    text  = (
        f"PARLAMENTO ANDINO\n"
        f"Actas: {_ballot_info(actas)} | Actualizado: {ts}\n"
        + _format_candidates(data.get("candidates", []), limit=15)
    )
    return [{"text": text, "source": "parlamento_andino_current"}]


# ── Entry point ────────────────────────────────────────────────────────────

def gather_chunks() -> list[dict]:
    chunks: list[dict] = []
    chunks.extend(_national_results_chunk())
    chunks.extend(_forecast_chunk())
    chunks.extend(_history_chunks())
    chunks.extend(_regional_chunks())
    chunks.extend(_province_chunks())
    chunks.extend(_senate_chunk())
    chunks.extend(_parliament_chunk())
    return chunks
