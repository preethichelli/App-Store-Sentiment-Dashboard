import os
import json
import re
from collections import Counter
from flask import Blueprint, request, jsonify
from backend.utils import parse_review_csv, load_default_reviews, build_summary_text, build_sentiment_over_time, normalize_percentage

api = Blueprint("api", __name__, url_prefix="/api")

# In-memory store for uploaded reviews and analysis state
STORE = {
    "reviews": load_default_reviews(),
    "analysis": None
}


def prepare_reviews(reviews):
    """Give every review a stable action state used by the review workspace."""
    prepared = []
    for index, review in enumerate(reviews, start=1):
        item = dict(review)
        item.setdefault("id", str(index))
        item.setdefault("resolved", False)
        item.setdefault("reply", "")
        prepared.append(item)
    return prepared


STORE["reviews"] = prepare_reviews(STORE["reviews"])


def fallback_sentiment_and_issue(texts):
    """Keep the dashboard usable when optional Hugging Face models are unavailable."""
    positive_words = {"love", "great", "fast", "easy", "excellent", "useful", "reliable", "smooth", "polished", "quick"}
    negative_words = {"crash", "crashes", "freezes", "freeze", "laggy", "jerky", "slow", "drain", "unreliable", "miss", "loop", "error", "broken", "fails"}
    category_terms = {
        "Crash": ("crash", "black screen", "won't open"), "Login": ("login", "sign in", "password", "welcome screen"),
        "Performance": ("lag", "slow", "jerky", "frame rate", "performance"), "Battery": ("battery", "drain", "charge"),
        "Payment": ("checkout", "payment"), "Notification": ("notification", "alert"),
        "Feature Request": ("please add", "would like", "feature request", "wish"), "UI": ("ui", "layout", "navigation", "drawer")
    }
    sentiments, issues = [], []
    for text in texts:
        lower = text.lower()
        pos = sum(word in lower for word in positive_words)
        neg = sum(word in lower for word in negative_words)
        label = "Positive" if pos > neg else "Negative" if neg > pos else "Neutral"
        confidence = 0.8 if pos != neg else 0.6
        sentiments.append({"sentiment_label": label, "confidence": confidence,
                           "positive_score": confidence if label == "Positive" else 0.1,
                           "negative_score": confidence if label == "Negative" else 0.1,
                           "neutral_score": confidence if label == "Neutral" else 0.1})
        category = next((name for name, terms in category_terms.items() if any(term in lower for term in terms)), "Other")
        issues.append({"issue_category": category, "probabilities": {category: confidence}})
    return sentiments, issues


def fallback_topics(reviews, top_n=8):
    stop_words = {"the", "and", "for", "that", "this", "with", "after", "from", "have", "app", "latest", "update", "please", "when", "every", "even", "but", "not", "are", "was"}
    tokens = []
    for review in reviews:
        tokens.extend(word.lower() for word in re.findall(r"[a-zA-Z]{3,}", review.get("text", "")) if word.lower() not in stop_words)
    return [word for word, _ in Counter(tokens).most_common(top_n)]


def compute_analysis(reviews):
    texts = [review["text"] for review in reviews]
    # The optional transformer models are large downloads. Use them only when
    # explicitly enabled; the built-in NLP fallback keeps local dashboards fast.
    if os.environ.get("USE_HF_MODELS", "").lower() in {"1", "true", "yes"}:
        try:
            from backend.sentiment import analyze_reviews
            from backend.classifier import classify_texts
            sentiment_results = analyze_reviews(texts)
            issue_results = classify_texts(texts)
        except Exception:
            sentiment_results, issue_results = fallback_sentiment_and_issue(texts)
    else:
        sentiment_results, issue_results = fallback_sentiment_and_issue(texts)
    positive = sum(1 for item in sentiment_results if item["sentiment_label"] == "Positive")
    neutral = sum(1 for item in sentiment_results if item["sentiment_label"] == "Neutral")
    negative = sum(1 for item in sentiment_results if item["sentiment_label"] == "Negative")
    total = len(reviews)
    issue_distribution = {}
    for issue in ("Crash", "Login", "Performance", "Battery", "UI", "Payment", "Notification", "Security", "Bug", "Feature Request", "Other"):
        issue_distribution[issue] = 0
    for item in issue_results:
        category = item["issue_category"]
        issue_distribution[category] = issue_distribution.get(category, 0) + 1
    reviews_with_scores = []
    for review, sentiment, issue in zip(reviews, sentiment_results, issue_results):
        reviews_with_scores.append({
            **review,
            "sentiment_label": sentiment["sentiment_label"],
            "sentiment_confidence": sentiment["confidence"],
            "positive_score": sentiment["positive_score"],
            "neutral_score": sentiment["neutral_score"],
            "negative_score": sentiment["negative_score"],
            "issue_category": issue["issue_category"],
            "issue_probabilities": issue["probabilities"]
        })
    sentiment_scores = [item["positive_score"] - item["negative_score"] for item in sentiment_results]
    if os.environ.get("USE_HF_MODELS", "").lower() in {"1", "true", "yes"}:
        try:
            from backend.keyword_extractor import trending_topics, most_frequent_complaints
            trending = trending_topics(reviews)
            complaints = most_frequent_complaints(reviews)
        except Exception:
            trending = fallback_topics(reviews)
            complaints = trending[:6]
    else:
        trending = fallback_topics(reviews)
        complaints = trending[:6]
    summary = build_summary_text({
        "sentiment_stats": {
            "positive_pct": normalize_percentage((positive / total) * 100 if total else 0),
            "neutral_pct": normalize_percentage((neutral / total) * 100 if total else 0),
            "negative_pct": normalize_percentage((negative / total) * 100 if total else 0),
        },
        "issue_distribution": issue_distribution,
        "trending_topics": trending
    })
    return {
        "reviews": reviews_with_scores,
        "sentiment_stats": {
            "total_reviews": total,
            "positive_pct": normalize_percentage((positive / total) * 100 if total else 0),
            "neutral_pct": normalize_percentage((neutral / total) * 100 if total else 0),
            "negative_pct": normalize_percentage((negative / total) * 100 if total else 0),
            "average_rating": (sum(review.get("rating", 0) for review in reviews) / total if total else 0),
            "average_sentiment_score": sum(sentiment_scores) / total if total else 0
        },
        "issue_distribution": issue_distribution,
        "trending_topics": trending,
        "most_frequent_complaints": complaints,
        "summary_text": summary,
        "sentiment_over_time": build_sentiment_over_time(reviews, sentiment_scores)
    }


def refresh_store():
    STORE["analysis"] = compute_analysis(STORE["reviews"])
    # Vector indexing is optional and can require large external models. It is
    # deferred to the AI Q&A endpoint so the core dashboard always starts.


def ensure_store_ready():
    """Build ML-derived data only when an endpoint needs it.

    This keeps Flask startup fast; model downloads and loading happen on the
    first analysis-related request instead of during application import.
    """
    if STORE["analysis"] is None:
        refresh_store()


def answer_with_local_rag(question):
    """Dependency-free retrieval for local dashboards and offline demos."""
    stop_words = {"why", "what", "when", "where", "which", "with", "from", "that", "this", "users", "user", "having", "about", "their", "they", "are", "and", "the", "for", "can", "you", "please"}
    words = {word.lower() for word in re.findall(r"[a-zA-Z]{3,}", question) if word.lower() not in stop_words}
    scored = []
    for review in STORE["analysis"]["reviews"]:
        haystack = set(re.findall(r"[a-zA-Z]{3,}", f"{review.get('title', '')} {review.get('text', '')} {review.get('issue_category', '')}".lower()))
        score = len(words & haystack)
        scored.append((score, review))
    matches = [review for score, review in sorted(scored, key=lambda item: item[0], reverse=True)[:5] if score > 0]
    if not matches:
        matches = STORE["analysis"]["reviews"][:3]
    negative = [review for review in matches if review.get("sentiment_label") == "Negative"]
    categories = Counter(review.get("issue_category", "Other") for review in matches)
    leading = categories.most_common(1)[0][0] if categories else "feedback"
    if negative:
        examples = "; ".join((review.get("title") or review.get("text", ""))[:90] for review in negative[:2])
        answer = f"I found {len(negative)} negative review{'s' if len(negative) != 1 else ''} most relevant to your question. The leading theme is {leading.lower()}. Examples: {examples}."
    else:
        answer = f"The most relevant reviews are mainly about {leading.lower()}. The matching feedback is available below for follow-up."
    retrieved = [{"text": review["text"], "metadata": {"title": review.get("title"), "version": review.get("version"), "device": review.get("device"), "platform": review.get("platform")}} for review in matches]
    return {"question": question, "answer": answer, "retrieved_reviews": retrieved, "mode": "local"}

@api.route("/upload", methods=["POST"])
def upload_reviews():
    if "file" not in request.files:
        return jsonify({"error": "No file part"}), 400
    uploaded = request.files["file"]
    if uploaded.filename == "":
        return jsonify({"error": "No file selected"}), 400
    try:
        reviews = parse_review_csv(uploaded)
    except Exception as exc:
        return jsonify({"error": str(exc)}), 400
    STORE["reviews"] = prepare_reviews(reviews)
    refresh_store()
    return jsonify({"message": "Reviews uploaded and indexed.", "total_reviews": len(reviews)})

@api.route("/analyze", methods=["POST"])
def analyze():
    ensure_store_ready()
    return jsonify(STORE["analysis"])

@api.route("/ask", methods=["POST"])
def ask():
    payload = request.json or {}
    question = payload.get("question", "")
    if not question:
        return jsonify({"error": "Question text is required."}), 400
    ensure_store_ready()
    if os.environ.get("USE_HF_MODELS", "").lower() in {"1", "true", "yes"} and os.environ.get("OPENAI_API_KEY"):
        try:
            from backend.rag import index_reviews, ask_question
            index_reviews(STORE["reviews"])
            answer_payload = ask_question(question)
        except Exception:
            answer_payload = answer_with_local_rag(question)
    else:
        answer_payload = answer_with_local_rag(question)
    return jsonify(answer_payload)

@api.route("/dashboard", methods=["GET"])
def dashboard():
    ensure_store_ready()
    return jsonify({
        "metrics": {
            "total_reviews": STORE["analysis"]["sentiment_stats"]["total_reviews"],
            "average_rating": STORE["analysis"]["sentiment_stats"]["average_rating"],
            "positive_pct": STORE["analysis"]["sentiment_stats"]["positive_pct"],
            "neutral_pct": STORE["analysis"]["sentiment_stats"]["neutral_pct"],
            "negative_pct": STORE["analysis"]["sentiment_stats"]["negative_pct"],
        },
        "summary_text": STORE["analysis"]["summary_text"],
        "top_keywords": STORE["analysis"]["trending_topics"],
        "issue_distribution": STORE["analysis"]["issue_distribution"],
        "sentiment_over_time": STORE["analysis"]["sentiment_over_time"],
        "recent_reviews": STORE["analysis"]["reviews"][:6]
    })

@api.route("/reviews", methods=["GET"])
def reviews():
    ensure_store_ready()
    return jsonify({"reviews": STORE["analysis"]["reviews"]})


def get_review_or_404(review_id):
    review = next((item for item in STORE["reviews"] if str(item.get("id")) == str(review_id)), None)
    if review is None:
        return None, (jsonify({"error": "Review not found."}), 404)
    return review, None


@api.route("/reviews/<review_id>/reply", methods=["POST"])
def reply_to_review(review_id):
    review, error = get_review_or_404(review_id)
    if error:
        return error
    payload = request.json or {}
    if "message" not in payload or not isinstance(payload["message"], str):
        return jsonify({"error": "A reply message is required."}), 400
    message = payload["message"].strip()
    review["reply"] = message
    STORE["analysis"] = None
    ensure_store_ready()
    return jsonify({"review": next(item for item in STORE["analysis"]["reviews"] if str(item["id"]) == str(review_id))})


@api.route("/reviews/<review_id>/resolve", methods=["POST"])
def resolve_review(review_id):
    review, error = get_review_or_404(review_id)
    if error:
        return error
    review["resolved"] = bool((request.json or {}).get("resolved", True))
    STORE["analysis"] = None
    ensure_store_ready()
    return jsonify({"review": next(item for item in STORE["analysis"]["reviews"] if str(item["id"]) == str(review_id))})


# Simple in-memory settings and notifications for frontend interactions
SETTINGS = {
    "notifications_enabled": True,
    "refresh_interval_seconds": 60,
    "theme": "light",
    "reduce_motion": False
}

PROFILE = {
    'name': 'Alex Rivera',
    'role': 'Admin',
    'email': 'alex.rivera@example.com',
    'avatar': 'https://lh3.googleusercontent.com/aida-public/AB6AXuDBFGk01NxtHydK37yWyUaL-O47l8SH92kg1W12JQQL3cD8sGYVDxowTjkJubhnavYPqS-hSm0iwqWX2cDTRYuFqOzNA1pbdQ3UHh4sjDRfwJwJyOImK6xqHOYnQHdAlSAZnB_kEFMlOGn9sI5twxa5hqLjxsr15ECSopwhtvw_3cCrAC3ZdfgJeYC2j7S1r_Q5-GU8bZm9iV8PV2Ten1qmazKFihAnYarIbcDkdGwKcVuAGfkpJU4L'
}

NOTIFICATIONS = [
    {"id": 1, "title": "Crash spike detected", "time": "2m ago", "read": False},
    {"id": 2, "title": "New review matched keyword 'login'", "time": "1h ago", "read": False},
    {"id": 3, "title": "Indexing completed", "time": "3h ago", "read": True}
]

SUPPORT_TICKETS = []


@api.route('/notifications', methods=['GET'])
def get_notifications():
    return jsonify({"notifications": NOTIFICATIONS})


@api.route('/notifications/mark_read', methods=['POST'])
def mark_notification_read():
    data = request.json or {}
    nid = data.get('id')
    for n in NOTIFICATIONS:
        if n['id'] == nid:
            n['read'] = True
            return jsonify({'ok': True})
    return jsonify({'error': 'Not found'}), 404


@api.route('/settings', methods=['GET', 'POST', 'DELETE'])
def settings_route():
    if request.method == 'GET':
        return jsonify(SETTINGS)
    if request.method == 'DELETE':
        SETTINGS.update({"notifications_enabled": True, "refresh_interval_seconds": 60, "theme": "light", "reduce_motion": False})
        return jsonify(SETTINGS)
    payload = request.json or {}
    if 'theme' in payload and payload['theme'] not in {'light', 'dark'}:
        return jsonify({'error': 'Theme must be light or dark.'}), 400
    if 'refresh_interval_seconds' in payload:
        try:
            interval = int(payload['refresh_interval_seconds'])
        except (TypeError, ValueError):
            return jsonify({'error': 'Refresh interval must be a number.'}), 400
        if not 15 <= interval <= 3600:
            return jsonify({'error': 'Refresh interval must be between 15 and 3600 seconds.'}), 400
        SETTINGS['refresh_interval_seconds'] = interval
    for k in ('notifications_enabled', 'theme', 'reduce_motion'):
        if k in payload:
            SETTINGS[k] = payload[k]
    return jsonify(SETTINGS)


@api.route('/profile', methods=['GET', 'POST'])
def profile_route():
    if request.method == 'GET':
        return jsonify(PROFILE)
    data = request.json or {}
    PROFILE.update({k: data[k] for k in ('name', 'role', 'email') if k in data})
    return jsonify(PROFILE)


@api.route('/support/tickets', methods=['GET', 'POST'])
def support_tickets():
    if request.method == 'GET':
        return jsonify({'tickets': SUPPORT_TICKETS})
    data = request.json or {}
    subject = (data.get('subject') or '').strip()
    message = (data.get('message') or '').strip()
    if not subject or not message:
        return jsonify({'error': 'Subject and message are required.'}), 400
    ticket = {'id': len(SUPPORT_TICKETS) + 1, 'subject': subject, 'message': message, 'status': 'Open'}
    SUPPORT_TICKETS.insert(0, ticket)
    return jsonify({'ticket': ticket}), 201


@api.route('/support/tickets/<int:ticket_id>', methods=['DELETE'])
def delete_support_ticket(ticket_id):
    for ticket in list(SUPPORT_TICKETS):
        if ticket['id'] == ticket_id:
            SUPPORT_TICKETS.remove(ticket)
            return jsonify({'ok': True})
    return jsonify({'error': 'Ticket not found.'}), 404


@api.route('/admin/overview', methods=['GET'])
def admin_overview():
    ensure_store_ready()
    reviews = STORE['analysis']['reviews']
    return jsonify({
        'profile': PROFILE,
        'total_reviews': len(reviews),
        'unresolved_reviews': [review for review in reviews if not review.get('resolved')],
        'open_support_tickets': len([ticket for ticket in SUPPORT_TICKETS if ticket['status'] == 'Open'])
    })


@api.route('/search', methods=['POST'])
def search_route():
    ensure_store_ready()
    data = request.json or {}
    q = (data.get('query') or '').strip().lower()
    if not q:
        return jsonify({'results': STORE['analysis']['reviews'][:50]})
    results = [r for r in STORE['analysis']['reviews'] if q in (r.get('text') or '').lower() or q in (r.get('title') or '').lower()]
    return jsonify({'results': results[:100]})
