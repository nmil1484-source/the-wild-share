from datetime import datetime

from src import photos

from .user import db


class ConditionPhoto(db.Model):
    """
    What the gear looked like at pickup or return. Nobody can change or delete one, and the time is the
    server's, so both people can rely on them when they disagree about damage.
    """
    PER_PERSON = 10  # for each stage
    
    id = db.Column(db.Integer, primary_key=True)
    booking_id = db.Column(db.Integer, db.ForeignKey('booking.id'), nullable=False, index=True)
    user_id = db.Column(db.Integer, db.ForeignKey('user.id'), nullable=False)
    stage = db.Column(db.String(10), nullable=False)  # pickup or return
    url = db.Column(db.String(500), nullable=False)
    created_at = db.Column(db.DateTime, default=datetime.utcnow, nullable=False)
    
    booking = db.relationship('Booking', backref=db.backref(
        'condition_photos', order_by='ConditionPhoto.id', cascade='all, delete-orphan'))
    
    @classmethod
    def add(cls, booking, user_id, stage, files):
        for data in files:
            photos.check(data)
        # This name is not one that photos.forget() deletes
        db.session.add_all(cls(booking_id=booking.id, user_id=user_id, stage=stage, url=photos.save(data, f'condition{booking.id}-{user_id}'))
                           for data in files)
    
    def to_dict(self):
        return {
            'id': self.id,
            'stage': self.stage,
            'by': 'renter' if self.user_id == self.booking.renter_id else 'owner',
            'url': self.url,
            'created_at': self.created_at.isoformat() + 'Z'
        }
