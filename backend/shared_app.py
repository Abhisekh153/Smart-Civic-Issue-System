"""Local Smart Civic Issue System (Civic Lens) web server using Supabase."""
import csv
import io
import os
from collections import Counter
from html import escape
from pathlib import Path
from urllib.parse import quote
from uuid import uuid4

import requests
from flask import Flask, Response, abort, g, jsonify, redirect, request
from werkzeug.exceptions import HTTPException

try:
    from dotenv import load_dotenv
    load_dotenv(Path(__file__).resolve().parents[1] / '.env')
except ImportError:
    pass

app = Flask(
    __name__,
    static_folder=str(Path(__file__).resolve().parents[1] / 'admin_dashboard'),
    static_url_path='',
)
app.config['MAX_CONTENT_LENGTH'] = 11 * 1024 * 1024
URL = os.environ['SUPABASE_URL'].rstrip('/')
KEY = os.environ['SUPABASE_PUBLISHABLE_KEY']
if not URL.startswith('https://') or not KEY.startswith('sb_publishable_'):
    raise ValueError('Use your Supabase project HTTPS URL and publishable key.')

CATS = [
    'Road damage',
    'Garbage',
    'Water supply',
    'Streetlights',
    'Drainage',
    'Public safety',
    'Other',
]
STATES = [
    'submitted',
    'under_review',
    'assigned',
    'in_progress',
    'pending_verification',
    'resolved',
    'rejected',
]
BUCKET = 'storage/v1/object/civic-reports/'
RES_BUCKET = 'storage/v1/object/civic-resolutions/'
ADMIN = '/api/admin'
DEPT = '/api/department'
CIT = '/api/citizen'


def clean(value):
    return escape(str(value or ''))


def normalize_category(raw_cat):
    if raw_cat == 'Streetlight':
        return 'Streetlights'
    return raw_cat or 'Other'


def label(status):
    return status.replace('_', ' ').title() if status in STATES else ''


@app.errorhandler(HTTPException)
def error(exc):
    return jsonify(success=False, message=exc.description), exc.code


def call(path, method='GET', **kw):
    headers = {'apikey': KEY, **kw.pop('headers', {})}
    if getattr(g, 'token', None):
        headers['Authorization'] = 'Bearer ' + g.token
    try:
        res = requests.request(method, URL + '/' + path, headers=headers, timeout=20, **kw)
    except requests.RequestException:
        abort(502, 'Unable to reach Supabase.')
    if not res.ok:
        if path.startswith('auth/v1/token'):
            abort(401, 'Check your email, password and email confirmation.')
        if res.status_code == 401:
            abort(401, 'Session expired. Please sign in again.')
        msg = 'Supabase rejected the request. Check permissions, input and database setup.'
        try:
            body = res.json()
            if isinstance(body, dict) and body.get('message'):
                msg = body['message']
        except ValueError:
            pass
        app.logger.warning('Supabase %s returned %s: %s', path.split('?')[0], res.status_code, msg)
        abort(res.status_code, msg)
    if kw.get('stream'):
        return res
    return res.json() if res.content else None


def rows(table, **params):
    result = []
    while True:
        page = call('rest/v1/' + table, params=dict(params, limit=250, offset=len(result)))
        result.extend(page)
        if len(page) < 250:
            return result


def staff():
    return bool(rows('civic_admins', user_id='eq.' + g.user['id']))


def officer_info():
    found = rows(
        'department_officers',
        user_id='eq.' + g.user['id'],
        is_active='eq.true',
        select='user_id,department_id,title,departments(id,name,slug,description)',
    )
    if not found:
        return None
    row = found[0]
    dept = row.get('departments') or {}
    return dict(
        user_id=row['user_id'],
        department_id=row['department_id'],
        title=clean(row.get('title') or 'Department Officer'),
        department_name=clean(dept.get('name') or 'Department'),
        department_slug=clean(dept.get('slug') or ''),
    )


def dept_map():
    depts = rows('departments', select='id,name,slug,description,mapped_categories,is_active', order='name')
    by_id = {}
    by_cat = {}
    for d in depts:
        by_id[d['id']] = d
        for c in d.get('mapped_categories') or []:
            by_cat[c.lower()] = d
    return depts, by_id, by_cat


@app.before_request
def protect():
    if not request.path.startswith('/api/'):
        return
    if request.method == 'POST' and request.headers.get('Origin', request.host_url.rstrip('/')) != request.host_url.rstrip('/'):
        abort(403)
    g.token = None
    g.officer = None
    g.is_admin = False
    if request.path in (ADMIN + '/login', CIT + '/login', CIT + '/register'):
        return
    g.token = request.cookies.get('civic')
    if request.path == ADMIN + '/categories' and not g.token:
        return
    if not g.token:
        abort(401)
    g.user = call('auth/v1/user')
    if request.path.startswith(ADMIN + '/') and request.path != ADMIN + '/categories':
        g.is_admin = staff()
        if not g.is_admin:
            abort(403, 'Administrator access required.')
    elif request.path.startswith(DEPT + '/'):
        g.officer = officer_info()
        if not g.officer:
            abort(403, 'Department officer access required.')


@app.after_request
def private(res):
    res.headers['Cache-Control'] = 'no-store'
    res.headers['X-Content-Type-Options'] = 'nosniff'
    return res


@app.get('/')
@app.get('/admin')
@app.get('/citizen')
@app.get('/department')
def home():
    if request.path == '/citizen':
        return redirect('/citizen-login.html')
    return redirect('/login.html')


def profile(role_name, officer=None):
    u = g.user
    data = dict(
        user_id=u['id'],
        email=clean(u.get('email')),
        role=role_name,
        name=clean(u.get('user_metadata', {}).get('full_name') or u.get('email') or 'User'),
        phone=clean(u.get('user_metadata', {}).get('phone')),
    )
    if officer:
        data.update(
            department_id=officer['department_id'],
            department_name=officer['department_name'],
            title=officer['title'],
        )
    return data


@app.post(ADMIN + '/login')
@app.post(CIT + '/login')
@app.post(CIT + '/register')
@app.post(ADMIN + '/citizens')
def login():
    d = request.get_json() or {}
    creds = dict(email=d.get('email', '').strip(), password=d.get('password', ''))
    if not all(creds.values()):
        abort(400, 'Enter email and password.')
    if request.path.endswith(('/register', '/citizens')):
        g.token = None
        result = call('auth/v1/signup', 'POST', json=dict(creds, data=dict(full_name=d.get('name'), phone=d.get('phone'))))
        if request.path.endswith('/citizens'):
            return jsonify(success=True, message='Signup requested. Ask the citizen to check their email.')
        if not result.get('access_token'):
            return jsonify(success=False, message='Check your email to confirm registration, then sign in.')
        role_name = 'citizen'
        officer = None
        redirect_url = '/citizen-portal.html'
    else:
        result = call('auth/v1/token?grant_type=password', 'POST', json=creds)
        g.token = result['access_token']
        g.user = result['user']
        if request.path == ADMIN + '/login':
            if staff():
                role_name = 'admin'
                officer = None
                redirect_url = '/dashboard.html'
            else:
                officer = officer_info()
                if officer:
                    role_name = 'department_officer'
                    redirect_url = '/department-dashboard.html'
                else:
                    abort(403, 'This account does not have staff access.')
        else:
            role_name = 'citizen'
            officer = None
            redirect_url = '/citizen-portal.html'

    g.token = result['access_token']
    g.user = result['user']
    response = jsonify(success=True, user=profile(role_name, officer), redirect_url=redirect_url)
    response.set_cookie('civic', g.token, httponly=True, secure=request.is_secure, samesite='Lax', path='/api')
    return response


@app.get(ADMIN + '/me')
def me():
    return jsonify(success=True, authenticated=True, user=profile('admin'))


@app.get(DEPT + '/me')
def dept_me():
    return jsonify(success=True, authenticated=True, user=profile('department_officer', g.officer))


@app.post(ADMIN + '/logout')
@app.post(DEPT + '/logout')
@app.post(CIT + '/logout')
def logout():
    res = jsonify(success=True)
    res.delete_cookie('civic', path='/api')
    return res


@app.get(ADMIN + '/categories')
def categories():
    counts = Counter()
    if g.token and staff():
        counts.update(normalize_category(r['category']) for r in rows('civic_reports', select='category', order='id'))
    return jsonify(
        success=True,
        categories=[dict(category_id=i, category_name=v, complaint_count=counts[v]) for i, v in enumerate(CATS, 1)],
    )


@app.post(CIT + '/complaints')
def submit():
    f = request.form
    i = f.get('category_id', type=int)
    if not i or not 1 <= i <= len(CATS):
        abort(400, 'Choose a category.')
    data = dict(
        user_id=g.user['id'],
        category=CATS[i - 1],
        description=f.get('description', '').strip(),
        address=f.get('address', ''),
        severity='medium',
        status='submitted',
    )
    for key in ['latitude', 'longitude']:
        data[key] = f.get(key, type=float)
    image = request.files.get('image')
    if image:
        ext = {'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp'}.get(image.mimetype)
        if not ext:
            abort(400, 'Use JPEG, PNG or WebP.')
        path = g.user['id'] + '/' + uuid4().hex + '.' + ext
        call(BUCKET + path, 'POST', data=image.read(), headers={'Content-Type': image.mimetype})
        data['image_path'] = path
    elif not data['description']:
        abort(400, 'Enter a description or attach a photo.')
    if not data['description'] and data.get('image_path'):
        data['description'] = 'Photo report'
    result = call('rest/v1/civic_reports', 'POST', json=data, headers={'Prefer': 'return=representation'})
    return jsonify(success=True, complaint_id=result[0]['id'])


def people():
    return {p['user_id']: {k: clean(v) for k, v in p.items()} for p in rows('rpc/civic_people', order='user_id')}


def reports(mode='admin', **filters):
    if mode == 'citizen':
        filters['user_id'] = 'eq.' + g.user['id']
    elif mode == 'department' and g.officer:
        filters['assigned_department_id'] = 'eq.' + g.officer['department_id']

    users = people() if mode == 'admin' else {}
    _, depts_by_id, depts_by_cat = dept_map()
    fallback_dept = depts_by_cat.get('other')
    data = rows(
        'civic_reports',
        select='*,civic_report_images(image_path,sort_order),resolution_proofs(id,image_path,completion_remark,verification_status,verification_remark,created_at,verified_at)',
        order='created_at.desc,id',
        **filters,
    )
    out = []
    for r in data:
        p = users.get(r['user_id'], {})
        cat = normalize_category(r['category'])
        assigned_dept = depts_by_id.get(r.get('assigned_department_id'))
        rec_dept = depts_by_cat.get(cat.lower()) or fallback_dept
        proofs = sorted(r.get('resolution_proofs') or [], key=lambda x: x['created_at'], reverse=True)
        latest_proof = proofs[0] if proofs else None
        out.append(
            dict(
                complaint_id=r['id'],
                user_id=r['user_id'],
                status=label(r['status']),
                raw_status=r['status'],
                address=clean(r.get('address')) or 'GPS location',
                category_name=clean(cat),
                category_icon='fa-tag',
                category_id=CATS.index(cat) + 1 if cat in CATS else 7,
                severity=clean(r.get('severity') or 'medium'),
                created_at=r['created_at'],
                assigned_at=r.get('assigned_at'),
                resolved_at=r.get('resolved_at'),
                assigned_department_id=r.get('assigned_department_id'),
                assigned_department_name=clean(assigned_dept['name']) if assigned_dept else None,
                recommended_department_id=rec_dept['id'] if rec_dept else None,
                recommended_department_name=clean(rec_dept['name']) if rec_dept else 'General Administration',
                citizen_name=p.get('name', 'Citizen'),
                citizen_email=p.get('email', ''),
                citizen_phone=p.get('phone', ''),
                description=clean(r.get('description')) or 'Photo report',
                latitude=r.get('latitude'),
                longitude=r.get('longitude'),
                image_path='api/photo/' + r['id'] if r.get('civic_report_images') or r.get('image_path') else None,
                resolution_image_path='api/resolution-photo/' + r['id'] if latest_proof else None,
                resolution_proof=dict(
                    id=latest_proof['id'],
                    completion_remark=clean(latest_proof.get('completion_remark')),
                    verification_status=latest_proof.get('verification_status'),
                    verification_remark=clean(latest_proof.get('verification_remark')),
                    created_at=latest_proof.get('created_at'),
                    verified_at=latest_proof.get('verified_at'),
                )
                if latest_proof
                else None,
            )
        )
    return out


@app.get('/api/photo/<uuid:rid>')
def photo(rid):
    found = rows('civic_reports', id='eq.' + str(rid), select='user_id,image_path,civic_report_images(image_path,sort_order)')
    if not found:
        abort(404)
    r = found[0]
    pics = sorted(r['civic_report_images'], key=lambda x: x['sort_order'])
    path = pics[0]['image_path'] if pics else r['image_path']
    if not path or not path.startswith(r['user_id'] + '/') or '..' in path:
        abort(404)
    img = call(BUCKET + quote(path), stream=True)
    mime = img.headers.get('Content-Type', '').split(';')[0]
    if mime not in ('image/jpeg', 'image/png', 'image/webp'):
        abort(415)
    return Response(img.content, mimetype=mime)


@app.get('/api/resolution-photo/<uuid:rid>')
def resolution_photo(rid):
    found = rows(
        'resolution_proofs',
        report_id='eq.' + str(rid),
        select='image_path,created_at',
        order='created_at.desc',
    )
    if not found:
        abort(404)
    path = found[0]['image_path']
    if not path or '..' in path:
        abort(404)
    img = call(RES_BUCKET + quote(path), stream=True)
    mime = img.headers.get('Content-Type', '').split(';')[0]
    if mime not in ('image/jpeg', 'image/png', 'image/webp'):
        abort(415)
    return Response(img.content, mimetype=mime)


@app.get(CIT + '/complaints/user/<uuid:uid>')
def mine(uid):
    if str(uid) != g.user['id']:
        abort(403)
    return jsonify(success=True, complaints=reports('citizen'))


def events(**params):
    _, depts_by_id, _ = dept_map()
    out = []
    for e in rows('civic_events', order='id', **params):
        dept = depts_by_id.get(e.get('department_id'))
        role = e.get('actor_role') or ('admin' if e.get('old_status') else 'citizen')
        actor_label = {
            'admin': 'Administrator',
            'department_officer': clean(dept['name']) if dept else 'Department Officer',
            'citizen': 'Citizen',
        }.get(role, 'System')
        out.append(
            dict(
                complaint_id=e['report_id'],
                old_status=label(e['old_status']) if e.get('old_status') else '',
                new_status=label(e['new_status']),
                action_type=clean(e.get('action_type') or 'status_update'),
                actor_role=clean(role),
                department_name=clean(dept['name']) if dept else None,
                admin_remark=clean(e.get('admin_remark')),
                updated_at=e['updated_at'],
                admin_name=actor_label,
                updated_by_name=actor_label,
            )
        )
    return out


@app.get(CIT + '/complaints/<uuid:rid>/track')
@app.get(ADMIN + '/complaints/<uuid:rid>')
@app.get(ADMIN + '/complaints/<uuid:rid>/history')
def detail(rid):
    mode = 'admin' if request.path.startswith(ADMIN) else 'citizen'
    result = reports(mode, id='eq.' + str(rid))
    if not result:
        abort(404)
    history = events(report_id='eq.' + str(rid))
    return jsonify(success=True, complaint=result[0], history=history, timeline=history)


@app.post(ADMIN + '/complaints/<uuid:rid>/status')
def change(rid):
    d = request.get_json() or {}
    status = d.get('status', '').lower().replace(' ', '_')
    note = d.get('remark', '')
    if status not in STATES:
        abort(400, 'Invalid status value.')
    if status in ('under_review', 'rejected'):
        call('rest/v1/rpc/civic_review', 'POST', json=dict(rid=str(rid), next_status=status, note=note))
    elif status == 'resolved':
        call('rest/v1/rpc/civic_verify_resolution', 'POST', json=dict(rid=str(rid), decision='approve', note=note))
    elif status == 'in_progress':
        call('rest/v1/rpc/civic_verify_resolution', 'POST', json=dict(rid=str(rid), decision='return', note=note))
    else:
        abort(400, 'Use department assignment or officer workflow for this status.')
    return jsonify(success=True)


@app.post(ADMIN + '/complaints/<uuid:rid>/assign')
def assign_department(rid):
    d = request.get_json() or {}
    dept_id = d.get('department_id')
    if not dept_id:
        abort(400, 'Select a department.')
    call('rest/v1/rpc/civic_assign_department', 'POST', json=dict(rid=str(rid), dept_id=str(dept_id), note=d.get('remark', '')))
    return jsonify(success=True, message='Complaint assigned to department.')


@app.post(ADMIN + '/complaints/<uuid:rid>/verify')
def verify_resolution(rid):
    d = request.get_json() or {}
    decision = d.get('decision')
    if decision not in ('approve', 'return'):
        abort(400, 'Decision must be approve or return.')
    call('rest/v1/rpc/civic_verify_resolution', 'POST', json=dict(rid=str(rid), decision=decision, note=d.get('remark', '')))
    return jsonify(success=True)


@app.get(ADMIN + '/departments')
def list_departments():
    depts, _, _ = dept_map()
    all_reports = rows('civic_reports', select='assigned_department_id,status', order='id')
    counts = {}
    for d in depts:
        counts[d['id']] = dict(total=0, assigned=0, in_progress=0, pending_verification=0, resolved=0)
    for r in all_reports:
        did = r.get('assigned_department_id')
        if did in counts:
            counts[did]['total'] += 1
            st = r.get('status')
            if st in counts[did]:
                counts[did][st] += 1
    out = []
    for d in depts:
        c = counts[d['id']]
        out.append(
            dict(
                id=d['id'],
                name=clean(d['name']),
                slug=clean(d['slug']),
                description=clean(d.get('description')),
                mapped_categories=d.get('mapped_categories') or [],
                is_active=d.get('is_active', True),
                **c,
            )
        )
    return jsonify(success=True, departments=out)


@app.get(ADMIN + '/complaints')
@app.get(ADMIN + '/complaints/locations')
@app.get(ADMIN + '/dashboard/recent-complaints')
def listing():
    data = reports('admin')
    for field in ('status', 'category_id'):
        val = request.args.get(field)
        if val and val != 'all':
            data = [r for r in data if str(r[field]) == val]
    dept_val = request.args.get('department_id')
    if dept_val and dept_val != 'all':
        data = [r for r in data if str(r.get('assigned_department_id') or '') == dept_val]
    term = request.args.get('search', '').lower()
    if term:
        data = [r for r in data if term in str(r).lower()]
    if request.args.get('sort') == 'oldest':
        data.reverse()
    return jsonify(
        success=True,
        complaints=data[:5] if 'recent-' in request.path else data,
        locations=[r for r in data if None not in (r['latitude'], r['longitude'])],
    )


@app.get(ADMIN + '/dashboard/activity')
def activity():
    return jsonify(success=True, activities=events()[-10:][::-1])


@app.get(ADMIN + '/citizens')
@app.get(ADMIN + '/citizens/<uuid:uid>')
def citizens(uid=None):
    users = people()
    data = reports('admin')
    for key, p in users.items():
        items = [r for r in data if r['user_id'] == key]
        p.update(total_complaints=len(items), resolved_complaints=sum(r['status'] == 'Resolved' for r in items))
    if uid:
        if str(uid) not in users:
            abort(404)
        return jsonify(success=True, citizen=users[str(uid)], complaints=[r for r in data if r['user_id'] == str(uid)])
    term = request.args.get('search', '').lower()
    return jsonify(success=True, citizens=[p for p in users.values() if term in str(p).lower()])


@app.get(ADMIN + '/dashboard/stats')
@app.get(ADMIN + '/dashboard/charts')
@app.get(ADMIN + '/reports/stats')
def stats():
    data = rows('civic_reports', select='category,status,created_at', order='id')
    cnt = Counter(r['status'] for r in data)
    cats = Counter(normalize_category(r['category']) for r in data)
    months = Counter(r['created_at'][:7] for r in data)
    category = [dict(category_name=clean(k), count=v) for k, v in cats.items()]
    status = [dict(status=label(k), count=cnt[k]) for k in STATES]
    n = len(data)
    summary = dict(
        total=n,
        pending=n - cnt['resolved'] - cnt['rejected'],
        resolution_rate=round(100 * cnt['resolved'] / max(n, 1), 1),
        **{k: cnt[k] for k in STATES},
    )
    return jsonify(
        success=True,
        stats=summary,
        summary=summary,
        category_chart=category,
        status_chart=status,
        category_stats=category,
        status_stats=status,
        monthly_trends=[dict(month_period=k, count=months[k]) for k in sorted(months)],
    )


@app.get(ADMIN + '/reports/export-csv')
def export():
    buf = io.StringIO()
    writer = csv.writer(buf)
    keys = ['complaint_id', 'category_name', 'assigned_department_name', 'description', 'address', 'status', 'created_at']
    writer.writerow(keys)
    for r in reports('admin'):
        writer.writerow([("'" if str(r[k] or '').lstrip().startswith(('=', '+', '-', '@')) else '') + str(r[k] or '') for k in keys])
    return Response(buf.getvalue(), mimetype='text/csv', headers={'Content-Disposition': 'attachment; filename=civic.csv'})


# ----------------------------------------------------------------------------
# Department Officer Endpoints
# ----------------------------------------------------------------------------

@app.get(DEPT + '/stats')
def dept_stats():
    res = call('rest/v1/rpc/civic_dept_stats', 'POST', json={})
    row = res[0] if isinstance(res, list) and res else {}
    return jsonify(
        success=True,
        department=dict(id=g.officer['department_id'], name=g.officer['department_name']),
        stats=dict(
            total_assigned=row.get('total_assigned', 0),
            assigned=row.get('assigned', 0),
            in_progress=row.get('in_progress', 0),
            pending_verification=row.get('pending_verification', 0),
            resolved=row.get('resolved', 0),
        ),
    )


@app.get(DEPT + '/complaints')
def dept_complaints():
    data = reports('department')
    status = request.args.get('status')
    if status and status != 'all':
        data = [r for r in data if r['status'] == status or r['raw_status'] == status]
    term = request.args.get('search', '').lower()
    if term:
        data = [r for r in data if term in str(r).lower()]
    if request.args.get('sort') == 'oldest':
        data.reverse()
    return jsonify(success=True, complaints=data)


@app.get(DEPT + '/complaints/<uuid:rid>')
def dept_complaint_detail(rid):
    result = reports('department', id='eq.' + str(rid))
    if not result:
        abort(404)
    history = events(report_id='eq.' + str(rid))
    return jsonify(success=True, complaint=result[0], history=history)


@app.post(DEPT + '/complaints/<uuid:rid>/start')
def dept_start(rid):
    d = request.get_json() or {}
    call('rest/v1/rpc/civic_officer_start', 'POST', json=dict(rid=str(rid), note=d.get('remark', '')))
    return jsonify(success=True)


@app.post(DEPT + '/complaints/<uuid:rid>/progress')
def dept_progress(rid):
    d = request.get_json() or {}
    remark = d.get('remark', '').strip()
    if not remark:
        abort(400, 'Progress remark is required.')
    call('rest/v1/rpc/civic_officer_progress', 'POST', json=dict(rid=str(rid), note=remark))
    return jsonify(success=True)


@app.post(DEPT + '/complaints/<uuid:rid>/resolve')
def dept_resolve(rid):
    image = request.files.get('image')
    remark = request.form.get('remark', '').strip()
    if not image:
        abort(400, 'Please attach a resolution photograph.')
    ext = {'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp'}.get(image.mimetype)
    if not ext:
        abort(400, 'Use JPEG, PNG or WebP.')
    path = f"{rid}/{uuid4().hex}.{ext}"
    call(RES_BUCKET + path, 'POST', data=image.read(), headers={'Content-Type': image.mimetype})
    try:
        call('rest/v1/rpc/civic_officer_submit_resolution', 'POST', json=dict(rid=str(rid), proof_path=path, note=remark))
    except HTTPException:
        try:
            call(RES_BUCKET + path, 'DELETE')
        except HTTPException:
            pass
        raise
    return jsonify(success=True, message='Resolution submitted for administrator verification.')


if __name__ == '__main__':
    app.run(host='127.0.0.1', port=5000)
