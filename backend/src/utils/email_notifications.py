import os
from html import escape

import boto3
from botocore.exceptions import ClientError

from src.models.agreement import Agreement

# Initialize AWS SES client
ses_client = boto3.client(
    'ses',
    region_name=os.environ.get('AWS_REGION', 'us-east-1'),
    aws_access_key_id=os.environ.get('AWS_ACCESS_KEY_ID'),
    aws_secret_access_key=os.environ.get('AWS_SECRET_ACCESS_KEY')
)

SENDER_EMAIL = os.environ.get('SENDER_EMAIL', 'support@thewildshare.com')
PLATFORM_NAME = "The Wild Share"
PLATFORM_URL = os.environ.get('PLATFORM_URL', 'https://thewildshare.com')


def send_email(to_email, subject, html_body, text_body=None):
    """Send an email using AWS SES"""
    if to_email.endswith('.invalid'):
        return False  # A closed account
    try:
        response = ses_client.send_email(
            Source=f"{PLATFORM_NAME} <{SENDER_EMAIL}>",
            Destination={'ToAddresses': [to_email]},
            Message={
                'Subject': {'Data': subject, 'Charset': 'UTF-8'},
                'Body': {
                    'Html': {'Data': html_body, 'Charset': 'UTF-8'},
                    'Text': {'Data': text_body or html_body, 'Charset': 'UTF-8'}
                }
            }
        )
        print(f"Email sent to {to_email}: {response['MessageId']}")
        return True
    except ClientError as e:
        print(f"Error sending email to {to_email}: {e.response['Error']['Message']}")
        return False
    except Exception as e:
        print(f"Unexpected error sending email: {str(e)}")
        return False


SUPPORT_EMAIL = os.environ.get('SUPPORT_EMAIL', 'support@thewildshare.com')

# event -> (who gets it, subject, message)
BOOKING_EMAILS = {
    'requested': (
        'owner', 'New Booking Request',
        "Someone wants to rent your equipment, and their card is on hold for the full price. Accept or decline "
        "under My Equipment within 24 hours, or it expires."),
    'confirmed': (
        'renter', 'Booking Accepted',
        'The owner accepted your request and your card was charged. Message them on the site to arrange pickup.'),
    'declined': (
        'renter', 'Booking Request Declined',
        'The owner cannot rent this item to you for these dates. The hold on your card was released, and you were not charged.'),
    'expired': (
        'renter', 'Booking Request Expired',
        'The owner did not answer in time. The hold on your card was released, and you were not charged.'),
    'cancelled_by_renter': ('owner', 'Booking Cancelled', 'The renter cancelled this booking.'),
    'cancelled_receipt': (
        'renter', 'You Cancelled Your Booking',
        'Your booking is cancelled. If a refund is shown below, it goes back to your card, usually within 5 to 10 business days.'),
    'request_receipt': (
        'renter', 'Booking Request Sent',
        'The owner has 24 hours to answer. Your card is on hold for the rental price, and you are charged only if the owner accepts. '
        'We will email you either way.'),
    'request_cancelled': (
        'renter', 'Booking Request Cancelled',
        'Your request is cancelled. The hold on your card was released, and you were not charged.'),
    'cancelled_by_owner': (
        'renter', 'Booking Cancelled',
        'The owner cancelled this booking. Any payment is refunded in full to your card, usually within 5 to 10 business days.'),
    'pickup_soon_owner': (
        'owner', 'Your Gear Is Being Picked Up Soon',
        'This rental is about to start. Agree on a time with the renter, and check the gear. When they arrive, press "Mark as Picked Up" '
        'under My Equipment and add photos before you hand it over. Without them you cannot claim damage later.'),
    'pickup_soon_renter': (
        'renter', 'Your Pickup Is Coming Up',
        'This rental is about to start. Agree on a time with the owner, and look the gear over together before you take it. '
        'Add your own photos under My Bookings. They show what it looked like when you got it.'),
    'return_soon_owner': (
        'owner', 'Your Gear Is Due Back Soon',
        'Agree on a return time with the renter. When it is back, check it, press "Mark as Returned" under My Equipment '
        'and add photos. If something is damaged, you have 14 days to report it.'),
    'return_soon_renter': (
        'renter', 'Your Return Is Coming Up',
        'This rental is about to end. Agree on a time with the owner, and bring the gear back clean and complete. '
        'Add photos under My Bookings when you hand it over.'),
    'returned_owner': (
        'owner', 'The Renter Says Your Gear Is Back',
        'If you have it, check it and press "Mark as Returned" under My Equipment. If you do not, message the renter.'),
    'returned_renter': (
        'renter', 'Your Return Was Recorded',
        'The owner marked the gear as returned. Press "I Returned It" under My Bookings to confirm. If something was wrong with the '
        'rental, report it there too. We pay the owner the day after the rental ends.'),
    'extended': ('renter', 'You Have More Time', 'The owner agreed to a later return date. There is no charge for the extra time.'),
    'overdue_owner': (
        'owner', 'Your Gear Was Due Back',
        'If you have it, press "Mark as Returned" under My Equipment. If not, message the renter. You can ask for the late fee there too.'),
    'overdue_renter': (
        'renter', 'Your Return Is Late',
        'Please bring the gear back today, and tell the owner when to expect you. The late fee below applies to each day after the return '
        'date, for up to 3 days. After that the gear counts as not returned, and your card can also be charged up to the damage limit. '
        'If you already returned it, ask the owner to mark it as returned.'),
    'late_reported': (
        'renter', 'The Owner Reported a Late Return',
        'You have not been charged. Open My Bookings within 2 days to give us your side and add photos of your own. We look at both before deciding.'),
    'late_answered_admin': ('admin', 'Renter Answered a Late Report', 'The renter gave their side. Open the admin bookings page to decide.'),
    'damage_answered_admin': ('admin', 'Renter Answered a Damage Report', 'The renter gave their side. Open the admin bookings page to decide.'),
    'late_reported_admin': ('admin', 'Late Return Reported', 'An owner asked for a late fee. Open the admin bookings page to decide.'),
    'late_charged': ('renter', 'Late Fee', 'We reviewed the report and charged your saved card for the amount below.'),
    'late_charged_owner': ('owner', 'Late Fee Approved', 'We charged the renter and sent you your share.'),
    'late_rejected': ('renter', 'Late Return Report Closed', 'We reviewed the report. You were not charged.'),
    'late_rejected_owner': ('owner', 'Late Return Report Closed', 'We reviewed your report and did not approve the late fee.'),
    'owner_paid': ('owner', 'Your Payout Is on Its Way', 'We sent your payout to your Stripe account.'),
    'problem_reported': (
        'owner', 'The Renter Reported a Problem',
        'We are holding your payout while we look into it. Reply to our support address with your side of the story.'),
    'problem_reported_admin': ('admin', 'Problem Reported', 'A renter reported a problem. Open the admin bookings page to decide.'),
    'problem_resolved': ('renter', 'Your Report Was Reviewed', 'We finished looking into the problem you reported.'),
    'problem_resolved_owner': ('owner', 'The Renter Report Was Reviewed', 'We finished looking into the problem the renter reported.'),
    'damage_reported': (
        'renter', 'The Owner Reported Damage',
        'You have not been charged. Open My Bookings within 2 days to give us your side and add photos of your own. We look at both before deciding.'),
    'damage_reported_admin': ('admin', 'Damage Reported', 'An owner reported damage. Open the admin bookings page to decide.'),
    'damage_charged': ('renter', 'Damage Charge', 'We reviewed the damage report and charged your saved card for the amount below.'),
    'damage_charged_owner': ('owner', 'Damage Report Approved', 'We approved your damage report and sent you the amount below.'),
    'damage_rejected': ('renter', 'Damage Report Closed', 'We reviewed the damage report. You were not charged.'),
    'damage_rejected_owner': ('owner', 'Damage Report Closed', 'We reviewed your damage report and did not approve the charge.'),
}


def day_text(day):
    return f'{day:%b} {day.day}, {day.year}'


def booking_email_details(booking, event, recipient):
    from src.rental_payments import late_payout
    dollars = '${:,.2f}'.format
    info = booking.to_dict()
    details = [('Equipment', booking.equipment.name), ('Dates', f'{day_text(booking.start_date)} to {day_text(booking.end_date)}')]
    if booking.extended_to:
        details.append(('New return date', day_text(booking.extended_to)))
    if event.startswith('damage'):
        details += [('Damage', booking.damage_note), ('Amount', dollars(booking.damage_amount))]
    elif event.startswith('late'):
        details += [('Report', booking.late_note), ('Days late', str(booking.late_days)), ('Late fee', dollars(booking.late_amount))]
        if recipient == 'owner' and event == 'late_charged_owner':
            details.append((f'You receive (after the {booking.fee_percent:g}% service fee)', dollars(late_payout(booking))))
    elif event.startswith('overdue'):
        if booking.late_daily_fee:
            details.append(('Late fee per day', dollars(booking.late_daily_fee)))
    else:
        details.append(('Rental price', dollars(booking.total_cost)))
        if booking.refund_amount:
            details.append(('Refund to renter', dollars(booking.refund_amount)))
        if recipient == 'owner':
            details.append((f"You receive (after our {dollars(info['service_fee'])} service fee)", dollars(info['owner_payout'])))
    if event.startswith('problem'):
        details.append(('Problem', booking.problem_note))
    if event == 'confirmed' or '_soon_' in event or event.startswith('overdue'):
        role, other = ('Owner', info['owner']) if recipient == 'renter' else ('Renter', info['renter'])
        details += [(role, other['name']), ('Phone', other.get('phone'))]
        if recipient == 'renter':
            details.append(('Pickup address', info['pickup_address']))
    return [(label, value) for label, value in details if value]


def send_booking_email(booking, event):
    """Tell someone what happened to a booking. A failed email never fails the request."""
    try:
        recipient, subject, message = BOOKING_EMAILS[event]
        person = {'owner': booking.equipment.owner, 'renter': booking.renter}.get(recipient)
        details = booking_email_details(booking, event, recipient)
        rows = ''.join(f'<p><strong>{escape(label)}:</strong> {escape(value)}</p>' for label, value in details)
        html_body = f"""
        <html>
            <body style="font-family: Arial, sans-serif; line-height: 1.6; color: #333;">
                <div style="max-width: 600px; margin: 0 auto; padding: 20px;">
                    <h2 style="color: #1f5a40;">{subject}</h2>
                    <p>Hi {escape(person.first_name) if person else 'there'},</p>
                    <p>{message}</p>
                    <div style="background-color: #f5f1e8; padding: 20px; border-radius: 8px; margin: 20px 0;">{rows}</div>
                    <p><a href="{PLATFORM_URL}" style="color: #1f5a40;">Open {PLATFORM_NAME}</a></p>
                    <p style="color: #5f665c; font-size: 14px;">Support: {SUPPORT_EMAIL}</p>
                </div>
            </body>
        </html>
        """
        text_body = '\n'.join([message, ''] + [f'{label}: {value}' for label, value in details]
                              + ['', PLATFORM_URL, f'Support: {SUPPORT_EMAIL}'])
        return send_email(person.email if person else SUPPORT_EMAIL, f'{subject}: {booking.equipment.name}', html_body, text_body)
    except Exception as e:
        print(f'Error sending booking email: {e}')
        return False


def send_new_message_notification_email(message, sender, receiver, equipment):
    """Send notification email when user receives a new message"""
    subject = f"New Message from {sender.first_name} about {equipment.name}"
    
    html_body = f"""
    <html>
        <body style="font-family: Arial, sans-serif; line-height: 1.6; color: #333;">
            <div style="max-width: 600px; margin: 0 auto; padding: 20px;">
                <h2 style="color: #1f5a40;">New Message</h2>
                <p>Hi {receiver.first_name},</p>
                <p>You have a new message from {escape(sender.public_name)}:</p>
                
                <div style="background-color: #f5f1e8; padding: 20px; border-radius: 8px; margin: 20px 0;">
                    <p><strong>About:</strong> {escape(equipment.name)}</p>
                    <p style="margin-top: 15px; padding: 15px; background-color: white; border-left: 4px solid #1f5a40;">
                        {escape(message.message)}
                    </p>
                </div>
                
                <div style="margin-top: 30px; padding-top: 20px; border-top: 1px solid #e3dccc;">
                    <p style="text-align: center;">
                        <a href="{PLATFORM_URL}" 
                           style="background-color: #1f5a40; color: white; padding: 12px 24px; text-decoration: none; border-radius: 6px; display: inline-block;">
                            Reply to Message
                        </a>
                    </p>
                </div>
                
                <p style="margin-top: 30px; color: #5f665c; font-size: 14px;">
                    To manage your notification preferences, visit your <a href="{PLATFORM_URL}">account settings</a>.
                </p>
            </div>
        </body>
    </html>
    """
    
    return send_email(receiver.email, subject, html_body)


def send_password_reset_email(to_email, reset_link):
    """Send a password reset link"""
    html_body = f"""
    <html>
        <body style="font-family: Arial, sans-serif; line-height: 1.6; color: #333;">
            <div style="max-width: 600px; margin: 0 auto; padding: 20px;">
                <h2 style="color: #1f5a40;">Reset Your Password</h2>
                <p>You asked to reset your password for {PLATFORM_NAME}.</p>
                <p style="text-align: center; margin: 30px 0;">
                    <a href="{reset_link}"
                       style="background-color: #1f5a40; color: white; padding: 12px 24px; text-decoration: none; border-radius: 6px; display: inline-block;">
                        Reset Password
                    </a>
                </p>
                <p style="color: #5f665c; word-break: break-all;">{reset_link}</p>
                <p style="color: #5f665c; font-size: 14px;">
                    This link expires in 15 minutes. If you didn't ask for it, ignore this email and your password stays the same.
                </p>
            </div>
        </body>
    </html>
    """
    text_body = f"Reset your {PLATFORM_NAME} password: {reset_link}\n\nThis link expires in 15 minutes."
    return send_email(to_email, f"Reset Your Password - {PLATFORM_NAME}", html_body, text_body)


def send_notice(to_email, subject, message):
    """A short plain notice. A failed email never fails the request."""
    html_body = f"""
    <html>
        <body style="font-family: Arial, sans-serif; line-height: 1.6; color: #333;">
            <div style="max-width: 600px; margin: 0 auto; padding: 20px;">
                <h2 style="color: #1f5a40;">{escape(subject)}</h2>
                <p>{escape(message)}</p>
                <p><a href="{PLATFORM_URL}" style="color: #1f5a40;">Open {PLATFORM_NAME}</a></p>
                <p style="color: #5f665c; font-size: 14px;">Support: {SUPPORT_EMAIL}</p>
            </div>
        </body>
    </html>
    """
    return send_email(to_email, subject, html_body, f'{message}\n\n{PLATFORM_URL}\nSupport: {SUPPORT_EMAIL}')


def send_signed_agreements(booking):
    """Send the renter and the owner a copy of what was accepted. A failed email never fails the request."""
    try:
        signed = Agreement.query.filter_by(booking_id=booking.id).order_by(Agreement.id).all()
        if not signed:
            return
        text = '\n\n----------\n\n'.join(
            f'{one.text}\n\nAccepted by {one.signer_name} on {one.created_at:%Y-%m-%d %H:%M} UTC' for one in signed)
        html_body = f"""
        <html>
            <body style="font-family: Arial, sans-serif; line-height: 1.6; color: #333;">
                <div style="max-width: 600px; margin: 0 auto; padding: 20px;">
                    <p>Keep this copy of what was accepted for your rental.</p>
                    <div style="white-space: pre-wrap;">{escape(text)}</div>
                </div>
            </body>
        </html>
        """
        for person in (booking.renter, booking.equipment.owner):
            send_email(person.email, f'Your rental agreements: {booking.equipment.name}', html_body, text)
    except Exception as e:
        print(f'Error sending agreements: {e}')
