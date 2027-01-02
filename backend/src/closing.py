"""
Closing accounts and listings.

Rows stay, because payments, reviews and messages of other people point at them. What is
removed is everything private, and everything that would keep them visible.
"""
import secrets
from datetime import datetime

from werkzeug.security import generate_password_hash

from src import photos
from src.models.equipment import BlockedDay
from src.models.identity_verification import IdentityVerification
from src.models.saved_item import SavedItem
from src.rental_payments import has_unfinished_money


def listing_is_busy(equipment):
    return any(has_unfinished_money(booking) for booking in equipment.bookings)


def account_is_busy(user):
    return any(has_unfinished_money(booking) for booking in user.bookings) or any(map(listing_is_busy, user.equipment))


def close_listing(equipment):
    """The name stays, for the booking history. The caller commits."""
    equipment.deleted_at = equipment.deleted_at or datetime.utcnow()
    equipment.is_available = False
    equipment.description = ''
    equipment.pickup_address = equipment.location = equipment.capacity_spec = equipment.whats_included = None
    photos.forget(equipment.owner_id, equipment.photos)
    equipment.image_url = equipment.image_urls = None
    BlockedDay.query.filter_by(equipment_id=equipment.id).delete()
    SavedItem.query.filter_by(equipment_id=equipment.id).delete()


def close_account(user):
    """Stripe ids stay, so past payments can still be refunded or checked. The caller commits."""
    for equipment in user.equipment:
        close_listing(equipment)
    SavedItem.query.filter_by(user_id=user.id).delete()
    IdentityVerification.query.filter_by(user_id=user.id).delete()
    user.deleted_at = datetime.utcnow()
    user.email = f'deleted-{user.id}@deleted.invalid'
    user.password_hash = generate_password_hash(secrets.token_hex(32))
    user.first_name, user.last_name = 'Deleted', 'User'
    photos.forget(user.id, [user.profile_image_url])
    user.phone = user.bio = user.profile_image_url = None
    user.address = user.city = user.state = user.zip_code = None
    user.is_identity_verified = False
