import logging
import math
from datetime import datetime, timezone
from pathlib import Path
from typing import Optional

import numpy as np

import storage
from config import STORE_DIR, DEPT_MAP, ubigeo_for

logger    = logging.getLogger(__name__)
NUM_RUNS  = 100_000
FORECAST_FILE = STORE_DIR / "presidential" / "prediction.json"


def _ratio(a: float, b: float) -> float:
    return a / b if b else 0.0


# ── Data collection ────────────────────────────────────────────────────────

def _gather_regions() -> list[dict]:
    entries = []
    for dept_id, dept_name in DEPT_MAP.items():
        ubigeo = ubigeo_for(dept_id)
        snap   = storage.get_geo("presidential", "regions", ubigeo)
        if not snap:
            continue
        actas = snap.get("actas", {})
        entries.append({
            "ubigeo":            ubigeo,
            "name":              dept_name,
            "actas_pct":         actas.get("actas_contabilizadas_pct", 0),
            "actas_counted":     actas.get("actas_contabilizadas", 0),
            "actas_total":       actas.get("actas_total", 0),
            "total_valid_votes": actas.get("total_valid_votes", 0),
            "total_votes_cast":  actas.get("total_votes_cast", 0),
            "candidates": [
                {
                    "id":    c.get("candidate_id", ""),
                    "name":  c.get("name", ""),
                    "party": c.get("party", ""),
                    "votes": c.get("votes", 0) or 0,
                    "pct":   c.get("percentage", 0),
                }
                for c in snap.get("candidates", [])
            ],
        })

    overseas = storage.get_overseas("presidential")
    if overseas:
        actas = overseas.get("actas", {})
        entries.append({
            "ubigeo":            "abroad",
            "name":              "EXTRANJERO",
            "actas_pct":         actas.get("actas_contabilizadas_pct", 0),
            "actas_counted":     actas.get("actas_contabilizadas", 0),
            "actas_total":       actas.get("actas_total", 0),
            "total_valid_votes": actas.get("total_valid_votes", 0),
            "total_votes_cast":  actas.get("total_votes_cast", 0),
            "candidates": [
                {
                    "id":    c.get("candidate_id", ""),
                    "name":  c.get("name", ""),
                    "party": c.get("party", ""),
                    "votes": c.get("votes", 0) or 0,
                    "pct":   c.get("percentage", 0),
                }
                for c in overseas.get("candidates", [])
            ],
        })
    return entries


def _get_national_snapshot() -> Optional[dict]:
    return storage.get_current("presidential")


def _get_trend_data() -> list[dict]:
    result = []
    for s in storage.get_checkpoints("presidential"):
        actas = s.get("actas", {})
        pct   = actas.get("actas_contabilizadas_pct", 0)
        cands = {
            c.get("candidate_id", ""): c.get("percentage", 0)
            for c in s.get("candidates", [])
            if c.get("candidate_id")
        }
        result.append({"actas_pct": pct, "candidates": cands})
    result.sort(key=lambda x: x["actas_pct"])
    return result


# ── Trend analysis ─────────────────────────────────────────────────────────

def _trend_stats(history: list[dict], cid: str) -> dict:
    points = [
        (h["actas_pct"], h["candidates"][cid])
        for h in history
        if cid in h["candidates"]
    ]
    if len(points) < 2:
        return {"slope": 0.0, "volatility": 0.05, "last_delta": 0.0, "momentum": 0.0}

    n    = len(points)
    sx   = sum(p[0] for p in points)
    sy   = sum(p[1] for p in points)
    sxx  = sum(p[0] ** 2 for p in points)
    sxy  = sum(p[0] * p[1] for p in points)
    den  = n * sxx - sx * sx
    slope = (n * sxy - sx * sy) / den if den else 0.0

    deltas = [
        (points[i][1] - points[i - 1][1]) / (points[i][0] - points[i - 1][0])
        for i in range(1, len(points))
        if points[i][0] - points[i - 1][0] > 0
    ]
    volatility = 0.05
    if deltas:
        mean_d = sum(deltas) / len(deltas)
        var    = sum((d - mean_d) ** 2 for d in deltas) / len(deltas)
        volatility = max(math.sqrt(var), 0.01)

    last_delta = deltas[-1] if deltas else 0.0
    momentum   = 0.0
    if deltas:
        ws = [(math.exp(0.5 * i), d) for i, d in enumerate(deltas)]
        wt = sum(w for w, _ in ws)
        momentum = sum(w * d for w, d in ws) / wt if wt else 0.0

    return {
        "slope":      slope,
        "volatility": volatility,
        "last_delta": last_delta,
        "momentum":   momentum,
    }


# ── Regional extrapolation ─────────────────────────────────────────────────

def _estimate_region(region: dict) -> dict:
    pct     = region["actas_pct"]
    total   = region["actas_total"]
    counted = region["actas_counted"]
    valid   = region["total_valid_votes"] or 0

    if pct <= 0 or total <= 0:
        return {}

    vpa            = _ratio(valid, counted) if counted > 0 else 0
    remaining      = total - counted
    proj_remaining = vpa * remaining
    out = {}
    for c in region["candidates"]:
        cid   = c["id"] or c["party"]
        share = c["pct"] / 100.0 if c["pct"] else 0
        out[cid] = c["votes"] + proj_remaining * share
    return out


# ── Monte Carlo (Dirichlet-Multinomial, numpy vectorized) ──────────────────

def _monte_carlo(
    national: dict,
    regions: list[dict],
    history: list[dict],
    n_runs: int = NUM_RUNS,
) -> dict:
    nat_actas = national.get("actas", {})
    nat_pct   = nat_actas.get("actas_contabilizadas_pct", 0)
    nat_cands = national.get("candidates", [])

    if not nat_cands or nat_pct <= 0:
        return {}

    cid_list  = []
    cand_meta = {}
    for c in nat_cands:
        cid = c["candidate_id"]
        if cid:
            cid_list.append(cid)
            cand_meta[cid] = {
                "name":          c["name"],
                "party":         c["party"],
                "current_votes": c.get("votes", 0) or 0,
                "current_pct":   c["percentage"],
            }
    if not cid_list:
        return {}

    nc     = len(cid_list)
    trends = {cid: _trend_stats(history, cid) for cid in cid_list}

    # Regional extrapolations
    estimates = []
    for r in regions:
        if r.get("ubigeo") == "abroad":
            continue
        ext = _estimate_region(r)
        if ext:
            estimates.append({
                "name":            r["name"],
                "actas_pct":       r["actas_pct"],
                "actas_remaining": max(0, r["actas_total"] - r["actas_counted"]),
                "estimates":       ext,
            })

    # National totals
    nat_valid   = nat_actas.get("total_valid_votes", 0) or 0
    nat_counted = nat_actas.get("actas_contabilizadas", 0)
    nat_total   = nat_actas.get("actas_total", 0)
    vpa         = _ratio(nat_valid, nat_counted)
    nat_rem     = nat_total - nat_counted
    nat_est     = nat_valid + vpa * nat_rem

    # Baseline vote sums across regions, scaled to nat_est
    baseline = {cid: sum(e["estimates"].get(cid, 0) for e in estimates) for cid in cid_list}
    bt = sum(baseline.values())
    if bt > 0:
        scale = nat_est / bt
        for cid in cid_list:
            baseline[cid] *= scale

    rem_frac = max(0.001, (100.0 - nat_pct) / 100.0)

    # Per-candidate regional variance (in percentage points)
    reg_var = {}
    for cid in cid_list:
        pcts, weights = [], []
        for e in estimates:
            rem = e.get("actas_remaining", 0)
            if rem <= 0:
                continue
            est   = e["estimates"].get(cid, 0)
            total = sum(e["estimates"].values())
            if total > 0:
                pcts.append(est / total * 100.0)
                weights.append(rem)
        if len(pcts) >= 2 and sum(weights) > 0:
            wt     = sum(weights)
            w_mean = sum(p * w for p, w in zip(pcts, weights)) / wt
            w_var  = sum(w * (p - w_mean) ** 2 for p, w in zip(pcts, weights)) / wt
            reg_var[cid] = math.sqrt(w_var) * rem_frac
        else:
            reg_var[cid] = 0.5 * rem_frac

    # ── Dirichlet concentration ────────────────────────────────────────────
    #
    # We model the final vote-share vector as Dirichlet(α), which:
    #   - enforces all shares sum to 1 (unlike independent Gaussians)
    #   - captures cross-candidate correlation implicitly
    #
    # We set α = adj_shares * κ, where κ is derived from per-candidate
    # uncertainty σ_i via: Var(share_i) ≈ p_i(1-p_i) / (κ+1) = σ_i²
    # → κ ≈ median( p_i(1-p_i) / σ_i² )

    base_shares = np.array([baseline.get(cid, 0) for cid in cid_list], dtype=np.float64)
    if base_shares.sum() > 0:
        base_shares /= base_shares.sum()
    else:
        base_shares = np.ones(nc, dtype=np.float64) / nc

    # Momentum shifts the mean shares before computing α
    momentum_adj = np.array(
        [trends[cid]["momentum"] * rem_frac * 2.0 / 100.0 for cid in cid_list],
        dtype=np.float64,
    )
    adj_shares = np.maximum(base_shares + momentum_adj, 1e-8)
    adj_shares /= adj_shares.sum()

    # Combined σ per candidate (fraction units)
    sigma_frac = np.array(
        [
            max(
                math.sqrt(
                    reg_var.get(cid, 0.5 * rem_frac) ** 2
                    + (trends[cid]["volatility"] * rem_frac * 4.0) ** 2
                ),
                0.3 * rem_frac,
            ) / 100.0
            for cid in cid_list
        ],
        dtype=np.float64,
    )

    kappa_per_cand = (
        adj_shares * (1.0 - adj_shares) / np.maximum(sigma_frac ** 2, 1e-12) - 1.0
    )
    kappa = float(np.median(kappa_per_cand))
    kappa = max(kappa, 2.0)  # keep distribution well-defined

    alpha = adj_shares * kappa  # shape (nc,), all positive

    # ── Vectorized sampling ────────────────────────────────────────────────
    # shape (n_runs, nc) — every row sums to 1
    share_samples = np.random.dirichlet(alpha, size=n_runs)
    vote_samples  = share_samples * nat_est   # (n_runs, nc)

    # 1-based rank matrix: rank_matrix[i, j] = rank of candidate j in run i
    order       = np.argsort(-vote_samples, axis=1)          # (n_runs, nc)
    rank_matrix = np.empty_like(order)
    rows = np.arange(n_runs)[:, None]
    rank_matrix[rows, order] = np.arange(nc)[None, :] + 1

    # ── Build output ───────────────────────────────────────────────────────
    out = {}
    for j, cid in enumerate(cid_list):
        vlist = vote_samples[:, j]
        rlist = rank_matrix[:, j]

        mean_v = float(vlist.mean())
        mean_p = _ratio(mean_v, nat_est) * 100.0
        sv     = np.sort(vlist)

        rank_counts = np.bincount(rlist, minlength=nc + 1)
        rank_probs  = {
            str(r): round(float(rank_counts[r]) / n_runs, 4)
            for r in range(1, nc + 1)
            if rank_counts[r] > 0
        }

        out[cid] = {
            "candidate_id":    cid,
            "name":            cand_meta[cid]["name"],
            "party":           cand_meta[cid]["party"],
            "current_votes":   cand_meta[cid]["current_votes"],
            "current_pct":     cand_meta[cid]["current_pct"],
            "predicted_votes": round(mean_v),
            "predicted_pct":   round(mean_p, 3),
            "confidence_interval": {
                "p5_votes":  round(float(sv[int(n_runs * 0.05)])),
                "p25_votes": round(float(sv[int(n_runs * 0.25)])),
                "p50_votes": round(float(sv[int(n_runs * 0.50)])),
                "p75_votes": round(float(sv[int(n_runs * 0.75)])),
                "p95_votes": round(float(sv[int(n_runs * 0.95)])),
                "p5_pct":  round(_ratio(float(sv[int(n_runs * 0.05)]), nat_est) * 100, 3),
                "p95_pct": round(_ratio(float(sv[int(n_runs * 0.95)]), nat_est) * 100, 3),
            },
            "rank_probabilities": rank_probs,
            "trend": {
                "slope":      round(trends[cid]["slope"],      6),
                "momentum":   round(trends[cid]["momentum"],   6),
                "volatility": round(trends[cid]["volatility"], 6),
            },
        }

    # Overtake probabilities between adjacent-ranked candidates
    ranking = sorted(cid_list, key=lambda x: cand_meta[x]["current_pct"], reverse=True)
    rank_changes = []
    for i in range(1, min(5, len(ranking))):
        higher = ranking[i - 1]
        lower  = ranking[i]
        j_hi   = cid_list.index(higher)
        j_lo   = cid_list.index(lower)
        flips  = int((vote_samples[:, j_lo] > vote_samples[:, j_hi]).sum())
        rank_changes.append({
            "challenger": {"id": lower,  "name": cand_meta[lower]["name"],  "current_rank": i + 1},
            "defender":   {"id": higher, "name": cand_meta[higher]["name"], "current_rank": i},
            "overtake_probability": round(flips / n_runs, 4),
        })

    return {
        "candidates":      out,
        "rank_changes":    rank_changes,
        "current_ranking": [
            {"rank": i + 1, "id": cid, "name": cand_meta[cid]["name"]}
            for i, cid in enumerate(ranking)
        ],
        "meta": {
            "n_simulations":               n_runs,
            "national_actas_pct":          nat_pct,
            "estimated_total_valid_votes": round(nat_est),
            "uncertainty_factor":          round(rem_frac, 4),
            "regions_used":                len(estimates),
            "dirichlet_kappa":             round(kappa, 2),
        },
    }


def _make_regional_forecast(regions: list[dict], cand_meta: dict) -> list[dict]:
    out = []
    for r in regions:
        ext = _estimate_region(r)
        if not ext:
            continue
        total = sum(ext.values())
        cands = []
        for key, votes in sorted(ext.items(), key=lambda x: -x[1]):
            info = cand_meta.get(key, {})
            cands.append({
                "id":              key,
                "name":            info.get("name", key),
                "party":           info.get("party", ""),
                "predicted_votes": round(votes),
                "predicted_pct":   round(_ratio(votes, total) * 100, 3),
            })
        out.append({
            "ubigeo":     r["ubigeo"],
            "name":       r["name"],
            "actas_pct":  r["actas_pct"],
            "candidates": cands[:5],
        })
    return out


# ── Entry point ────────────────────────────────────────────────────────────

def generate_forecast() -> Optional[dict]:
    logger.info("[FORECAST] Starting run…")

    national = _get_national_snapshot()
    if not national:
        logger.warning("[FORECAST] No national snapshot. Skipping.")
        return None

    regions = _gather_regions()
    if not regions:
        logger.warning("[FORECAST] No regional data. Skipping.")
        return None

    history = _get_trend_data()
    logger.info(
        "[FORECAST] Data: %d regions, %d history snapshots.",
        len(regions), len(history),
    )

    cand_meta: dict[str, dict]    = {}
    party_to_id: dict[str, str]   = {}
    for c in national.get("candidates", []):
        cid = c.get("candidate_id", "")
        if cid:
            cand_meta[cid] = {
                "name":          c["name"],
                "party":         c["party"],
                "current_votes": c.get("votes", 0) or 0,
                "current_pct":   c.get("percentage", 0),
            }
            if c.get("party"):
                party_to_id[c["party"]] = cid

    for r in regions:
        if r["ubigeo"] != "abroad":
            continue
        for cand in r["candidates"]:
            if not cand["id"] and cand["party"]:
                mid = party_to_id.get(cand["party"], "")
                if mid:
                    cand["id"]   = mid
                    cand["name"] = cand_meta[mid]["name"]

    sim = _monte_carlo(national, regions, history)
    if not sim:
        logger.warning("[FORECAST] Simulation returned no results.")
        return None

    regional = _make_regional_forecast(regions, cand_meta)
    result   = {
        "prediction_time":      datetime.now(timezone.utc).isoformat(),
        "national_actas_pct":   national.get("actas", {}).get("actas_contabilizadas_pct", 0),
        "simulation":           sim,
        "regional_predictions": regional,
    }

    storage._persist(FORECAST_FILE, result)
    logger.info("[FORECAST] Saved to %s", FORECAST_FILE)
    return result
