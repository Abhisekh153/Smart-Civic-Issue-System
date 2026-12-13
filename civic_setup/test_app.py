"""Run from project root with python civic_setup/test_app.py. No network calls."""
import io
import os
import sys
from pathlib import Path
from unittest.mock import patch
from uuid import uuid4

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'backend'))
os.environ.update(
    SUPABASE_URL='https://example.invalid',
    SUPABASE_PUBLISHABLE_KEY='sb_publishable_fake',
)
import shared_app as m

uid, rid, dept_id = str(uuid4()), str(uuid4()), str(uuid4())
role_mode = 'citizen'  # 'citizen' | 'admin' | 'officer'
user = dict(id=uid, email='test@example.invalid')
dept_row = dict(
    id=dept_id,
    name='Public Works Department',
    slug='public-works',
    description='Road damage, potholes',
    mapped_categories=['Road damage'],
    is_active=True,
)
report = dict(
    id=rid,
    user_id=uid,
    status='submitted',
    address=None,
    created_at='2026-12-01',
    assigned_at=None,
    resolved_at=None,
    assigned_department_id=None,
    category='Road damage',
    severity='high',
    latitude=None,
    longitude=None,
    image_path=None,
    civic_report_images=[],
    resolution_proofs=[],
    description='<test>',
)


class FakeStreamResponse:
    def __init__(self):
        self.content = b'\xff\xd8\xff\xe0\x00\x10JFIF'
        self.headers = {'Content-Type': 'image/jpeg'}


def fake(path, method='GET', **kw):
    if path.startswith('auth/v1/token'):
        return dict(user=user, access_token='test')
    if path == 'auth/v1/user':
        return user
    if path == 'rest/v1/civic_admins':
        return [user] if role_mode == 'admin' else []
    if path == 'rest/v1/department_officers':
        if role_mode == 'officer':
            return [dict(user_id=uid, department_id=dept_id, title='Officer', departments=dept_row)]
        return []
    if path == 'rest/v1/departments':
        return [dept_row]
    if path == 'rest/v1/civic_reports':
        if method == 'POST':
            assert kw['json']['user_id'] == uid
        return [report]
    if path == 'rest/v1/resolution_proofs':
        return [dict(id=str(uuid4()), image_path=f'{rid}/proof.jpg', created_at='2026-12-01')]
    if path.startswith('storage/v1/object/civic-resolutions/'):
        if method == 'GET':
            return FakeStreamResponse()
        return {}
    if path in (
        'rest/v1/rpc/civic_review',
        'rest/v1/rpc/civic_assign_department',
        'rest/v1/rpc/civic_officer_start',
        'rest/v1/rpc/civic_officer_progress',
        'rest/v1/rpc/civic_officer_submit_resolution',
        'rest/v1/rpc/civic_verify_resolution',
    ):
        return {}
    if path == 'rest/v1/rpc/civic_dept_stats':
        return [dict(total_assigned=1, assigned=1, in_progress=0, pending_verification=0, resolved=0)]
    if path in ('rest/v1/rpc/civic_people', 'rest/v1/civic_events'):
        return []
    raise AssertionError(path)


with patch.object(m, 'call', fake):
    m.app.testing = True
    client = m.app.test_client()

    # 1. Unauthenticated & Citizen checks
    assert client.get('/api/admin/me').status_code == 401
    creds = dict(email='a@example.invalid', password='dummy')
    assert client.post('/api/admin/login', json=creds).status_code == 403
    assert client.post('/api/citizen/login', json=creds).status_code == 200
    assert client.get('/api/admin/complaints').status_code == 403
    assert client.get('/api/department/stats').status_code == 403
    assert client.get('/api/citizen/complaints/user/' + str(uuid4())).status_code == 403
    assert client.get('/api/citizen/complaints/user/' + uid).json['complaints'][0]['description'] == '&lt;test&gt;'
    assert client.post('/api/citizen/complaints', data=dict(category_id='1', description='test', user_id='wrong')).status_code == 200

    # 2. Admin checks (including departments, assignment, verification)
    role_mode = 'admin'
    res_adm = client.post('/api/admin/login', json=creds)
    assert res_adm.status_code == 200
    assert res_adm.json['redirect_url'] == '/dashboard.html'
    for url in [
        'dashboard/stats', 'dashboard/charts', 'reports/stats',
        'complaints', 'complaints/' + rid, 'categories',
        'departments', 'citizens', 'reports/export-csv',
    ]:
        assert client.get('/api/admin/' + url).status_code == 200
    assert client.post('/api/admin/complaints/' + rid + '/assign', json=dict(department_id=dept_id, remark='Assign PWD')).status_code == 200
    assert client.post('/api/admin/complaints/' + rid + '/verify', json=dict(decision='approve', remark='Verified')).status_code == 200
    assert client.get('/api/resolution-photo/' + rid).status_code == 200
    client.post('/api/admin/logout')
    assert client.get('/api/admin/me').status_code == 401

    # 3. Department Officer checks (role redirect, isolation, start/progress/resolve)
    role_mode = 'officer'
    res_off = client.post('/api/admin/login', json=creds)
    assert res_off.status_code == 200
    assert res_off.json['user']['role'] == 'department_officer'
    assert res_off.json['redirect_url'] == '/department-dashboard.html'
    # Officer must be blocked from admin-only endpoints
    assert client.get('/api/admin/complaints').status_code == 403
    assert client.get('/api/admin/citizens').status_code == 403
    # Officer allowed on department endpoints
    assert client.get('/api/department/me').status_code == 200
    assert client.get('/api/department/stats').status_code == 200
    assert client.get('/api/department/complaints').status_code == 200
    assert client.get('/api/department/complaints/' + rid).status_code == 200
    assert client.post('/api/department/complaints/' + rid + '/start', json=dict(remark='Starting work')).status_code == 200
    assert client.post('/api/department/complaints/' + rid + '/progress', json=dict(remark='Patching road')).status_code == 200
    assert client.post(
        '/api/department/complaints/' + rid + '/resolve',
        data={'remark': 'Completed', 'image': (io.BytesIO(b'\xff\xd8\xff\xe0'), 'proof.jpg', 'image/jpeg')},
        content_type='multipart/form-data',
    ).status_code == 200
    client.post('/api/department/logout')
    assert client.get('/api/department/me').status_code == 401

print('Mock web checks passed')
