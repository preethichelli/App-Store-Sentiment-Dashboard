import faiss
import numpy as np
from typing import List

class ReviewVectorStore:
    def __init__(self, embedding_dim: int = 384):
        self._embedding_dim = embedding_dim
        self._index = faiss.IndexFlatIP(embedding_dim)
        self._texts = []
        self._metadatas = []

    def add_texts(self, texts: List[str], metadatas: List[dict], embeddings: List[list[float]]):
        if not texts:
            return
        embeddings_np = np.array(embeddings, dtype="float32")
        faiss.normalize_L2(embeddings_np)
        self._index.add(embeddings_np)
        self._texts.extend(texts)
        self._metadatas.extend(metadatas)

    def similarity_search(self, query_embedding: list[float], top_k: int = 5):
        if self._index.ntotal == 0:
            return []
        query_np = np.array([query_embedding], dtype="float32")
        faiss.normalize_L2(query_np)
        distances, indices = self._index.search(query_np, top_k)
        results = []
        for score, idx in zip(distances[0], indices[0]):
            if idx < 0 or idx >= len(self._texts):
                continue
            results.append({
                "score": float(score),
                "text": self._texts[idx],
                "metadata": self._metadatas[idx]
            })
        return results

    def clear(self):
        self._index.reset()
        self._texts.clear()
        self._metadatas.clear()
