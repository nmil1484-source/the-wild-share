"""
Documents people accept, and the record of it. See backend/agreements/README.md.

The page sends back the fingerprint of the text it showed. The server builds the text again and
compares, so what is stored is always what the person saw.
"""
import hashlib
import os
import re

from flask import request

from src.models.agreement import Agreement
from src.models.booking import Booking
from src.models.user import db

FOLDER = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'agreements')
KINDS = ('signup', 'listing', 'rental', 'release', 'card')
NOT_FINAL = re.compile(r'sample|\[[A-Z][A-Z ,/]*\]', re.I)


class AgreementProblem(Exception):
    """The message is shown to the person"""


def read_document(kind):
    with open(os.path.join(FOLDER, f'{kind}.md'), encoding='utf-8') as f:
        head, body = f.read().split('\n---\n', 1)
    lines = [line.split(':', 1) for line in head.splitlines() if line.strip()]
    values = {name.strip(): value.strip() for name, value in lines}
    return {
        'kind': kind,
        'title': values['title'],
        'version': values['version'],
        'checks': [value.strip() for name, value in lines if name.strip() == 'check'],
        'sign': values.get('sign') == 'yes',
        'body': body.strip(),
    }


def load_documents():
    """Returns nothing while the feature is off"""
    if os.environ.get('AGREEMENTS_ON', '').lower() != 'true':
        return {}
    documents = {kind: read_document(kind) for kind in KINDS}
    for kind, document in documents.items():
        words = ' '.join([document['title'], document['version'], document['body'], *document['checks']])
        if NOT_FINAL.search(words):
            raise RuntimeError(f'AGREEMENTS_ON is set, but agreements/{kind}.md still has sample wording or a blank.')
    return documents


DOCUMENTS = load_documents()


def booking_details(booking):
    return {
        'renter': booking.renter.public_name,
        'owner': booking.equipment.owner.public_name,
        'item': booking.equipment.name,
        'pickup': booking.start_date.isoformat(),
        'return': booking.end_date.isoformat(),
        'price': f'${booking.total_cost:.2f}',
        'deposit': f'${booking.deposit_amount:.2f}',
        'late_fee': f'${booking.late_daily_fee or 0:.2f}',
        'late_days': str(Booking.LATE_DAYS_MAX),
    }


def fill(text, details):
    # One pass, so a listing named "{{deposit}}" stays as it is
    return re.sub(r'\{\{(\w+)\}\}', lambda found: details.get(found[1], found[0]), text)


def as_text(document):
    boxes = '\n'.join(f'[x] {check}' for check in document['checks'])
    return f"{document['title']}\nVersion: {document['version']}\n\n{document['body']}\n\n{boxes}"


def show(kind, booking=None):
    """The document as the page shows it, or None while the feature is off"""
    if kind not in DOCUMENTS:
        return None
    document = dict(DOCUMENTS[kind])
    if booking:
        details = booking_details(booking)
        document['body'] = fill(document['body'], details)
        document['checks'] = [fill(check, details) for check in document['checks']]
    document['fingerprint'] = hashlib.sha256(as_text(document).encode()).hexdigest()
    return document


def record(kind, answer, signer_name, booking=None, **links):
    """Store an acceptance, or raise AgreementProblem. Does nothing while off. The caller commits."""
    document = show(kind, booking)
    if document is None:
        return None
    answer = answer if isinstance(answer, dict) else {}
    if answer.get('fingerprint') != document['fingerprint']:
        raise AgreementProblem(f"Please read and accept the current version: {document['title']}.")
    if answer.get('checks') != [True] * len(document['checks']):
        raise AgreementProblem('Please tick every box to continue.')
    if document['sign']:
        signer_name = str(answer.get('name') or '').strip()
        if len(signer_name) < 2:
            raise AgreementProblem('Please type your full legal name to sign.')
    agreement = Agreement(
        kind=kind, version=document['version'], text=as_text(document), signer_name=signer_name[:200],
        booking_id=booking.id if booking else None,
        network_address=(request.headers.get('X-Forwarded-For') or request.remote_addr or '')[:255], **links)
    db.session.add(agreement)
    return agreement


def missing(booking, user_id):
    """Kinds this person still has to accept before the booking can go on"""
    if not DOCUMENTS:
        return []
    # The saved card can be charged for a late return even when the damage limit is $0
    needed = ['rental', 'release', 'card'] if user_id == booking.renter_id else ['rental']
    accepted = {kind for kind, in db.session.query(Agreement.kind).filter_by(booking_id=booking.id, user_id=user_id)}
    return [kind for kind in needed if kind not in accepted]
