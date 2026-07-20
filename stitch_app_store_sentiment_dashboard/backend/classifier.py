from transformers import pipeline

CATEGORIES = [
    "Crash",
    "Login",
    "Performance",
    "Battery",
    "UI",
    "Payment",
    "Notification",
    "Security",
    "Bug",
    "Feature Request",
    "Other"
]
_classifier = None


def get_issue_classifier():
    global _classifier
    if _classifier is None:
        _classifier = pipeline("zero-shot-classification", model="facebook/bart-large-mnli")
    return _classifier


def classify_texts(texts: list[str]) -> list[dict]:
    if not texts:
        return []
    classifier = get_issue_classifier()
    results = []
    for text in texts:
        prediction = classifier(text, candidate_labels=CATEGORIES, multi_label=False)
        labels = prediction.get("labels", [])
        scores = prediction.get("scores", [])
        if labels and scores:
            results.append({
                "issue_category": labels[0],
                "probabilities": {labels[i]: float(scores[i]) for i in range(len(labels))}
            })
        else:
            results.append({"issue_category": "Other", "probabilities": {label: 0.0 for label in CATEGORIES}})
    return results
