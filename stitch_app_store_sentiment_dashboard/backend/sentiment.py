from transformers import AutoTokenizer, AutoModelForSequenceClassification, pipeline
from backend.utils import clean_review_text

MODEL_NAME = "cardiffnlp/twitter-roberta-base-sentiment-latest"
LABEL_MAPPING = {"LABEL_0": "Negative", "LABEL_1": "Neutral", "LABEL_2": "Positive"}
_analyzer = None


def get_sentiment_analyzer():
    global _analyzer
    if _analyzer is None:
        tokenizer = AutoTokenizer.from_pretrained(MODEL_NAME)
        model = AutoModelForSequenceClassification.from_pretrained(MODEL_NAME)
        _analyzer = pipeline("sentiment-analysis", model=model, tokenizer=tokenizer, return_all_scores=True)
    return _analyzer


def analyze_reviews(texts: list[str]) -> list[dict]:
    if not texts:
        return []
    analyzer = get_sentiment_analyzer()
    clean_texts = [clean_review_text(text) for text in texts]
    raw_results = analyzer(clean_texts, truncation=True)
    results = []
    for item in raw_results:
        label_scores = sorted(item, key=lambda x: x["score"], reverse=True)
        output = {
            "positive_score": 0.0,
            "neutral_score": 0.0,
            "negative_score": 0.0,
            "sentiment_label": "Neutral",
            "confidence": 0.0
        }
        for score_data in label_scores:
            label = LABEL_MAPPING.get(score_data["label"], score_data["label"])
            output[f"{label.lower()}_score"] = float(score_data["score"])
        top_label = label_scores[0]
        output["sentiment_label"] = LABEL_MAPPING.get(top_label["label"], top_label["label"])
        output["confidence"] = float(top_label["score"])
        results.append(output)
    return results
