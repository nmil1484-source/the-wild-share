#!/usr/bin/env python3
"""
Expire old requests, pay owners, and remind people about pickups and returns. Run once a day, for example as a Railway cron job:

    python backend/run_daily_jobs.py

Running it twice is safe. It exits with an error if any booking failed, and tries again next time.
"""
import os
import sys
from datetime import datetime, timedelta

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from src.main import app  # noqa: E402
from src import rental_payments as money  # noqa: E402
from src.models.booking import Booking  # noqa: E402
from src.models.user import db  # noqa: E402
from src.routes.bookings import send_request_if_held  # noqa: E402
from src.site_time import is_daytime, today  # noqa: E402
from src.utils.email_notifications import send_booking_email, send_signed_agreements  # noqa: E402


def process(booking):
    """Do what is due for one locked booking. Returns the email to send, if any."""
    now = datetime.utcnow()
    if booking.status == 'unpaid':
        # The card may have been held just before the browser closed
        intent = money.card_hold(booking)
        if not money.refuse_prepaid_card(booking, intent) and send_request_if_held(booking, intent):
            return 'requested'
        if booking.status == 'unpaid' and booking.created_at < now - timedelta(days=money.UNPAID_DAYS):
            money.release_hold(booking)
            booking.status = 'expired'
        return None
    if booking.status == 'pending':
        intent = money.card_hold(booking)
        if intent.status == 'succeeded':
            # Charged, but the server stopped before saving the acceptance
            money.mark_charged(booking, intent)
            return 'confirmed'
        too_old = booking.held_at < now - timedelta(hours=money.REQUEST_HOURS)
        if intent.status == 'canceled' or too_old or booking.start_date < today():
            money.release_hold(booking)
            booking.status = 'expired'
            return 'expired'
        return None
    if is_daytime() and money.payout_is_due(booking):
        money.pay_owner(booking)
        return 'owner_paid'
    return None


def reminder_due(booking):
    """'pickup', 'return' or 'overdue', if it is time and nobody was told yet"""
    if booking.status not in ('confirmed', 'active'):
        return None
    tomorrow = today() + timedelta(days=1)
    if booking.status == 'confirmed' and today() <= booking.start_date <= tomorrow and not booking.pickup_reminded_at:
        return 'pickup'
    # Not on the pickup day itself, so a one-day rental gets this on the day it ends
    if booking.start_date < today() <= booking.due_back <= tomorrow and not booking.return_reminded_at:
        return 'return'
    # Only once the owner marked it as picked up, or we can't know it is out
    if booking.status == 'active' and today() > booking.due_back and not booking.overdue_reminded_at and not booking.renter_returned_on:
        return 'overdue'
    return None


EVENTS = {'pickup': 'pickup_soon', 'return': 'return_soon', 'overdue': 'overdue'}


def send_reminders():
    """Email the owner and the renter. Returns how many bookings failed"""
    failures = 0
    if not is_daytime():
        return failures
    ids = [row.id for row in db.session.query(Booking.id).filter(
        Booking.status.in_(('confirmed', 'active')), Booking.start_date <= today() + timedelta(days=1),
        (Booking.due_back >= today()) | ((Booking.status == 'active') & Booking.overdue_reminded_at.is_(None)))]
    for booking_id in ids:
        try:
            booking = db.session.get(Booking, booking_id, with_for_update=True, populate_existing=True)
            kind = reminder_due(booking) if booking else None
            if kind:
                sent = [send_booking_email(booking, f'{EVENTS[kind]}_{who}') for who in ('owner', 'renter')]
                if any(sent):  # otherwise email is down, so try again next time
                    setattr(booking, f'{kind}_reminded_at', datetime.utcnow())
                print(f'Booking {booking_id}: {kind} reminder, {sum(map(bool, sent))} of 2 sent')
                failures += not all(sent)
            db.session.commit()
        except Exception as e:
            db.session.rollback()
            failures += 1
            print(f'Booking {booking_id} reminder failed: {e}', file=sys.stderr)
    return failures


def run():
    """Returns how many bookings failed"""
    failures = 0
    ids = [row.id for row in db.session.query(Booking.id).filter(
        Booking.status.in_(('unpaid', 'pending')) | (Booking.paid_at.isnot(None) & Booking.owner_paid_at.is_(None)))]
    for booking_id in ids:
        try:
            booking = db.session.get(Booking, booking_id, with_for_update=True, populate_existing=True)
            email = process(booking) if booking else None
            db.session.commit()
            if email:
                print(f'Booking {booking_id}: {email}')
                send_booking_email(booking, email)
                if email == 'requested':
                    send_booking_email(booking, 'request_receipt')
                if email == 'confirmed':
                    send_signed_agreements(booking)
        except Exception as e:
            db.session.rollback()
            failures += 1
            print(f'Booking {booking_id} failed: {e}', file=sys.stderr)
    return failures + send_reminders()


if __name__ == '__main__':
    with app.app_context():
        sys.exit(1 if run() else 0)
