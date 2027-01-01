from datetime import datetime

from src.models.user import db


class Agreement(db.Model):
    """Proof that someone accepted a document. Rows are never changed or deleted."""
    id = db.Column(db.Integer, primary_key=True)
    kind = db.Column(db.String(20), nullable=False)  # a file name in backend/agreements
    version = db.Column(db.String(40), nullable=False)
    text = db.Column(db.Text, nullable=False)  # Exactly what was shown, with the boxes that were ticked
    signer_name = db.Column(db.String(200), nullable=False)
    user_id = db.Column(db.Integer, db.ForeignKey('user.id'), index=True)  # Empty for a guest of the renter
    booking_id = db.Column(db.Integer, db.ForeignKey('booking.id'), index=True)
    equipment_id = db.Column(db.Integer, db.ForeignKey('equipment.id'))
    network_address = db.Column(db.String(255))  # As passed on by the proxies, the visitor's own first
    created_at = db.Column(db.DateTime, default=datetime.utcnow, nullable=False)
    
    def to_dict(self):
        return {
            'id': self.id,
            'kind': self.kind,
            'title': self.text.split('\n', 1)[0],
            'text': self.text,
            'signer_name': self.signer_name,
            'created_at': self.created_at.isoformat(),
        }
