import asyncio
import logging
from functools import lru_cache

from sentence_transformers import SentenceTransformer

logger = logging.getLogger(__name__)

_MODEL_ID = "all-MiniLM-L6-v2"


@lru_cache(maxsize=1)
def _get_encoder() -> SentenceTransformer:
    logger.info("[EMBED] Loading model: %s", _MODEL_ID)
    return SentenceTransformer(_MODEL_ID)


async def encode_text(text: str) -> list[float]:
    loop    = asyncio.get_event_loop()
    encoder = _get_encoder()
    return await loop.run_in_executor(None, lambda: encoder.encode(text).tolist())


async def encode_batch(texts: list[str]) -> list[list[float]]:
    loop    = asyncio.get_event_loop()
    encoder = _get_encoder()
    logger.info("[EMBED] Encoding %d chunks", len(texts))
    return await loop.run_in_executor(None, lambda: encoder.encode(texts).tolist())
