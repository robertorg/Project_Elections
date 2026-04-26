import asyncio
import json
import logging
import os
import sys
from contextlib import asynccontextmanager
from pathlib import Path

from dotenv import load_dotenv
from fastapi import Depends, FastAPI, Header, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, StreamingResponse
from groq import AsyncGroq
from pydantic import BaseModel

import actas_controller
import scheduler
import storage
import predictor
from config import ROOT_DIR, STORE_DIR, ELECTION_REGISTRY
from AI.rag import retrieval_engine

load_dotenv(Path(__file__).parent / ".env")

LOG_PATH = STORE_DIR / "logs" / "onpe_backend.log"
LOG_PATH.parent.mkdir(parents=True, exist_ok=True)

GROQ_API_KEY: str = os.getenv("GROQ_API_KEY", "")
GROQ_MODEL:   str = os.getenv("GROQ_MODEL", "llama-3.3-70b-versatile")

SYSTEM_PROMPT = (
    "Eres un asistente llamado Bit, experto en análisis electoral peruano para las elecciones de 2026. "
    "Tienes acceso a datos en tiempo real del ONPE (Oficina Nacional de Procesos Electorales). "
    "Zona horaria: América/Lima (UTC-5, Perú). Usa esta zona para interpretar fechas y horas. "
    "Respondes SIEMPRE en español, de forma precisa, concisa y objetiva. "
    "No inventes cifras; si no tienes datos suficientes, indícalo claramente.\n\n"
    "REGLAS CRÍTICAS PARA INTERPRETAR LOS DATOS:\n"
    "1. El bloque 'RESULTADOS ACTUALES PRESIDENCIALES' contiene el RANKING NACIONAL OFICIAL y DEFINITIVO. "
    "Este ranking prevalece siempre sobre cualquier dato regional o provincial.\n"
    "2. Los datos por DEPARTAMENTO o PROVINCIA reflejan resultados LOCALES que pueden diferir "
    "del ranking nacional. Un candidato puede liderar en una región y ser 5to nacionalmente.\n"
    "3. Usa SIEMPRE el ranking nacional para afirmaciones sobre posiciones (1ro, 2do, 3ro, etc.). "
    "Solo usa datos regionales cuando la pregunta sea específicamente sobre una región.\n"
    "4. No confundas posición regional con posición nacional.\n"
    "5. El bloque 'PREDICCIÓN MONTE CARLO PRESIDENCIAL' contiene resultados de simulación estadística real "
    "con miles de escenarios. Cuando el usuario pregunte sobre probabilidades, chances o predicciones, "
    "DEBES usar los campos 'Prob.posición' (P(#2), P(#3), etc.) de ese bloque como respuesta directa. "
    "NUNCA digas que no tienes datos de simulación si ese bloque está presente en el contexto. "
    "NUNCA hagas tu propio análisis de escenarios cuando ya tienes probabilidades calculadas.\n\n"
    "DATOS ELECTORALES ACTUALES (recuperados por búsqueda semántica RAG):\n{context}"
)

# ── Logging ────────────────────────────────────────────────────────────────
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
    handlers=[
        logging.FileHandler(LOG_PATH, encoding="utf-8"),
        logging.StreamHandler(sys.stdout),
    ],
)
logger = logging.getLogger(__name__)


def _patch_uvicorn_logs() -> None:
    fmt       = "%(asctime)s [%(levelname)s] %(name)s: %(message)s"
    formatter = logging.Formatter(fmt)

    class _HttpLogFilter(logging.Filter):
        def filter(self, record: logging.LogRecord) -> bool:
            args = record.args
            if isinstance(args, tuple) and len(args) == 5:
                client, method, path, http_ver, status = args
                record.msg  = (
                    f'[BACKEND-API] {client} - "{method} {path} HTTP/{http_ver}" {status}'
                )
                record.args = ()
            return True

    access = logging.getLogger("uvicorn.access")
    for h in list(access.handlers):
        access.removeHandler(h)

    console_handler = logging.StreamHandler(sys.stdout)
    console_handler.setFormatter(formatter)
    disk_handler = logging.FileHandler(LOG_PATH, encoding="utf-8")
    disk_handler.setFormatter(formatter)

    access.addHandler(console_handler)
    access.addHandler(disk_handler)
    access.propagate = False
    access.addFilter(_HttpLogFilter())

    uv_logger = logging.getLogger("uvicorn")
    for h in list(uv_logger.handlers):
        uv_logger.removeHandler(h)
    uv_logger.propagate = True

    class _RenameFilter(logging.Filter):
        def filter(self, record: logging.LogRecord) -> bool:
            record.name = "uvicorn"
            return True

    logging.getLogger("uvicorn.error").addFilter(_RenameFilter())


# ── Models ─────────────────────────────────────────────────────────────────

class ChatMessage(BaseModel):
    role: str
    content: str


class ChatRequest(BaseModel):
    messages: list[ChatMessage]


def _event(payload: dict) -> str:
    return f"data: {json.dumps(payload, ensure_ascii=False)}\n\n"


# ── Lifespan (startup / shutdown) ──────────────────────────────────────────

@asynccontextmanager
async def lifespan(app: FastAPI):
    _patch_uvicorn_logs()
    logger.info("Backend starting up…")
    actas_controller.start()
    scheduler.start()
    asyncio.create_task(retrieval_engine.startup())
    yield
    logger.info("Backend shutting down…")
    scheduler.stop()
    actas_controller.stop()


# ── App ────────────────────────────────────────────────────────────────────

app = FastAPI(
    title="ONPE Election Data API",
    description=(
        "Continuously fetches and stores Peruvian election results from ONPE. "
        "Data is refreshed only when the actas contabilizadas percentage changes."
    ),
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://localhost:5000",
        "*",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ── LLM origin guard ────────────────────────────────────────────────────────

_ALLOWED_ORIGINS = {
    "http://localhost:5173",
    "http://localhost:5000",
}


async def _require_chat_origin(origin: str | None = Header(default=None)) -> None:
    if origin not in _ALLOWED_ORIGINS:
        raise HTTPException(status_code=403, detail="Origin not allowed")


# ── Utility ────────────────────────────────────────────────────────────────

def _validate_election(key: str) -> dict:
    if key not in ELECTION_REGISTRY:
        raise HTTPException(
            status_code=404,
            detail=f"Election '{key}' not found. Valid keys: {list(ELECTION_REGISTRY)}",
        )
    return ELECTION_REGISTRY[key]


# ── Root / status ──────────────────────────────────────────────────────────

@app.get("/")
def root():
    meta = storage.load_registry()
    return {
        "api":             "ONPE Election Data Backend",
        "version":         "1.0.0",
        "status":          "running",
        "last_full_fetch": meta.get("last_full_fetch"),
        "elections":       list(ELECTION_REGISTRY.keys()),
    }


@app.get("/status")
def api_status():
    meta = storage.load_registry()
    meta["scheduler"] = scheduler.scheduler_status()
    return meta


# ── Election data ──────────────────────────────────────────────────────────

@app.get("/elections")
def list_elections():
    return {
        key: {
            "label":       cfg["label"],
            "election_id": cfg["id"],
        }
        for key, cfg in ELECTION_REGISTRY.items()
    }


@app.get("/elections/{election_key}")
def get_election_current(election_key: str):
    _validate_election(election_key)
    data = storage.get_current(election_key)
    if data is None:
        raise HTTPException(status_code=404, detail="No data yet. Trigger /fetch/now first.")
    return data


@app.get("/elections/{election_key}/history")
def get_election_history(election_key: str):
    _validate_election(election_key)
    return {
        "election":  election_key,
        "snapshots": storage.get_checkpoints(election_key),
    }


@app.get("/elections/{election_key}/timeline")
def get_election_timeline(election_key: str):
    _validate_election(election_key)
    data = storage._fetch(storage._race_path(election_key) / "timeline.json")
    if data is None:
        raise HTTPException(status_code=404, detail="No timeline data yet.")
    return data


# ── Geographic data ────────────────────────────────────────────────────────

@app.get("/geographic/regions")
def get_all_regions(election: str = Query(default="presidential")):
    _validate_election(election)
    regions = storage.get_all_geo(election, "regions")
    if not regions:
        raise HTTPException(
            status_code=404,
            detail="No regional data yet. Trigger /fetch/now first.",
        )
    return {"election": election, "regions": regions}


@app.get("/geographic/regions/{ubigeo}")
def get_region(ubigeo: str, election: str = Query(default="presidential")):
    _validate_election(election)
    data = storage.get_geo(election, "regions", ubigeo)
    if data is None:
        raise HTTPException(
            status_code=404,
            detail=f"No data for region ubigeo={ubigeo}. Run /fetch/now first.",
        )
    return data


@app.get("/geographic/provinces/{ubigeo}", include_in_schema=False)
def get_province(ubigeo: str, election: str = Query(default="presidential")):
    _validate_election(election)
    cached = storage.get_geo(election, "provinces", ubigeo)
    if cached:
        return cached
    try:
        snapshot = scheduler.on_demand_geo(election, "province", ubigeo)
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"ONPE fetch failed: {exc}") from exc
    return snapshot


@app.get("/geographic/districts/{ubigeo}", include_in_schema=False)
def get_district(ubigeo: str, election: str = Query(default="presidential")):
    _validate_election(election)
    cached = storage.get_geo(election, "districts", ubigeo)
    if cached:
        return cached
    try:
        snapshot = scheduler.on_demand_geo(election, "district", ubigeo)
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"ONPE fetch failed: {exc}") from exc
    return snapshot


@app.get("/geographic/abroad")
def get_abroad(election: str = Query(default="presidential")):
    _validate_election(election)
    data = storage.get_overseas(election)
    if data is None:
        raise HTTPException(
            status_code=404,
            detail="No abroad data yet. Trigger /fetch/now first.",
        )
    return data


# ── Operations ────────────────────────────────────────────────────────────

@app.post("/fetch/now")
def force_fetch():
    try:
        scheduler.force_refresh()
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Fetch failed: {exc}") from exc
    return {"status": "ok", "message": "Full refresh completed."}


# ── Actas ─────────────────────────────────────────────────────────────────

_ACTAS_DIR = ROOT_DIR / "Actas_Data"


def _safe_actas_path(rel: str) -> Path:
    target = (_ACTAS_DIR / rel).resolve()
    if not str(target).startswith(str(_ACTAS_DIR.resolve())):
        raise HTTPException(status_code=400, detail="Invalid path")
    return target


@app.get("/actas/status")
def actas_status():
    return actas_controller.get_status()


@app.get("/actas/browse")
@app.get("/actas/browse/{rel_path:path}")
def actas_browse(rel_path: str = ""):
    base   = _ACTAS_DIR.resolve()
    target = _safe_actas_path(rel_path) if rel_path else base
    if not target.exists():
        raise HTTPException(status_code=404, detail="Path not found")
    if not target.is_dir():
        raise HTTPException(status_code=400, detail="Not a directory; use /actas/file/…")
    items = []
    for entry in sorted(target.iterdir()):
        stat = entry.stat()
        items.append({
            "name":     entry.name,
            "type":     "dir" if entry.is_dir() else "file",
            "size":     stat.st_size if entry.is_file() else None,
            "rel_path": entry.relative_to(base).as_posix(),
        })
    return {
        "path":  target.relative_to(base).as_posix() if target != base else "",
        "items": items,
    }


@app.get("/actas/file/{rel_path:path}")
def actas_file(rel_path: str):
    target = _safe_actas_path(rel_path)
    if not target.exists() or not target.is_file():
        raise HTTPException(status_code=404, detail="File not found")
    return FileResponse(target)


# ── Predictions ───────────────────────────────────────────────────────────

@app.get("/predictions")
def get_predictions():
    data = storage._fetch(predictor.FORECAST_FILE)
    if data is None:
        raise HTTPException(status_code=404, detail="No prediction data yet.")
    return data


@app.post("/predictions/run")
def run_prediction_now():
    result = predictor.generate_forecast()
    if result is None:
        raise HTTPException(status_code=500, detail="Prediction failed, insufficient data.")
    return result


# ── LLM Chat (Groq + RAG, SSE streaming) ─────────────────────────────────

@app.post("/LLM", dependencies=[Depends(_require_chat_origin)])
async def llm_chat(request: Request, body: ChatRequest):
    async def _stream_response():
        groq_client  = AsyncGroq(api_key=GROQ_API_KEY)
        cancel_task: asyncio.Task | None = None

        async def _watch_disconnect() -> None:
            while True:
                await asyncio.sleep(0.4)
                if await request.is_disconnected():
                    logger.info("[LLM] Client disconnected, canceling stream")
                    return

        try:
            yield _event({"type": "status", "status": "loading_model"})

            last_user = next(
                (m.content for m in reversed(body.messages) if m.role == "user"), ""
            )
            context = await retrieval_engine.retrieve(last_user, k=8)

            if await request.is_disconnected():
                logger.info("[LLM] Client disconnected before calling Groq")
                return

            system_content = SYSTEM_PROMPT.format(context=context)
            messages = [{"role": "system", "content": system_content}] + [
                {"role": m.role, "content": m.content} for m in body.messages
            ]

            cancel_task = asyncio.create_task(_watch_disconnect())
            first_chunk = True

            stream = await groq_client.chat.completions.create(
                messages=messages,
                model=GROQ_MODEL,
                stream=True,
            )

            async for chunk in stream:
                if await request.is_disconnected():
                    break
                if first_chunk:
                    yield _event({"type": "status", "status": "model_loaded"})
                    yield _event({"type": "status", "status": "inference"})
                    first_chunk = False
                content = chunk.choices[0].delta.content or ""
                if content:
                    yield _event({"type": "token", "content": content})

            yield _event({"type": "done"})

        except Exception as exc:
            logger.error("[LLM] Error: %s", exc)
            try:
                yield _event({"type": "error", "message": str(exc)})
            except Exception:
                pass
        finally:
            if cancel_task:
                cancel_task.cancel()
                try:
                    await cancel_task
                except asyncio.CancelledError:
                    pass
            logger.debug("[LLM] Stream closed")

    return StreamingResponse(
        _stream_response(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )
