from datetime import datetime

from src.models.user import db

REASONS = {
    'scam': 'Scam or asking to pay elsewhere',
    'unsafe': 'Unsafe or broken gear',
    'wrong': 'Wrong or misleading details',
    'prohibited': 'Not allowed on the site',
    'behavior': 'Rude or threatening behavior',
    'other': 'Something else',
}


class Report(db.Model):
    """Someone asks us to look at a person, and maybe at one of their listings"""
    id = db.Column(db.Integer, primary_key=True)
    reporter_id = db.Column(db.Integer, db.ForeignKey('user.id'), nullable=False)
    user_id = db.Column(db.Integer, db.ForeignKey('user.id'), nullable=False, index=True)
    equipment_id = db.Column(db.Integer, db.ForeignKey('equipment.id'))
    reason = db.Column(db.String(20), nullable=False)
    note = db.Column(db.Text)
    status = db.Column(db.String(10), default='open', index=True)  # open, closed
    closed_by = db.Column(db.Integer, db.ForeignKey('user.id'))
    closed_at = db.Column(db.DateTime)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    
    reporter = db.relationship('User', foreign_keys=[reporter_id])
    user = db.relationship('User', foreign_keys=[user_id])
    equipment = db.relationship('Equipment')
