import asyncio
import json
import logging
from pathlib import Path
from typing import Optional

from AI.data_loader import gather_chunks, VERSION
from AI.embeddings import encode_text, encode_batch
from AI.vectorstore import EmbeddingIndex

logger = logging.getLogger(__name__)

_META_FILE = Path(__file__).parent.parent / "data" / "metadata.json"


def _current_data_ts() -> str:
    if not _META_FILE.exists():
        return "unknown"
    try:
        data = json.loads(_META_FILE.read_text(encoding="utf-8"))
        return data.get("last_full_fetch") or "unknown"
    except Exception:
        return "unknown"


class RetrievalEngine:
    _ANCHOR_SOURCES = [
        "presidential_current",
        "prediction",
        "senate_national_current",
        "parlamento_andino_current",
        "regions_overview",
        "provinces_overview",
    ]
    _QUERY_TIMEOUT = 8.0

    def __init__(self) -> None:
        self.index        = EmbeddingIndex()
        self._rebuild_lock = asyncio.Lock()
        self._initialized  = False
        self._event_loop: Optional[asyncio.AbstractEventLoop] = None

    async def startup(self) -> None:
        self._event_loop = asyncio.get_running_loop()
        async with self._rebuild_lock:
            if self._initialized:
                return
            stored_v = self.index.restore()
            if stored_v and self.index.documents:
                logger.info(
                    "[RAG] Index restored at startup (%d chunks, v=%s)",
                    len(self.index.documents), stored_v,
                )
                self._initialized = True
            else:
                logger.info("[RAG] No index on disk — building from scratch…")
                await self._refresh_index()
                self._initialized = True

    def schedule_rebuild(self) -> None:
        if self._event_loop and self._event_loop.is_running():
            asyncio.run_coroutine_threadsafe(self._do_rebuild(), self._event_loop)
            logger.info("[RAG] Rebuild queued from background thread")
        else:
            self._initialized = False
            logger.info("[RAG] Event loop unavailable — rebuild deferred")

    async def _do_rebuild(self) -> None:
        async with self._rebuild_lock:
            self._initialized = False
            await self._refresh_index()
            self._initialized = True

    async def _refresh_index(self) -> None:
        target_v = f"{_current_data_ts()}|v{VERSION}"
        stored_v = self.index.restore()

        if stored_v == target_v and self.index.documents:
            logger.info("[RAG] Index up to date (v=%s), skipping rebuild", target_v)
            return

        logger.info("[RAG] Building index (v=%s)…", target_v)
        chunks = gather_chunks()
        if not chunks:
            logger.warning("[RAG] No data chunks available yet")
            return

        texts = [c["text"]   for c in chunks]
        metas = [{"source": c["source"]} for c in chunks]
        try:
            vectors = await encode_batch(texts)
        except Exception as exc:
            logger.error("[RAG] Embedding error: %s", exc)
            return

        self.index.index_all(texts, vectors, metas)
        self.index.persist(target_v)
        self.index.version = target_v
        logger.info("[RAG] Index ready with %d chunks", len(chunks))

    async def retrieve(self, query: str, k: int = 6) -> str:
        if not self._initialized:
            await self.startup()

        if not self.index.documents:
            return "No electoral data available at this moment."

        anchored        = self.index.fetch_by_source(self._ANCHOR_SOURCES)
        anchor_sources  = {r["metadata"].get("source") for r in anchored}
        semantic: list[dict] = []

        if self._rebuild_lock.locked():
            logger.info("[RAG] Rebuild in progress — returning anchored context only")
        else:
            try:
                q_vec    = await asyncio.wait_for(encode_text(query), timeout=self._QUERY_TIMEOUT)
                semantic = self.index.query(q_vec, k=k, exclude_sources=anchor_sources)
            except asyncio.TimeoutError:
                logger.warning("[RAG] Query embedding timed out — anchored only")
            except Exception as exc:
                logger.warning("[RAG] Semantic search error (%s) — anchored only", exc)

        combined = anchored + semantic
        logger.debug(
            "[RAG] Context: %d anchored + %d semantic = %d total",
            len(anchored), len(semantic), len(combined),
        )
        return "\n\n---\n\n".join(r["text"] for r in combined)


retrieval_engine = RetrievalEngine()
