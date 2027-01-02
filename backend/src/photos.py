"""
Uploaded photos.

They live in a private Amazon S3 bucket, named by PHOTO_BUCKET. Without one they go to a folder on
this computer, which is fine for development only: most hosts empty it on every deploy.

Listings and profiles keep the address "/uploads/<name>" either way, and this server hands the photo
out. So the bucket never has to be public, and photos can move without touching the database.
"""
import os
import uuid

import boto3
from botocore.config import Config
from botocore.exceptions import BotoCoreError, ClientError
from flask import Response, abort, send_from_directory
from sqlalchemy import event

from src.models.user import db

FOLDER = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'static', 'uploads')
ADDRESS = '/uploads/'
MAX_BYTES = 5 * 1024 * 1024
TYPES = {'jpg': 'image/jpeg', 'png': 'image/png', 'gif': 'image/gif', 'webp': 'image/webp'}
CACHE_SECONDS = 24 * 60 * 60  # not longer, so a deleted photo is soon gone everywhere

_client = None


class BadPhoto(Exception):
    """The message is shown to the person"""


def bucket():
    return os.environ.get('PHOTO_BUCKET')


def s3():
    global _client
    if _client is None:
        _client = boto3.client(
            's3',
            region_name=os.environ.get('PHOTO_BUCKET_REGION') or os.environ.get('AWS_REGION') or 'us-east-1',
            config=Config(connect_timeout=5, read_timeout=20, retries={'max_attempts': 3}))
    return _client


def key(name):
    return f'uploads/{name}'


def kind_of(data):
    """The file extension that fits what is in the file, whatever it was called"""
    if data.startswith(b'\xff\xd8\xff'):
        return 'jpg'
    if data.startswith(b'\x89PNG\r\n\x1a\n'):
        return 'png'
    if data.startswith((b'GIF87a', b'GIF89a')):
        return 'gif'
    if data[:4] == b'RIFF' and data[8:12] == b'WEBP':
        return 'webp'
    return None


def check(data):
    if len(data) > MAX_BYTES:
        raise BadPhoto('File too large. Maximum size is 5MB')
    kind = kind_of(data)
    if not kind:
        raise BadPhoto('Invalid file type. Allowed: png, jpg, gif, webp')
    return kind


def save(data, owner):
    """Keep a photo and return its address. `owner` starts its name: the id of whoever may drop it later."""
    kind = check(data)
    name = f'{owner}_{uuid.uuid4().hex}.{kind}'
    if bucket():
        s3().put_object(Bucket=bucket(), Key=key(name), Body=data, ContentType=TYPES[kind])
    else:
        os.makedirs(FOLDER, exist_ok=True)
        with open(os.path.join(FOLDER, name), 'wb') as f:
            f.write(data)
    return ADDRESS + name


def send(name):
    """Answer a request for a photo"""
    kind = name.rsplit('.', 1)[-1]
    if '/' in name or kind not in TYPES:
        abort(404)
    if not bucket():
        return send_from_directory(FOLDER, name, max_age=CACHE_SECONDS)
    try:
        found = s3().get_object(Bucket=bucket(), Key=key(name))
    except ClientError as e:
        # Amazon says "forbidden" instead of "not found" to someone who may not list the bucket
        if e.response['ResponseMetadata']['HTTPStatusCode'] not in (403, 404):
            raise
        if e.response['Error']['Code'] != 'NoSuchKey':
            print(f'Photo storage refused {name}: {e}')
        abort(404)
    return Response(found['Body'].iter_chunks(64 * 1024), headers={
        'Content-Type': TYPES[kind],
        'Content-Length': str(found['ContentLength']),
        'Cache-Control': f'public, max-age={CACHE_SECONDS}',
        'X-Content-Type-Options': 'nosniff',
    })


def delete(name):
    if bucket():
        s3().delete_object(Bucket=bucket(), Key=key(name))
    elif os.path.exists(os.path.join(FOLDER, name)):
        os.remove(os.path.join(FOLDER, name))


def forget(owner_id, addresses, keep=()):
    """
    Delete photos once the change that drops them is committed. Pass what is still used as `keep`.
    
    Addresses come from the browser, so only the owner's own uploads are ever deleted.
    """
    start = f'{ADDRESS}{owner_id}_'
    names = {address[len(ADDRESS):] for address in set(addresses) - set(keep)
             if isinstance(address, str) and address.startswith(start) and '/' not in address[len(ADDRESS):]}
    db.session.info.setdefault('forgotten_photos', set()).update(names)


@event.listens_for(db.session, 'after_commit')
def delete_forgotten(session):
    for name in session.info.pop('forgotten_photos', ()):
        try:
            delete(name)
        except (BotoCoreError, ClientError, OSError) as e:
            print(f'Could not delete photo {name}: {e}')


@event.listens_for(db.session, 'after_rollback')
def keep_forgotten(session):
    session.info.pop('forgotten_photos', None)
