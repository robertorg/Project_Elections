# Backend — Peru Electoral Data Analytics Platform

Python 3.12 FastAPI application that ingests live election data from Peru's ONPE (Oficina Nacional de Procesos Electorales) API, runs a complete ETL pipeline, stores time-series snapshots, executes Monte Carlo statistical simulations, and serves a RAG-powered AI chat endpoint backed by a local LLM instance.

---

## Project Overview

This backend is the data engine of the platform. It demonstrates a full research data pipeline: from raw API ingestion and cleaning, through quantitative modeling and uncertainty estimation, to semantic retrieval for AI-assisted analysis. The design prioritizes data quality, reproducibility, and modular separation of concerns — all relevant to applied social science research contexts.

---

## Architecture

```
Backend/
├── main.py               # FastAPI application, CORS, all HTTP routes, SSE streaming
├── fetcher.py            # Selenium + httpx scraper for ONPE endpoints (with retry/backoff)
├── processor.py          # ETL: normalizes raw ONPE JSON into clean snapshot objects
├── scheduler.py          # Background polling thread (60 s interval + jitter)
├── storage.py            # Atomic JSON read/write helpers — prevents partial reads
├── predictor.py          # Monte Carlo simulation (100,000 iterations)
├── config.py             # Central config: paths, endpoints, election definitions, UBIGEO codes
├── actas_controller.py   # Controller for downloading and browsing official acta (ballot) images
├── requirements.txt
├── .env.example
└── AI/
    ├── rag.py            # RAGEngine: semantic search + pinned context, scheduled rebuild
    ├── data_loader.py    # Converts snapshots to labeled text chunks for embedding
    ├── embeddings.py     # Async embed_text / embed_texts via Ollama
    └── vectorstore.py    # In-memory cosine similarity vector store with disk persistence
```

---

## Data Pipeline

### 1. Ingestion (`fetcher.py`)
- Manages a Selenium WebDriver singleton (headless Chromium) to establish authenticated browser sessions, which ONPE requires for API access.
- Provides `fetch_national` and `fetch_geographic` functions with configurable retry logic and exponential backoff.
- Handles both national-level and geographic breakdowns (department → province → district, plus abroad).

### 2. Processing / ETL (`processor.py`)
- Normalizes raw ONPE JSON into structured Python dicts.
- Computes derived fields: participation rates, vote share percentages, candidate rankings.
- Assembles complete snapshot objects via `build_snapshot` that are consistent across all election types.

### 3. Storage (`storage.py`)
- All reads and writes go through this module to enforce consistent data contracts.
- Writes are atomic: data is written to a temporary file, then renamed to the target path, preventing partial reads during concurrent access.
- Manages the full data layout: current snapshots, historical series, geographic breakdowns, timelines.

### 4. Scheduling & Change Detection (`scheduler.py`)
- Daemon thread polls ONPE every 60 seconds (plus up to 15 s of random jitter to avoid thundering herd).
- Snapshots are only persisted when the `actas contabilizadas` (ballots counted) percentage changes by more than 0.1% (`MIN_PCT_CHANGE_TO_SAVE`) — this filters noise and keeps the history meaningful.
- Triggers downstream jobs (prediction, RAG rebuild) only on genuine data updates.

---

## Statistical Modeling (`predictor.py`)

Implements a **Monte Carlo simulation** with 100,000 iterations to estimate electoral outcome probabilities:

- Loads the current regional data distribution across Peru's 26 departments.
- For each iteration, samples vote counts using observed variance as a noise model.
- Tallies how often each candidate finishes in each position (1st, 2nd, 3rd, etc.).
- Outputs calibrated probabilities alongside confidence intervals.
- Results are written to `data/presidential/prediction.json` and served via the `/predictions` endpoint.

This approach mirrors standard electoral statistics methods: it quantifies uncertainty from incomplete vote counts rather than reporting a single deterministic projection.

---

## AI / NLP Layer (`AI/`)

A lightweight **Retrieval-Augmented Generation (RAG)** system that grounds LLM responses in real-time election data:

| Module | Responsibility |
|---|---|
| `data_loader.py` | Reads election snapshots and formats them into labeled text segments (national totals, regional overviews, timeline summaries, senate results, Monte Carlo output) for embedding |
| `embeddings.py` | Async batch embedding via Ollama (`nomic-embed-text`); handles single texts and bulk lists |
| `vectorstore.py` | In-memory store of `(text, embedding, source)` tuples; cosine similarity search; persisted to `data/ai/vectorstore.json` after each rebuild |
| `rag.py` | `RAGEngine` orchestrates the full retrieval pipeline: top-k semantic search, six always-included pinned sources, async rebuild with debouncing to avoid redundant work |

The system prompt enforces critical data interpretation rules — for example, preventing the LLM from confusing regional rankings with national rankings, and directing it to use Monte Carlo probabilities when available rather than improvising estimates.

---

## Data Layout

All persistent state lives under `Backend/data/`:

```
data/
├── metadata.json
├── logs/
│   └── onpe_backend.log
├── ai/
│   └── vectorstore.json        # Serialized RAG vectorstore
├── presidential/
│   ├── current.json            # Latest national snapshot
│   ├── prediction.json         # Monte Carlo output
│   ├── timeline.json           # Full time series for charts
│   ├── history/                # Per-acta-pct snapshots
│   └── geographic/
│       ├── regions/            # One JSON file per department UBIGEO
│       ├── provinces/
│       ├── districts/
│       └── abroad.json
├── senate_national/
├── senate_regional/
├── deputies/
└── parlamento_andino/
```

---

## API Endpoints

| Method | Path | Description |
|--------|-------|-------------|
| GET | `/` | API status and available elections |
| GET | `/status` | Scheduler info and last fetch metadata |
| GET | `/elections` | List all election keys |
| GET | `/elections/{key}` | Current snapshot for an election |
| GET | `/elections/{key}/history` | All historical snapshots |
| GET | `/elections/{key}/timeline` | Time-series data for charts |
| GET | `/geographic/regions` | All regional data |
| GET | `/geographic/regions/{ubigeo}` | Single department |
| GET | `/geographic/provinces/{ubigeo}` | Provinces for a department |
| GET | `/geographic/districts/{ubigeo}` | Districts for a province |
| GET | `/geographic/abroad` | Abroad voting data |
| GET | `/predictions` | Current Monte Carlo prediction |
| POST | `/predictions/run` | Trigger a fresh Monte Carlo run |
| POST | `/fetch/now` | Trigger an immediate data fetch |
| POST | `/LLM` | Streaming SSE AI chat (origin-guarded) |
| GET | `/actas/status` | Acta downloader status |
| GET | `/actas/browse/{path}` | Browse downloaded acta files |
| GET | `/actas/file/{path}` | Download an acta file |

---

## Configuration (`config.py`)

Single source of truth for all tunable parameters:

- `POLL_INTERVAL_SECONDS` (default 60) — scheduler polling frequency
- `MIN_PCT_CHANGE_TO_SAVE` (default 0.001) — minimum actas change to persist a snapshot
- `SELENIUM_HEADLESS`, `SELENIUM_MAX_RETRIES`, `SELENIUM_PAGE_LOAD_WAIT` — scraper behavior
- Election type definitions with ONPE endpoint templates
- Peruvian department UBIGEO mappings (25 departments + Callao)

---

## Environment Variables

Copy `.env.example` to `.env`:

```
OLLAMA_URL=http://localhost:11434
OLLAMA_LLM_MODEL=llama3.2
OLLAMA_EMBED_MODEL=nomic-embed-text
```

The application functions without Ollama — the `/LLM` endpoint will return errors, but all election data endpoints remain fully operational.

---

## Running Locally

```bash
python -m venv venv
source venv/bin/activate
pip install -r requirements.txt
uvicorn main:app --reload --port 8000
```

Chromium must be installed and reachable for the Selenium scraper. The Dockerfile installs `chromium` and `chromium-chromedriver` on Alpine automatically.

---

## Key Technical Highlights

- **Data quality enforcement**: change-detection threshold prevents persisting noisy micro-updates; atomic writes prevent data corruption.
- **Statistical rigor**: Monte Carlo simulation quantifies uncertainty rather than reporting point estimates.
- **Modular ETL**: fetching, processing, storage, and scheduling are fully decoupled — each can be tested and replaced independently.
- **RAG-grounded AI**: LLM responses are anchored to real-time data, not model weights, reducing hallucination risk in a domain where accuracy is critical.
- **Geographic hierarchy**: data is structured and queryable at national, department, province, and district levels, matching Peru's official administrative geography.
