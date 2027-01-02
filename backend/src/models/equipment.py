from src.models.user import db, User
from datetime import datetime
import json

from sqlalchemy.orm import validates

from src.places import locate

class BlockedDay(db.Model):
    """A day the owner does not rent the item out"""
    equipment_id = db.Column(db.Integer, db.ForeignKey('equipment.id'), primary_key=True)
    day = db.Column(db.Date, primary_key=True)


class Equipment(db.Model):
    CONDITIONS = ('like_new', 'good', 'well_used')
    
    id = db.Column(db.Integer, primary_key=True)
    owner_id = db.Column(db.Integer, db.ForeignKey('user.id'), nullable=False)
    name = db.Column(db.String(120), nullable=False)
    description = db.Column(db.Text, nullable=False)
    category = db.Column(db.String(50), nullable=False)  # bikes, water, camping, power, gear
    daily_price = db.Column(db.Float, nullable=False)
    weekly_price = db.Column(db.Float, nullable=True)
    monthly_price = db.Column(db.Float, nullable=True)
    capacity_spec = db.Column(db.String(500))  # Increased from 50 to allow detailed specs
    condition = db.Column(db.String(20))  # see CONDITIONS. Empty on listings from before it was asked
    whats_included = db.Column(db.Text)  # One thing on each line
    image_url = db.Column(db.String(255))  # Legacy single image
    image_urls = db.Column(db.Text)  # JSON array of multiple image URLs
    location = db.Column(db.String(255))  # City and state, shown to everyone
    latitude = db.Column(db.Float)  # Of the town in `location`, never of the address. Set by place_on_map.
    longitude = db.Column(db.Float)
    pickup_address = db.Column(db.String(255))  # Exact address, shared only after a booking is accepted and paid
    security_deposit = db.Column(db.Float, default=0.0)  # Damage limit: the most a renter's card can be charged
    is_available = db.Column(db.Boolean, default=True)
    average_rating = db.Column(db.Float, default=0.0)  # Average rating from reviews
    
    # Moderation fields
    approval_status = db.Column(db.String(20), default='pending')  # pending, approved, rejected
    approved_by = db.Column(db.Integer, db.ForeignKey('user.id'))
    approved_at = db.Column(db.DateTime)
    rejection_reason = db.Column(db.Text)
    
    # Boost/Featured fields
    is_boosted = db.Column(db.Boolean, default=False)
    boost_expires_at = db.Column(db.DateTime)
    is_homepage_featured = db.Column(db.Boolean, default=False)
    homepage_featured_expires_at = db.Column(db.DateTime)
    total_boosts_purchased = db.Column(db.Integer, default=0)
    
    deleted_at = db.Column(db.DateTime)  # Removed by the owner or an admin, see closing.py
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    updated_at = db.Column(db.DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    
    # Relationships
    bookings = db.relationship('Booking', backref='equipment', lazy=True, cascade='all, delete-orphan')
    blocked_days = db.relationship('BlockedDay', lazy=True, cascade='all, delete-orphan')

    @validates('location')
    def place_on_map(self, _name, location):
        self.latitude, self.longitude = locate(location) or (None, None)
        return location

    @property
    def is_public(self):
        """Deleted or rejected listings, and those of banned owners, are hidden from everyone else"""
        return not self.deleted_at and self.approval_status != 'rejected' and not self.owner.is_banned

    @classmethod
    def listed(cls):
        """The listings people can browse. Keep in step with is_public."""
        return cls.query.filter(
            cls.deleted_at.is_(None),
            cls.is_available.is_(True),
            cls.approval_status.is_distinct_from('rejected'),
            cls.owner.has(User.is_banned.isnot(True))
        )

    def __repr__(self):
        return f'<Equipment {self.name}>'

    @property
    def photos(self):
        if self.image_urls:
            return json.loads(self.image_urls)
        return [self.image_url] if self.image_url else []

    def to_dict(self, include_full_owner=False):
        now = datetime.utcnow()
        
        # Public owner info (safe to show on listings)
        owner_info = None
        if self.owner:
            if include_full_owner:
                owner_info = self.owner.to_dict()
            else:
                # Only show safe public info
                owner_info = {
                    'id': self.owner.id,
                    'name': self.owner.public_name,
                    'profile_image_url': self.owner.profile_image_url,
                    'trust_level': self.owner.trust_level,
                    'is_identity_verified': self.owner.is_identity_verified,
                    'member_since': self.owner.created_at.isoformat() if self.owner.created_at else None
                }
        
        return {
            'id': self.id,
            'owner_id': self.owner_id,
            'name': self.name,
            'description': self.description,
            'category': self.category,
            'daily_price': self.daily_price,
            'weekly_price': self.weekly_price,
            'monthly_price': self.monthly_price,
            'capacity_spec': self.capacity_spec,
            'condition': self.condition,
            'whats_included': self.whats_included,
            'image_url': self.image_url,
            'image_urls': self.photos,
            'location': self.location,
            'latitude': self.latitude,
            'longitude': self.longitude,
            'security_deposit': self.security_deposit,
            'is_available': self.is_available,
            'is_deleted': bool(self.deleted_at),
            'average_rating': self.average_rating or 0,
            'is_boosted': bool(self.is_boosted and self.boost_expires_at and self.boost_expires_at > now),
            'boost_expires_at': self.boost_expires_at.isoformat() if self.boost_expires_at else None,
            'is_homepage_featured': bool(self.is_homepage_featured and self.homepage_featured_expires_at
                                         and self.homepage_featured_expires_at > now),
            'homepage_featured_expires_at': self.homepage_featured_expires_at.isoformat() if self.homepage_featured_expires_at else None,
            'created_at': self.created_at.isoformat() if self.created_at else None,
            'owner': owner_info
        }

