from flask_sqlalchemy import SQLAlchemy
from datetime import datetime

db = SQLAlchemy()

class User(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    email = db.Column(db.String(120), unique=True, nullable=False)
    password_hash = db.Column(db.String(255), nullable=False)
    first_name = db.Column(db.String(80), nullable=False)
    last_name = db.Column(db.String(80), nullable=False)
    phone = db.Column(db.String(20))
    share_phone = db.Column(db.Boolean, default=False)  # As an owner: show it to renters whose booking they accepted
    user_type = db.Column(db.String(20), default='renter')  # owner, renter, both
    profile_image_url = db.Column(db.String(255))
    bio = db.Column(db.Text)  # About me section
    address = db.Column(db.String(255))  # Street address
    city = db.Column(db.String(100))
    state = db.Column(db.String(50))
    zip_code = db.Column(db.String(20))
    
    # Trust and verification fields
    trust_level = db.Column(db.String(20), default='new')  # new, bronze, silver, gold
    completed_rentals = db.Column(db.Integer, default=0)
    is_identity_verified = db.Column(db.Boolean, default=False)
    is_credit_checked = db.Column(db.Boolean, default=False)
    verification_date = db.Column(db.DateTime)
    
    # Admin and moderation fields
    is_admin = db.Column(db.Boolean, default=False)
    is_banned = db.Column(db.Boolean, default=False)
    ban_reason = db.Column(db.Text)
    banned_at = db.Column(db.DateTime)
    banned_by = db.Column(db.Integer, db.ForeignKey('user.id'))
    
    # Stripe Connect fields for equipment owners
    stripe_account_id = db.Column(db.String(255))  # Stripe Connect account ID
    stripe_onboarding_complete = db.Column(db.Boolean, default=False)
    
    # Subscription and monetization fields
    subscription_tier = db.Column(db.String(20), default='free')  # free, pro, business
    stripe_customer_id = db.Column(db.String(255))  # Stripe Customer ID for subscriptions
    stripe_subscription_id = db.Column(db.String(255))  # Stripe Subscription ID
    subscription_status = db.Column(db.String(20), default='inactive')  # active, canceled, past_due, trialing
    subscription_start_date = db.Column(db.DateTime)
    subscription_end_date = db.Column(db.DateTime)
    trial_ends_at = db.Column(db.DateTime)  # For free trials
    
    deleted_at = db.Column(db.DateTime)  # Closed account, see closing.py
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    updated_at = db.Column(db.DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    
    # Relationships
    equipment = db.relationship('Equipment', backref='owner', lazy=True, foreign_keys='Equipment.owner_id', cascade='all, delete-orphan')
    bookings = db.relationship('Booking', backref='renter', lazy=True, foreign_keys='Booking.renter_id')

    def __repr__(self):
        return f'<User {self.email}>'

    @property
    def public_name(self):
        """The name strangers see"""
        if self.deleted_at:
            return 'Deleted user'
        return f"{self.first_name or 'User'} {self.last_name[:1] + '.' if self.last_name else ''}".strip()

    def to_dict(self):
        return {
            'id': self.id,
            'email': self.email,
            'first_name': self.first_name,
            'last_name': self.last_name,
            'phone': self.phone,
            'share_phone': bool(self.share_phone),
            'user_type': self.user_type,
            'profile_image_url': self.profile_image_url,
            'bio': self.bio,
            'address': self.address,
            'city': self.city,
            'state': self.state,
            'zip_code': self.zip_code,
            'trust_level': self.trust_level,
            'completed_rentals': self.completed_rentals,
            'is_identity_verified': self.is_identity_verified,
            'is_credit_checked': self.is_credit_checked,
            'stripe_account_id': self.stripe_account_id,
            'stripe_onboarding_complete': self.stripe_onboarding_complete,
            'is_admin': self.is_admin,
            'subscription_tier': self.subscription_tier,
            'subscription_status': self.subscription_status,
            'subscription_start_date': self.subscription_start_date.isoformat() if self.subscription_start_date else None,
            'subscription_end_date': self.subscription_end_date.isoformat() if self.subscription_end_date else None,
            'trial_ends_at': self.trial_ends_at.isoformat() if self.trial_ends_at else None,
            'created_at': self.created_at.isoformat() if self.created_at else None
        }

