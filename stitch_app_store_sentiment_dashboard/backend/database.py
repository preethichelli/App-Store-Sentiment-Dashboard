"""SQLite persistence and deterministic demo-data seeding for the dashboard."""
from __future__ import annotations

import random
import sqlite3
from datetime import date, timedelta
from pathlib import Path

from backend.utils import load_default_reviews

DB_PATH = Path(__file__).resolve().parent.parent / "data" / "sentiment_dashboard.db"


def connection():
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    db = sqlite3.connect(DB_PATH)
    db.row_factory = sqlite3.Row
    return db


def generated_reviews(count: int = 3000) -> list[dict]:
    """Create varied, reproducible product-feedback records for local analytics."""
    rng = random.Random(20260720)
    scenarios = [
        ("Crash", "The app crashes when I open {area}. Please fix this.", 1),
        ("Login", "Login keeps returning me to the welcome screen after {area}.", 1),
        ("Performance", "The {area} screen is slow and laggy after the update.", 2),
        ("Battery", "Battery drain is severe while using {area}.", 2),
        ("Payment", "Checkout freezes when I try to pay for {area}.", 1),
        ("Notification", "Notifications for {area} arrive late or do not show up.", 2),
        ("Feature Request", "Please add a way to customize {area}; it would be very useful.", 3),
        ("UI", "The new {area} layout is confusing on a smaller screen.", 3),
        ("Other", "The latest update is fast, polished, and easy to use for {area}.", 5),
        ("Other", "I love how quickly {area} loads now. Great improvement.", 5),
    ]
    areas = ["analytics", "account settings", "the main feed", "checkout", "notifications", "search", "reports", "onboarding"]
    versions = ["2.3.9", "2.4.0", "2.4.1", "2.4.2", "2.5.0"]
    devices = ["iPhone 13", "iPhone 15", "Pixel 8", "Samsung Galaxy S24", "iPad Air"]
    platforms = ["iOS 17.6", "iOS 18.0", "Android 14", "Android 15", "iPadOS 17.6"]
    start = date(2025, 7, 21)
    reviews = []
    for index in range(count):
        category, template, rating = rng.choice(scenarios)
        area = rng.choice(areas)
        reviews.append({
            "title": f"{category}: {area.title()}",
            "text": template.format(area=area),
            "rating": rating,
            "version": rng.choice(versions),
            "device": rng.choice(devices),
            "platform": rng.choice(platforms),
            "date": (start + timedelta(days=index // 9)).isoformat(),
            "resolved": False,
            "reply": ""
        })
    return reviews


def initialize_database():
    with connection() as db:
        db.execute("""CREATE TABLE IF NOT EXISTS reviews (
            id INTEGER PRIMARY KEY AUTOINCREMENT, text TEXT NOT NULL, rating REAL NOT NULL,
            title TEXT, version TEXT, device TEXT, platform TEXT, date TEXT,
            resolved INTEGER NOT NULL DEFAULT 0, reply TEXT NOT NULL DEFAULT ''
        )""")
        count = db.execute("SELECT COUNT(*) FROM reviews").fetchone()[0]
        if count == 0:
            save_reviews([*load_default_reviews(), *generated_reviews()], replace=True, db=db)


def save_reviews(reviews: list[dict], replace: bool = False, db=None):
    owns_connection = db is None
    db = db or connection()
    try:
        if replace:
            db.execute("DELETE FROM reviews")
        db.executemany(
            "INSERT INTO reviews (text, rating, title, version, device, platform, date, resolved, reply) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
            [(item.get("text", ""), item.get("rating", 0), item.get("title", ""), item.get("version", ""), item.get("device", ""), item.get("platform", ""), item.get("date", ""), int(bool(item.get("resolved", False))), item.get("reply", "")) for item in reviews]
        )
        db.commit()
    finally:
        if owns_connection:
            db.close()


def load_reviews() -> list[dict]:
    with connection() as db:
        rows = db.execute("SELECT * FROM reviews ORDER BY id").fetchall()
    return [{**dict(row), "resolved": bool(row["resolved"]), "id": str(row["id"])} for row in rows]


def update_review_action(review_id, *, reply=None, resolved=None):
    updates, values = [], []
    if reply is not None:
        updates.append("reply = ?"); values.append(reply)
    if resolved is not None:
        updates.append("resolved = ?"); values.append(int(bool(resolved)))
    if not updates:
        return
    values.append(int(review_id))
    with connection() as db:
        db.execute(f"UPDATE reviews SET {', '.join(updates)} WHERE id = ?", values)
        db.commit()
