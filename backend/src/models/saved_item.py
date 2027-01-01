from datetime import datetime

from src.models.user import db


class SavedItem(db.Model):
    """A listing someone keeps to come back to"""
    user_id = db.Column(db.Integer, db.ForeignKey('user.id'), primary_key=True)
    equipment_id = db.Column(db.Integer, db.ForeignKey('equipment.id'), primary_key=True, index=True)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    
    user = db.relationship('User', backref=db.backref('saved_items', cascade='all, delete-orphan'))
    equipment = db.relationship('Equipment', backref=db.backref('saves', cascade='all, delete-orphan'))
