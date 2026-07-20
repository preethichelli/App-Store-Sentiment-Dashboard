from keybert import KeyBERT
from .utils import clean_review_text

_model = None


def get_keyword_model():
    global _model
    if _model is None:
        _model = KeyBERT(model="all-MiniLM-L6-v2")
    return _model


def extract_keywords(reviews: list[dict], top_n: int = 15) -> list[str]:
    texts = [clean_review_text(review["text"]) for review in reviews if review.get("text")]
    if not texts:
        return []
    model = get_keyword_model()
    joined = " ".join(texts)
    keywords = model.extract_keywords(joined, keyphrase_ngram_range=(1, 2), stop_words="english", top_n=top_n)
    return [keyword for keyword, score in keywords]


def trending_topics(reviews: list[dict], top_n: int = 8) -> list[str]:
    return extract_keywords(reviews, top_n=top_n)


def most_frequent_complaints(reviews: list[dict], top_n: int = 6) -> list[str]:
    return extract_keywords(reviews, top_n=top_n)
