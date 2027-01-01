"""Photo storage, on disk and against a small local stand-in for Amazon S3"""
import io
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import pytest

JPG, PNG = b'\xff\xd8\xff' + b'a' * 50, b'\x89PNG\r\n\x1a\n' + b'b' * 50


@pytest.fixture(params=['disk', 's3'])
def stored(request, app, monkeypatch, tmp_path):
    """What is in storage, as a function giving {name: bytes}"""
    from src import photos
    if request.param == 'disk':
        monkeypatch.delenv('PHOTO_BUCKET', raising=False)
        monkeypatch.setattr(photos, 'FOLDER', str(tmp_path))
        yield lambda: {path.name: path.read_bytes() for path in tmp_path.iterdir()}
        return

    kept = {}

    class Handler(BaseHTTPRequestHandler):
        def reply(self, code, body=b''):
            self.send_response(code)
            self.send_header('Content-Length', str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def do_PUT(self):
            assert 'Credential=test-key/' in self.headers['Authorization']
            kept[self.path] = self.rfile.read(int(self.headers['Content-Length']))
            self.reply(200)

        def do_GET(self):
            if self.path in kept:
                self.reply(200, kept[self.path])
            else:
                self.reply(403, b'<Error><Code>AccessDenied</Code><Message>no</Message></Error>')

        def do_DELETE(self):
            kept.pop(self.path, None)
            self.reply(204)

        def log_message(self, *args):
            pass

    server = ThreadingHTTPServer(('127.0.0.1', 0), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    for name, value in {'PHOTO_BUCKET': 'test-bucket', 'AWS_ACCESS_KEY_ID': 'test-key', 'AWS_SECRET_ACCESS_KEY': 'test',
                        'NO_PROXY': '127.0.0.1', 'AWS_ENDPOINT_URL_S3': f'http://127.0.0.1:{server.server_port}'}.items():
        monkeypatch.setenv(name, value)
    monkeypatch.setattr(photos, '_client', None)
    start = '/test-bucket/uploads/'
    yield lambda: {path[len(start):]: data for path, data in kept.items() if path.startswith(start)}
    photos._client = None
    server.shutdown()
    server.server_close()


def upload(client, user, *files):
    r = client.post('/api/upload/images', headers=user.headers, data={
        'files': [(io.BytesIO(data), 'photo.jpg') for data in files]})
    assert r.status_code == 201
    return r.get_json()['image_urls']


def list_item(client, user, urls):
    r = client.post('/api/equipment', headers=user.headers, json={
        'name': 'Kayak', 'description': 'Good', 'category': 'water', 'daily_price': 20, 'image_urls': urls})
    return r.get_json()['equipment']['id']


def names(urls):
    return {url.rsplit('/', 1)[1] for url in urls}


def test_photos_are_kept_shown_and_deleted_with_the_listing(client, signup, stored):
    owner = signup('owner')
    urls = upload(client, owner, JPG, PNG)
    assert set(stored()) == names(urls) and [url[-4:] for url in urls] == ['.jpg', '.png']
    shown = client.get(urls[1])
    assert (shown.status_code, shown.data, shown.mimetype) == (200, PNG, 'image/png')
    assert 'max-age=86400' in shown.headers['Cache-Control']
    assert client.get('/uploads/1_missing.jpg').status_code == 404
    assert client.get('/uploads/../main.py').status_code == 404

    item = list_item(client, owner, urls)
    client.put(f'/api/equipment/{item}', headers=owner.headers, json={'name': 'Blue kayak'})
    assert set(stored()) == names(urls)
    client.put(f'/api/equipment/{item}', headers=owner.headers, json={'image_urls': urls[1:]})
    assert set(stored()) == names(urls[1:])
    assert client.delete(f'/api/equipment/{item}', headers=owner.headers).status_code == 200
    assert stored() == {}


def test_closing_an_account_deletes_its_photos_only(client, signup, stored):
    owner, other = signup('owner'), signup('other')
    theirs = upload(client, other, JPG)
    face, gear = upload(client, owner, JPG, PNG)
    client.put('/api/auth/profile', headers=owner.headers, json={'profile_image_url': face})
    # Someone else's photo on your listing is not yours to delete
    list_item(client, owner, [gear, *theirs])
    assert client.delete('/api/auth/delete-account', headers=owner.headers).status_code == 200
    assert set(stored()) == names(theirs)


def test_only_real_images_are_kept(client, signup, stored):
    owner = signup('owner')
    for data in (b'<script>alert(1)</script>', b'', JPG + b'a' * 5 * 1024 * 1024):
        r = client.post('/api/upload/images', headers=owner.headers, data={
            'files': [(io.BytesIO(JPG), 'a.jpg'), (io.BytesIO(data), 'b.jpg')]})
        assert r.status_code == 400
    assert stored() == {}


def test_storage_trouble_gives_a_clear_answer(client, signup, monkeypatch):
    from botocore.exceptions import EndpointConnectionError
    from src import photos

    def broken():
        raise EndpointConnectionError(endpoint_url='https://s3.test')
    monkeypatch.setenv('PHOTO_BUCKET', 'test-bucket')
    monkeypatch.setattr(photos, 's3', broken)
    r = client.post('/api/upload/images', headers=signup('owner').headers, data={'files': [(io.BytesIO(JPG), 'a.jpg')]})
    assert (r.status_code, r.get_json()) == (502, {'error': 'We could not save your photo. Please try again.'})
