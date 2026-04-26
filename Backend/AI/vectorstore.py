import json
import logging
import math
from pathlib import Path
from typing import Optional

logger = logging.getLogger(__name__)

INDEX_FILE = Path(__file__).parent.parent / "data" / "ai" / "vectorstore.json"


def _cosine_sim(a: list[float], b: list[float]) -> float:
    dot   = sum(x * y for x, y in zip(a, b))
    mag_a = math.sqrt(sum(x * x for x in a))
    mag_b = math.sqrt(sum(x * x for x in b))
    if mag_a == 0 or mag_b == 0:
        return 0.0
    return dot / (mag_a * mag_b)


class EmbeddingIndex:
    def __init__(self) -> None:
        self.documents: list[str] = []
        self.tags:      list[dict] = []
        self.vectors:   list[list[float]] = []
        self.version:   Optional[str] = None

    def index_all(
        self,
        documents: list[str],
        vectors: list[list[float]],
        tags: list[dict],
    ) -> None:
        self.documents = documents
        self.vectors   = vectors
        self.tags      = tags

    def query(
        self,
        query_vector: list[float],
        k: int = 6,
        exclude_sources: set[str] | None = None,
    ) -> list[dict]:
        if not self.vectors:
            return []
        exclude_sources = exclude_sources or set()
        scored = [
            (i, _cosine_sim(query_vector, vec))
            for i, vec in enumerate(self.vectors)
            if self.tags[i].get("source") not in exclude_sources
        ]
        scored.sort(key=lambda x: x[1], reverse=True)
        return [
            {
                "text":     self.documents[i],
                "score":    round(score, 4),
                "metadata": self.tags[i],
            }
            for i, score in scored[:k]
        ]

    def fetch_by_source(self, sources: list[str]) -> list[dict]:
        return [
            {"text": self.documents[i], "score": 1.0, "metadata": self.tags[i]}
            for i, tag in enumerate(self.tags)
            if tag.get("source") in sources
        ]

    def persist(self, version: str) -> None:
        INDEX_FILE.parent.mkdir(parents=True, exist_ok=True)
        payload = {
            "timestamp":  version,
            "texts":      self.documents,
            "metadatas":  self.tags,
            "embeddings": self.vectors,
        }
        tmp = INDEX_FILE.with_suffix(".tmp")
        tmp.write_text(json.dumps(payload, ensure_ascii=False), encoding="utf-8")
        tmp.replace(INDEX_FILE)
        logger.info("[INDEX] Saved %d chunks (v=%s)", len(self.documents), version)

    def restore(self) -> Optional[str]:
        if not INDEX_FILE.exists():
            return None
        try:
            data = json.loads(INDEX_FILE.read_text(encoding="utf-8"))
            self.documents = data["texts"]
            self.tags      = data["metadatas"]
            self.vectors   = data["embeddings"]
            self.version   = data.get("timestamp")
            logger.info("[INDEX] Loaded %d chunks", len(self.documents))
            return self.version
        except Exception as exc:
            logger.warning("[INDEX] Load failed: %s", exc)
            return None
