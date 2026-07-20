import os
import json
from typing import List
from langchain_core.prompts import PromptTemplate
from langchain_openai import ChatOpenAI
from dotenv import load_dotenv
from backend.embeddings import embed_texts, get_embedding_model
from backend.vector_store import ReviewVectorStore
from backend.utils import clean_review_text

load_dotenv()

OPENAI_API_KEY = os.environ.get("OPENAI_API_KEY")
OPENAI_MODEL = os.environ.get("OPENAI_MODEL", "gpt-4o-mini")

vector_store = ReviewVectorStore(embedding_dim=384)

PROMPT_TEMPLATE = (
    "You are an analytics assistant. Use only the retrieved reviews below to answer the question. "
    "If the answer is not present, say you cannot answer from the data.\n\n"
    "Retrieved reviews:\n{context}\n\n"
    "Question: {question}\n"
    "Answer concisely using the review content."
)


def prepare_context(retrieved: List[dict]) -> str:
    parts = []
    for item in retrieved:
        metadata = item.get("metadata", {})
        header = []
        if metadata.get("version"):
            header.append(f"Version: {metadata['version']}")
        if metadata.get("device"):
            header.append(f"Device: {metadata['device']}")
        parts.append(" | ".join(header) + "\n" + item["text"])
    return "\n---\n".join(parts)


def index_reviews(reviews: List[dict]):
    vector_store.clear()
    texts = [clean_review_text(review["text"]) for review in reviews]
    metadatas = [{
        "title": review.get("title"),
        "version": review.get("version"),
        "device": review.get("device"),
        "platform": review.get("platform")
    } for review in reviews]
    embeddings = embed_texts(texts)
    vector_store.add_texts(texts, metadatas, embeddings)


def retrieve_reviews(question: str, top_k: int = 5) -> List[dict]:
    query_embedding = embed_texts([clean_review_text(question)])[0]
    return vector_store.similarity_search(query_embedding, top_k=top_k)


def generate_answer(question: str, retrieved_reviews: List[dict]) -> str:
    if not retrieved_reviews:
        return "No relevant review context is available to answer that question."
    if not OPENAI_API_KEY:
        return "AI answers are unavailable until OPENAI_API_KEY is configured."
    context = prepare_context(retrieved_reviews)
    prompt = PromptTemplate(template=PROMPT_TEMPLATE, input_variables=["context", "question"])
    llm = ChatOpenAI(
        model=OPENAI_MODEL,
        temperature=0.2,
        api_key=OPENAI_API_KEY,
    )
    response = llm.invoke(prompt.format(context=context, question=question))
    if hasattr(response, "content"):
        return response.content
    return str(response)


def ask_question(question: str, top_k: int = 5) -> dict:
    retrieved = retrieve_reviews(question, top_k=top_k)
    answer = generate_answer(question, retrieved)
    return {
        "question": question,
        "answer": answer,
        "retrieved_reviews": retrieved
    }
