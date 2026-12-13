"""Local Civic Lens web server using the same Supabase project as Expo."""
import csv
import io
import os
from collections import Counter
from html import escape
from pathlib import Path
from urllib.parse import quote
from uuid import uuid4

import requests
from flask import Flask, abort, g, jsonify, redirect, request, Response
from werkzeug.exceptions import HTTPException

try:
    from dotenv import load_dotenv
    load_dotenv(Path(__file__).resolve().parents[1] / '.env')
except ImportError:
    pass

app = Flask(__name__, static_folder=str(Path(__file__).resolve().parents[1]/'admin_dashboard'), static_url_path='')
app.config['MAX_CONTENT_LENGTH'] = 11*1024*1024
URL = os.environ['SUPABASE_URL'].rstrip('/')
KEY = os.environ['SUPABASE_PUBLISHABLE_KEY']
if not URL.startswith('https://') or not KEY.startswith('sb_publishable_'):
    raise ValueError('Use your Supabase project HTTPS URL and publishable key.')
CATS = ['Road damage','Garbage','Water supply','Streetlights','Drainage','Public safety','Other']
STATES = ['submitted','under_review','in_progress','resolved','rejected']
BUCKET = 'storage/v1/object/civic-reports/'
ADMIN = '/api/admin'
CIT = '/api/citizen'


def clean(value):
    return escape(str(value or ''))


def label(status):
    return status.replace('_',' ').title() if status in STATES else ''


@app.errorhandler(HTTPException)
def error(exc):
    return jsonify(success=False,message=exc.description),exc.code


def call(path, method='GET', **kw):
    headers = {'apikey':KEY, **kw.pop('headers',{})}
    if g.token:
        headers['Authorization'] = 'Bearer '+g.token
    try:
        res = requests.request(method, URL+'/'+path, headers=headers, timeout=20, **kw)
    except requests.RequestException:
        abort(502,'Unable to reach Supabase.')
    if not res.ok:
        if path.startswith('auth/v1/token'):
            abort(401,'Check your email, password and email confirmation.')
        if res.status_code==401:
            abort(401,'Session expired. Please sign in again.')
        app.logger.warning('Supabase %s returned %s',path.split('?')[0],res.status_code)
        abort(res.status_code,'Supabase rejected the request. Check permissions, input and database setup.')
    if kw.get('stream'):
        return res
    return res.json() if res.content else None


def rows(table, **params):
    result = []
    while True:
        page = call('rest/v1/'+table,params=dict(params,limit=250,offset=len(result)))
        result.extend(page)
        if len(page)<250:
            return result


def staff():
    return bool(rows('civic_admins',user_id='eq.'+g.user['id']))


@app.before_request
def protect():
    if not request.path.startswith('/api/'):
        return
    if request.method=='POST' and request.headers.get('Origin',request.host_url.rstrip('/'))!=request.host_url.rstrip('/'):
        abort(403)
    g.token = None
    if request.path in (ADMIN+'/login',CIT+'/login',CIT+'/register'):
        return
    g.token = request.cookies.get('civic')
    if request.path==ADMIN+'/categories' and not g.token:
        return
    if not g.token:
        abort(401)
    g.user = call('auth/v1/user')
    if request.path.startswith(ADMIN+'/') and request.path!=ADMIN+'/categories' and not staff():
        abort(403)


@app.after_request
def private(res):
    res.headers['Cache-Control']='no-store'
    res.headers['X-Content-Type-Options']='nosniff'
    return res


@app.get('/')
@app.get('/admin')
@app.get('/citizen')
def home():
    return redirect('/citizen-login.html' if request.path=='/citizen' else '/login.html')


def profile(admin):
    u=g.user
    return dict(user_id=u['id'],email=clean(u.get('email')),role='admin' if admin else 'citizen',
                name=clean(u.get('user_metadata',{}).get('full_name') or u.get('email') or 'Citizen'),
                phone=clean(u.get('user_metadata',{}).get('phone')))


@app.post(ADMIN+'/login')
@app.post(CIT+'/login')
@app.post(CIT+'/register')
@app.post(ADMIN+'/citizens')
def login():
    d=request.get_json()
    creds=dict(email=d.get('email','').strip(),password=d.get('password',''))
    if not all(creds.values()):
        abort(400,'Enter email and password.')
    if request.path.endswith(('/register','/citizens')):
        g.token=None
        result=call('auth/v1/signup','POST',json=dict(creds,data=dict(full_name=d.get('name'),phone=d.get('phone'))))
        if request.path.endswith('/citizens'):
            return jsonify(success=True,message='Signup requested. Ask the citizen to check their email.')
        if not result.get('access_token'):
            return jsonify(success=False,message='Check your email to confirm registration, then sign in.')
    else:
        result=call('auth/v1/token?grant_type=password','POST',json=creds)
    g.token=result['access_token']
    g.user=result['user']
    admin=request.path==ADMIN+'/login'
    if admin and not staff():
        abort(403,'This account does not have administrator access.')
    response=jsonify(success=True,user=profile(admin))
    response.set_cookie('civic',g.token,httponly=True,secure=request.is_secure,samesite='Lax',path='/api')
    return response


@app.get(ADMIN+'/me')
def me():
    return jsonify(success=True,authenticated=True,user=profile(True))


@app.post(ADMIN+'/logout')
@app.post(CIT+'/logout')
def logout():
    res=jsonify(success=True)
    res.delete_cookie('civic',path='/api')
    return res


@app.get(ADMIN+'/categories')
def categories():
    counts=Counter()
    if g.token and staff():
        counts.update(r['category'] for r in rows('civic_reports',select='category',order='id'))
    return jsonify(success=True,categories=[dict(category_id=i,category_name=v,complaint_count=counts[v])
                                          for i,v in enumerate(CATS,1)])


@app.post(CIT+'/complaints')
def submit():
    f=request.form
    i=f.get('category_id',type=int)
    if not i or not 1<=i<=len(CATS):
        abort(400,'Choose a category.')
    data=dict(user_id=g.user['id'],category=CATS[i-1],description=f.get('description','').strip(),
              address=f.get('address',''),severity='medium')
    for key in ['latitude','longitude']:
        data[key]=f.get(key,type=float)
    image=request.files.get('image')
    if image:
        ext={'image/jpeg':'jpg','image/png':'png','image/webp':'webp'}.get(image.mimetype)
        if not ext:
            abort(400,'Use JPEG, PNG or WebP.')
        path=g.user['id']+'/'+uuid4().hex+'.'+ext
        call(BUCKET+path,'POST',data=image.read(),headers={'Content-Type':image.mimetype})
        data['image_path']=path
    elif not data['description']:
        abort(400,'Enter a description or attach a photo.')
    result=call('rest/v1/civic_reports','POST',json=data,headers={'Prefer':'return=representation'})
    return jsonify(success=True,complaint_id=result[0]['id'])


def people():
    return {p['user_id']:{k:clean(v) for k,v in p.items()} for p in rows('rpc/civic_people',order='user_id')}


def reports(admin=True,**filters):
    if not admin:
        filters['user_id']='eq.'+g.user['id']
    users=people() if admin else {}
    data=rows('civic_reports',select='*,civic_report_images(image_path,sort_order)',order='created_at.desc,id',**filters)
    out=[]
    for r in data:
        p=users.get(r['user_id'],{})
        raw_cat=r['category'] or 'Other'
        cat='Streetlights' if raw_cat=='Streetlight' else raw_cat
        out.append(dict(complaint_id=r['id'],user_id=r['user_id'],status=label(r['status']),
            address=clean(r['address']) or 'GPS location',category_name=clean(cat),category_icon='fa-tag',
            category_id=CATS.index(cat)+1 if cat in CATS else 7,created_at=r['created_at'],
            citizen_name=p.get('name','Citizen'),citizen_email=p.get('email',''),citizen_phone=p.get('phone',''),
            description=clean(r['description']) or 'Photo report',latitude=r['latitude'],longitude=r['longitude'],
            image_path='api/photo/'+r['id'] if r['civic_report_images'] or r['image_path'] else None))
    return out


@app.get('/api/photo/<uuid:rid>')
def photo(rid):
    found=rows('civic_reports',id='eq.'+str(rid),select='user_id,image_path,civic_report_images(image_path,sort_order)')
    if not found:
        abort(404)
    r=found[0]
    pics=sorted(r['civic_report_images'],key=lambda x:x['sort_order'])
    path=pics[0]['image_path'] if pics else r['image_path']
    if not path or not path.startswith(r['user_id']+'/') or '..' in path:
        abort(404)
    img=call(BUCKET+quote(path),stream=True)
    mime=img.headers.get('Content-Type','').split(';')[0]
    if mime not in ('image/jpeg','image/png','image/webp'):
        abort(415)
    return Response(img.content,mimetype=mime)


@app.get(CIT+'/complaints/user/<uuid:uid>')
def mine(uid):
    if str(uid)!=g.user['id']:
        abort(403)
    return jsonify(success=True,complaints=reports(False))


def events(**params):
    return [dict(complaint_id=e['report_id'],old_status=label(e['old_status']),new_status=label(e['new_status']),
                 admin_remark=clean(e['admin_remark']),updated_at=e['updated_at'],
                 admin_name='Admin' if e['old_status'] else 'Citizen',updated_by_name='Admin' if e['old_status'] else 'Citizen')
            for e in rows('civic_events',order='id',**params)]


@app.get(CIT+'/complaints/<uuid:rid>/track')
@app.get(ADMIN+'/complaints/<uuid:rid>')
@app.get(ADMIN+'/complaints/<uuid:rid>/history')
def detail(rid):
    result=reports(request.path.startswith(ADMIN),id='eq.'+str(rid))
    if not result:
        abort(404)
    history=events(report_id='eq.'+str(rid))
    return jsonify(success=True,complaint=result[0],history=history,timeline=history)


@app.post(ADMIN+'/complaints/<uuid:rid>/status')
def change(rid):
    d=request.get_json()
    status=d.get('status','').lower().replace(' ','_')
    if status not in STATES:
        abort(400)
    call('rest/v1/rpc/civic_change','POST',json=dict(rid=str(rid),next_status=status,note=d.get('remark','')))
    return jsonify(success=True)


@app.get(ADMIN+'/complaints')
@app.get(ADMIN+'/complaints/locations')
@app.get(ADMIN+'/dashboard/recent-complaints')
def listing():
    data=reports()
    for field in ('status','category_id'):
        val=request.args.get(field)
        if val and val!='all':
            data=[r for r in data if str(r[field])==val]
    term=request.args.get('search','').lower()
    data=[r for r in data if term in str(r).lower()]
    if request.args.get('sort')=='oldest':
        data.reverse()
    return jsonify(success=True,complaints=data[:5] if 'recent-' in request.path else data,
                   locations=[r for r in data if None not in (r['latitude'],r['longitude'])])


@app.get(ADMIN+'/dashboard/activity')
def activity():
    return jsonify(success=True,activities=events()[-10:][::-1])


@app.get(ADMIN+'/citizens')
@app.get(ADMIN+'/citizens/<uuid:uid>')
def citizens(uid=None):
    users=people()
    data=reports()
    for key,p in users.items():
        items=[r for r in data if r['user_id']==key]
        p.update(total_complaints=len(items),resolved_complaints=sum(r['status']=='Resolved' for r in items))
    if uid:
        if str(uid) not in users:
            abort(404)
        return jsonify(success=True,citizen=users[str(uid)],complaints=[r for r in data if r['user_id']==str(uid)])
    term=request.args.get('search','').lower()
    return jsonify(success=True,citizens=[p for p in users.values() if term in str(p).lower()])


@app.get(ADMIN+'/dashboard/stats')
@app.get(ADMIN+'/dashboard/charts')
@app.get(ADMIN+'/reports/stats')
def stats():
    data=rows('civic_reports',select='category,status,created_at',order='id')
    cnt=Counter(r['status'] for r in data)
    cats=Counter(clean(r['category']) or 'Other' for r in data)
    months=Counter(r['created_at'][:7] for r in data)
    category=[dict(category_name=k,count=v) for k,v in cats.items()]
    status=[dict(status=label(k),count=cnt[k]) for k in STATES]
    n=len(data)
    summary=dict(total=n,pending=n-cnt['resolved']-cnt['rejected'],resolution_rate=round(100*cnt['resolved']/max(n,1),1),
                 **{k:cnt[k] for k in STATES})
    return jsonify(success=True,stats=summary,summary=summary,category_chart=category,status_chart=status,
                   category_stats=category,status_stats=status,monthly_trends=[dict(month_period=k,count=months[k]) for k in sorted(months)])


@app.get(ADMIN+'/reports/export-csv')
def export():
    buf=io.StringIO()
    writer=csv.writer(buf)
    keys=['complaint_id','category_name','description','address','status','created_at']
    writer.writerow(keys)
    for r in reports():
        writer.writerow([("'" if str(r[k]).lstrip().startswith(('=','+','-','@')) else '')+str(r[k]) for k in keys])
    return Response(buf.getvalue(),mimetype='text/csv',headers={'Content-Disposition':'attachment; filename=civic.csv'})


if __name__=='__main__':
    app.run(host='127.0.0.1',port=5000)
