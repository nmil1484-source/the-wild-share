from src.models.user import db
from datetime import datetime
import json

class Equipment(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    owner_id = db.Column(db.Integer, db.ForeignKey('user.id'), nullable=False)
    name = db.Column(db.String(120), nullable=False)
    description = db.Column(db.Text, nullable=False)
    category = db.Column(db.String(50), nullable=False)  # bikes, water, camping, power, gear
    daily_price = db.Column(db.Float, nullable=False)
    weekly_price = db.Column(db.Float, nullable=True)
    monthly_price = db.Column(db.Float, nullable=True)
    capacity_spec = db.Column(db.String(500))  # Increased from 50 to allow detailed specs
    image_url = db.Column(db.String(255))  # Legacy single image
    image_urls = db.Column(db.Text)  # JSON array of multiple image URLs
    location = db.Column(db.String(255))  # City, State or full address
    security_deposit = db.Column(db.Float, default=0.0)  # Owner-specified refundable deposit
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
    
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    updated_at = db.Column(db.DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    
    # Relationships
    bookings = db.relationship('Booking', backref='equipment', lazy=True, cascade='all, delete-orphan')

    def __repr__(self):
        return f'<Equipment {self.name}>'

    def to_dict(self, include_full_owner=False):
        now = datetime.utcnow()
        
        # Public owner info (safe to show on listings)
        owner_info = None
        if self.owner:
            if include_full_owner:
                owner_info = self.owner.to_dict()
            else:
                # Only show safe public info
                first_name = self.owner.first_name or 'User'
                last_initial = self.owner.last_name[0] + '.' if self.owner.last_name else ''
                owner_info = {
                    'id': self.owner.id,
                    'name': f"{first_name} {last_initial}",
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
            'image_url': self.image_url,
            'image_urls': json.loads(self.image_urls) if self.image_urls else ([self.image_url] if self.image_url else []),
            'location': self.location,
            'security_deposit': self.security_deposit,
            'is_available': self.is_available,
            'is_boosted': bool(self.is_boosted and self.boost_expires_at and self.boost_expires_at > now),
            'boost_expires_at': self.boost_expires_at.isoformat() if self.boost_expires_at else None,
            'is_homepage_featured': bool(self.is_homepage_featured and self.homepage_featured_expires_at
                                         and self.homepage_featured_expires_at > now),
            'homepage_featured_expires_at': self.homepage_featured_expires_at.isoformat() if self.homepage_featured_expires_at else None,
            'created_at': self.created_at.isoformat() if self.created_at else None,
            'owner': owner_info
        }

