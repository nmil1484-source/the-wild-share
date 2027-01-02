from src.models.user import db
from datetime import datetime, timedelta
from sqlalchemy.ext.hybrid import hybrid_property
from src.site_time import today

class Booking(db.Model):
    LATE_DAYS_MAX = 3  # then the gear counts as not returned, and the damage limit applies
    ANSWER_DAYS = 2  # to give their side of a damage or late report
    
    id = db.Column(db.Integer, primary_key=True)
    equipment_id = db.Column(db.Integer, db.ForeignKey('equipment.id'), nullable=False)
    renter_id = db.Column(db.Integer, db.ForeignKey('user.id'), nullable=False)
    start_date = db.Column(db.Date, nullable=False)
    end_date = db.Column(db.Date, nullable=False)
    total_days = db.Column(db.Integer, nullable=False)
    daily_rate = db.Column(db.Float, nullable=False)
    total_cost = db.Column(db.Float, nullable=False)
    deposit_amount = db.Column(db.Float, nullable=False)  # Most the renter can be charged for damage
    deposit_percentage = db.Column(db.Integer, default=50)  # Unused; kept for existing databases
    remaining_amount = db.Column(db.Float, default=0)  # Unused; kept for existing databases
    status = db.Column(db.String(20), default='pending')  # see routes/bookings.py
    
    # Money (see rental_payments.py)
    fee_percent = db.Column(db.Float)  # The site's share when this was booked
    fee_minimum = db.Column(db.Float)  # The least it was then. Empty on bookings from before there was one
    payment_intent_id = db.Column(db.String(255))
    held_at = db.Column(db.DateTime)  # Card held, request sent to the owner
    paid_at = db.Column(db.DateTime)  # Card charged
    refund_amount = db.Column(db.Float, default=0.0)
    owner_paid_at = db.Column(db.DateTime)
    owner_returned_on = db.Column(db.Date)  # The day each side confirmed the return
    renter_returned_on = db.Column(db.Date)
    problem_note = db.Column(db.Text)
    problem_status = db.Column(db.String(20))  # open (holds the payout), resolved
    damage_amount = db.Column(db.Float)
    damage_note = db.Column(db.Text)
    damage_status = db.Column(db.String(20))  # requested, charged, rejected
    damage_intent_id = db.Column(db.String(255))
    damage_reported_at = db.Column(db.DateTime)
    damage_answer = db.Column(db.Text)  # The renter's side
    late_reported_at = db.Column(db.DateTime)
    late_answer = db.Column(db.Text)
    extended_to = db.Column(db.Date)  # A later return date that the owner agreed to
    late_daily_fee = db.Column(db.Float)  # Shown to the renter when they booked. Empty on bookings from before late fees
    late_days = db.Column(db.Integer)
    late_amount = db.Column(db.Float)
    late_note = db.Column(db.Text)
    late_status = db.Column(db.String(20))  # requested, charged, rejected
    late_intent_id = db.Column(db.String(255))
    overdue_reminded_at = db.Column(db.DateTime)
    pickup_reminded_at = db.Column(db.DateTime)
    return_reminded_at = db.Column(db.DateTime)
    
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    updated_at = db.Column(db.DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    
    # Relationships
    payments = db.relationship('Payment', backref='booking', lazy=True, cascade='all, delete-orphan')

    def __repr__(self):
        return f'<Booking {self.id}>'

    def _person(self, user, show_contact, show_email):
        person = {
            'id': user.id,
            'name': f"{user.first_name} {user.last_name}" if show_contact else user.public_name,
            'is_identity_verified': user.is_identity_verified,
            'member_since': user.created_at.date().isoformat() if user.created_at else None
        }
        if show_contact:
            # Owners choose whether renters see their number. They always see the renter's.
            hidden = user.id != self.renter_id and not user.share_phone
            person.update(phone=None if hidden else user.phone)
        if show_email:
            person.update(email=user.email)
        return person

    @property
    def contact_is_shared(self):
        """Renter and owner get the address and phone numbers once a request is accepted and paid"""
        return bool(self.paid_at) and self.status in ('confirmed', 'active', 'completed')

    def to_dict(self, show_contact=None):
        from src.models.renter_review import RenterReview
        from src.rental_payments import owner_payout, payout_date, refund_due, service_fee
        show_email = bool(show_contact)  # only for admins, so people keep messaging on the site
        if show_contact is None:
            show_contact = self.contact_is_shared
        return {
            'id': self.id,
            'equipment_id': self.equipment_id,
            'renter_id': self.renter_id,
            'start_date': self.start_date.isoformat() if self.start_date else None,
            'end_date': self.end_date.isoformat() if self.end_date else None,
            'total_days': self.total_days,
            'daily_rate': self.daily_rate,
            'total_cost': self.total_cost,
            'deposit_amount': self.deposit_amount,
            'fee_percent': self.fee_percent,
            'service_fee': service_fee(self),
            'owner_payout': owner_payout(self),
            'payout_date': payout_date(self).isoformat(),
            'paid': bool(self.paid_at),
            'owner_paid': bool(self.owner_paid_at),
            'refund_amount': self.refund_amount or 0,
            'refund_if_cancelled': refund_due(self) if self.status == 'confirmed' else None,
            'owner_returned_on': self.owner_returned_on.isoformat() if self.owner_returned_on else None,
            'renter_returned_on': self.renter_returned_on.isoformat() if self.renter_returned_on else None,
            'can_confirm_return': self.can_confirm_return,
            'problem_status': self.problem_status,
            'problem_note': self.problem_note,
            'damage_status': self.damage_status,
            'damage_amount': self.damage_amount,
            'damage_note': self.damage_note,
            'owner_photo_stage': self.owner_photo_stage,
            'pickup_photos_from': (self.start_date - timedelta(days=1)).isoformat(),
            'renter_photo_stage': self.renter_photo_stage,
            'is_missing': self.is_missing,
            'damage_answer': self.damage_answer,
            'late_answer': self.late_answer,
            'damage_can_be_charged': self.can_be_charged('damage'),
            'late_can_be_charged': self.can_be_charged('late'),
            'condition_photos': [photo.to_dict() for photo in self.condition_photos],
            'extended_to': self.extended_to.isoformat() if self.extended_to else None,
            'due_back': self.due_back.isoformat(),
            'late_daily_fee': self.late_daily_fee,
            'late_days': self.late_days,
            'late_amount': self.late_amount,
            'late_note': self.late_note,
            'late_status': self.late_status,
            'can_report_late': self.can_report_late,
            'status': self.status,
            'created_at': self.created_at.isoformat() if self.created_at else None,
            'equipment': self.equipment.to_dict() if self.equipment else None,
            'pickup_address': self.equipment.pickup_address if self.equipment and show_contact else None,
            'renter': {**self._person(self.renter, show_contact, show_email), **RenterReview.summary(self.renter_id)} if self.renter else None,
            'owner': self._person(self.equipment.owner, show_contact, show_email) if self.equipment else None,
            'can_review': self.can_review,
            'has_review': bool(self.review),
            'can_review_renter': self.is_paid_and_over and not self.renter_review,
            'renter_review': self.renter_review.to_dict() if self.renter_review else None
        }

    @hybrid_property
    def due_back(self):
        return self.extended_to or self.end_date

    @due_back.inplace.expression
    @classmethod
    def _due_back_in_sql(cls):
        return db.func.coalesce(cls.extended_to, cls.end_date)

    @property
    def is_missing(self):
        return self.status == 'active' and today() >= self.due_back + timedelta(days=self.LATE_DAYS_MAX)

    @property
    def owner_photo_stage(self):
        """Which photos the owner can add now: pickup, return or None"""
        if self.status == 'confirmed':
            return 'pickup' if today() >= self.start_date - timedelta(days=1) else None
        return 'return' if self.status in ('active', 'completed') and today() <= self.due_back + timedelta(days=14) else None

    @property
    def renter_photo_stage(self):
        """Which photos to ask the renter for now: pickup, return or None"""
        if self.status == 'confirmed':
            return 'pickup' if today() >= self.start_date - timedelta(days=1) else None
        if self.status == 'active':
            return 'return' if today() >= self.due_back else 'pickup'
        return 'return' if self.status == 'completed' and today() <= self.due_back + timedelta(days=14) else None

    def has_owner_photos(self, stage):
        return any(photo.stage == stage and photo.user_id != self.renter_id for photo in self.condition_photos)

    def can_be_charged(self, kind):
        """An open damage or late report, once the renter answered it or had two days to"""
        if getattr(self, f'{kind}_status') != 'requested':
            return False
        reported = getattr(self, f'{kind}_reported_at')
        return bool(getattr(self, f'{kind}_answer')) or not reported or datetime.utcnow() >= reported + timedelta(days=self.ANSWER_DAYS)

    @property
    def is_paid_and_over(self):
        over = self.status == 'completed' or (self.status in ('confirmed', 'active') and self.due_back <= today())
        return bool(self.paid_at) and over

    @property
    def can_confirm_return(self):
        """The renter can say they gave the gear back, until the owner is paid"""
        return self.status in ('active', 'completed') and not self.renter_returned_on and not self.owner_paid_at

    @property
    def can_report_late(self):
        """The owner can ask for a late fee: the gear went out and was due back before today"""
        return bool(self.status in ('active', 'completed') and self.late_daily_fee and not self.late_status
                    and self.due_back < today() <= self.due_back + timedelta(days=14))

    @property
    def can_review(self):
        """Only a rental paid on the site can be reviewed, once it is over"""
        return self.is_paid_and_over and not self.review
