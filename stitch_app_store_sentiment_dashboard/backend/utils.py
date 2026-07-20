import os
import re
import json
from pathlib import Path
import pandas as pd

REVIEW_FIELDS = {
    "text": ["review", "body", "content", "comment", "message", "feedback"],
    "rating": ["rating", "score", "stars"],
    "title": ["title", "summary", "headline"],
    "version": ["version", "app_version", "release"],
    "device": ["device", "device_model", "hardware"],
    "platform": ["platform", "os", "os_version"],
    "date": ["date", "timestamp", "created_at", "review_date"]
}

SAMPLE_REVIEWS = [
    {
        "text": "The latest update fixed the onboarding flow, but the login page still freezes for me on iOS 17.",
        "rating": 3,
        "title": "Login freeze remains",
        "version": "2.4.1",
        "device": "iPhone 13",
        "platform": "iOS 17"
    },
    {
        "text": "Battery drain is much worse after the last patch. I have to charge twice a day now.",
        "rating": 2,
        "title": "Battery drain after update",
        "version": "2.4.0",
        "device": "iPhone 14 Pro",
        "platform": "iOS 17.1"
    },
    {
        "text": "I love the new analytics page and how quickly the charts load. Great work!",
        "rating": 5,
        "title": "Smooth charts and fast load",
        "version": "2.3.9",
        "device": "iPhone 12",
        "platform": "iOS 16.5"
    },
    {
        "text": "The app crashes every time I open the checkout flow. Payments are impossible.",
        "rating": 1,
        "title": "Crash in checkout",
        "version": "2.4.0",
        "device": "iPhone 13 Mini",
        "platform": "iOS 17.1"
    },
    {
        "text": "Notifications are unreliable and I never receive the alert when a new message arrives.",
        "rating": 2,
        "title": "Missing notifications",
        "version": "2.4.1",
        "device": "iPhone 11",
        "platform": "iOS 16.7"
    }
]

DEFAULT_REVIEWS_FILE = Path(__file__).resolve().parent.parent / "data" / "app_reviews.csv"


def clean_review_text(text: str) -> str:
    if text is None:
        return ""
    text = str(text).strip()
    text = re.sub(r"\s+", " ", text)
    return text


def parse_rating(value) -> float:
    """Convert a CSV rating into a valid app-store rating without failing uploads."""
    if pd.isna(value):
        return 0.0
    try:
        rating = float(str(value).strip())
    except (TypeError, ValueError):
        return 0.0
    return max(0.0, min(5.0, rating))


def parse_review_csv(stream) -> list[dict]:
    try:
        df = pd.read_csv(stream, encoding="utf-8", on_bad_lines="skip")
    except Exception:
        stream.seek(0)
        df = pd.read_csv(stream, encoding="latin-1", on_bad_lines="skip")

    columns = {col.lower(): col for col in df.columns}
    normalized = {}
    for target, candidates in REVIEW_FIELDS.items():
        for candidate in candidates:
            if candidate in columns:
                normalized[target] = columns[candidate]
                break

    if "text" not in normalized:
        raise ValueError("CSV file must contain a review text column like review, body, or comment.")

    reviews = []
    for _, row in df.iterrows():
        text = clean_review_text(row.get(normalized["text"], ""))
        if not text:
            continue
        review = {
            "text": text,
            "rating": parse_rating(row.get(normalized.get("rating"), 0)),
            "title": clean_review_text(row.get(normalized.get("title"), "")),
            "version": clean_review_text(row.get(normalized.get("version"), "")),
            "device": clean_review_text(row.get(normalized.get("device"), "")),
            "platform": clean_review_text(row.get(normalized.get("platform"), "")),
            "date": clean_review_text(row.get(normalized.get("date"), ""))
        }
        reviews.append(review)

    if not reviews:
        raise ValueError("No valid reviews were found in the uploaded CSV.")

    return reviews


def load_default_reviews() -> list[dict]:
    if DEFAULT_REVIEWS_FILE.is_file():
        try:
            return parse_review_csv(DEFAULT_REVIEWS_FILE)
        except Exception:
            # Keep the dashboard usable if a locally edited seed file is invalid.
            pass
    return [dict(review) for review in SAMPLE_REVIEWS]


def build_summary_text(analysis: dict) -> str:
    sentiments = analysis["sentiment_stats"]
    issues = analysis["issue_distribution"]
    top_issue = max(issues, key=issues.get) if issues else "No issue"
    return (
        f"AI detected a {sentiments['positive_pct']:.0f}% positive review share with "
        f"{sentiments['negative_pct']:.0f}% negative feedback. The leading concern is {top_issue.lower()} "
        f"and the most frequent complaint topics include {', '.join(analysis['trending_topics'][:3])}."
    )


def build_sentiment_over_time(reviews: list[dict], sentiment_scores: list[float]) -> list[dict]:
    if not reviews:
        return []
    total = len(reviews)
    window = min(total, 7)
    step = max(1, total // window)
    points = []
    for i in range(window):
        index = min(total - 1, i * step)
        points.append({
            "label": f"Day {i + 1}",
            "score": float(sentiment_scores[index])
        })
    return points


def normalize_percentage(value: float) -> float:
    if value is None:
        return 0.0
    return max(0.0, min(100.0, float(value)))
