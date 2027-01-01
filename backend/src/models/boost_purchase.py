from datetime import datetime

from src.models.user import db


class BoostPurchase(db.Model):
    """One row per paid Stripe checkout, so each payment activates a boost only once"""
    id = db.Column(db.Integer, primary_key=True)
    stripe_session_id = db.Column(db.String(255), unique=True, nullable=False)
    equipment_id = db.Column(db.Integer, nullable=False)  # kept even if the listing is deleted
    boost_type = db.Column(db.String(30), nullable=False)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
