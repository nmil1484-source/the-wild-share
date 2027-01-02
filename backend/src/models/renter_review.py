from datetime import datetime

from .user import db


class RenterReview(db.Model):
    """An owner's review of the person who rented from them, one for each booking"""
    id = db.Column(db.Integer, primary_key=True)
    booking_id = db.Column(db.Integer, db.ForeignKey('booking.id'), nullable=False, unique=True)
    reviewer_id = db.Column(db.Integer, db.ForeignKey('user.id'), nullable=False)
    renter_id = db.Column(db.Integer, db.ForeignKey('user.id'), nullable=False, index=True)
    rating = db.Column(db.Integer, nullable=False)  # 1 to 5
    text = db.Column(db.Text)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    
    booking = db.relationship('Booking', backref=db.backref('renter_review', uselist=False, cascade='all, delete-orphan'))
    reviewer = db.relationship('User', foreign_keys=[reviewer_id])
    
    def to_dict(self):
        return {
            'id': self.id,
            'rating': self.rating,
            'text': self.text,
            'reviewer_name': self.reviewer.public_name,
            'created_at': self.created_at.isoformat()
        }
    
    @classmethod
    def summary(cls, renter_id):
        rating, count = db.session.query(db.func.avg(cls.rating), db.func.count(cls.id)).filter(cls.renter_id == renter_id).one()
        return {'rating': round(float(rating), 1) if count else 0, 'review_count': count}
