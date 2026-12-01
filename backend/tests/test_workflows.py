"""Integration tests use isolated SQLite, never Supabase."""
import os
os.environ.setdefault('DATABASE_URL','sqlite://')
import pytest
from app import create_app
from models import db
from api import split_cents, split_percentage_cents

@pytest.fixture
def client():
    app=create_app('sqlite://')
    app.config.update(TESTING=True)
    with app.app_context():
        db.drop_all(); db.create_all()
        yield app.test_client()
        db.session.remove(); db.drop_all()

def register(c,name):
    r=c.post('/api/auth/register',json={'email':name+'@example.com','display_name':name,'password':'password123'})
    assert r.status_code==201
    return r.json['id']

def test_rounding():
    assert split_cents(1000,[3,1,2])=={1:334,2:333,3:333}
    assert split_cents(100,[4])=={4:100}


def test_percentage_rounding():
    assert split_percentage_cents(10001,{1:6000,2:4000})=={1:6001,2:4000}
    assert split_percentage_cents(1,{1:3333,2:3333,3:3334})=={1:0,2:0,3:1}
    assert split_percentage_cents(1,{2:5000,1:5000})=={2:0,1:1}
    assert split_percentage_cents(100,{1:0,2:10000})=={1:0,2:100}


def receipt_payload(a,b):
    return {'items':[
        {'name':'Coffee','amount_cents':1000,'participant_ids':[a]},
        {'name':'Lunch','amount_cents':2000,'participant_ids':[b]},
        {'name':'Shared snack','amount_cents':1000,'participant_ids':[a,b]},
    ],'tax_cents':400,'tip_cents':800,'discount_cents':200}


def test_itemized_receipt_create_edit_balances_and_delete(client):
    a,b,h,payload=expense_household(client)
    url=f"/api/households/{h['id']}/expenses"
    payload.update(split_method='itemized',amount_cents=5000,receipt=receipt_payload(a,b))
    response=client.post(url,json=payload)
    assert response.status_code==201
    expense=response.json; eid=expense['id']
    assert expense['split_method']=='itemized' and expense['percentage_shares']==[]
    assert expense['shares']==[{'user_id':a,'share_cents':1875},{'user_id':b,'share_cents':3125}]
    assert client.get(url).json[0]['receipt']==payload['receipt']
    assert client.get(f"/api/households/{h['id']}/balances").json['debts'][0]['amount_cents']==3125
    payload['receipt']['items'][0]['participant_ids']=[b]
    assert client.put(f'{url}/{eid}',json=payload).status_code==200
    # Dropping a participant updates existing shares without a unique-key collision.
    payload['receipt']['items'][2]['participant_ids']=[b]
    payload['participant_ids']=[b]
    response=client.put(f'{url}/{eid}',json=payload)
    assert response.status_code==200 and response.json['shares']==[{'user_id':b,'share_cents':5000}]
    payload['split_method']='equal'
    assert client.put(f'{url}/{eid}',json=payload).json['receipt'] is None
    payload['split_method']='itemized'
    assert client.put(f'{url}/{eid}',json=payload).status_code==200
    assert client.delete(f'{url}/{eid}').status_code==204
    from models import ExpenseReceipt
    assert db.session.query(ExpenseReceipt).count()==0


@pytest.mark.parametrize('change',[
    {'items':[]}, {'items':[None]}, {'tax_cents':-1}, {'tip_cents':True},
    {'discount_cents':4001}, {'tax_cents':0.5},
    {'items':[{'name':'Bad','amount_cents':0,'participant_ids':[1]}]},
    {'items':[{'name':'Bad','amount_cents':5000,'participant_ids':[999]}]},
    {'items':[{'name':'Bad','amount_cents':5000,'participant_ids':[]}]},
    {'items':[{'name':'Bad','amount_cents':5000,'participant_ids':[1,1]}]},
    {'items':[{'name':'Bad','amount_cents':5000,'participant_ids':[True]}]},
    {'items':[{'name':'','amount_cents':5000,'participant_ids':[1,2]}]},
])
def test_invalid_receipts_do_not_create_expenses(client,change):
    a,b,h,payload=expense_household(client)
    payload.update(split_method='itemized',amount_cents=5000,receipt={**receipt_payload(a,b),**change})
    url=f"/api/households/{h['id']}/expenses"
    assert client.post(url,json=payload).status_code==400
    assert client.get(url).json==[]


def test_receipt_total_mismatch_and_tiny_item_rounding(client):
    a,b,h,payload=expense_household(client)
    url=f"/api/households/{h['id']}/expenses"
    payload.update(split_method='itemized',amount_cents=4999,receipt=receipt_payload(a,b))
    assert client.post(url,json=payload).status_code==400
    payload.update(amount_cents=3,receipt={'items':[{'name':'Tiny item','amount_cents':1,'participant_ids':[b,a]}],'tax_cents':1,'tip_cents':1,'discount_cents':0})
    result=client.post(url,json=payload)
    assert result.status_code==201
    assert result.json['shares']==[{'user_id':a,'share_cents':3},{'user_id':b,'share_cents':0}]


def expense_household(client):
    a=register(client,'a')
    h=client.post('/api/households',json={'name':'Apt'}).json
    client.post('/api/auth/logout')
    b=register(client,'b')
    client.post('/api/households/join',json={'invite_code':h['invite_code']})
    payload={'description':'Groceries','amount_cents':10001,'date':'2026-12-01',
             'payer_id':a,'participant_ids':[a,b],'split_method':'percentage',
             'percentage_shares':[{'user_id':a,'percentage_bps':6000},{'user_id':b,'percentage_bps':4000}]}
    return a,b,h,payload


def test_percentage_create_edit_and_balances(client):
    a,b,h,payload=expense_household(client)
    url=f"/api/households/{h['id']}/expenses"
    r=client.post(url,json=payload)
    assert r.status_code==201
    assert r.json['split_method']=='percentage'
    assert r.json['shares']==[{'user_id':a,'share_cents':6001},{'user_id':b,'share_cents':4000}]
    eid=r.json['id']
    assert client.get(url).json[0]['percentage_shares']==payload['percentage_shares']
    payload['percentage_shares'][0]['percentage_bps']=7000
    payload['percentage_shares'][1]['percentage_bps']=3000
    r=client.put(f'{url}/{eid}',json=payload)
    assert r.status_code==200
    assert [s['share_cents'] for s in r.json['shares']]==[7001,3000]
    assert client.get(f"/api/households/{h['id']}/balances").json['debts']==[{'from_user_id':b,'to_user_id':a,'amount_cents':3000}]
    payload['split_method']='equal'
    r=client.put(f'{url}/{eid}',json=payload)
    assert r.status_code==200
    assert r.json['split_method']=='equal' and r.json['percentage_shares']==[]
    assert [s['share_cents'] for s in r.json['shares']]==[5001,5000]
    payload['split_method']='percentage'
    assert client.put(f'{url}/{eid}',json=payload).status_code==200
    assert client.delete(f'{url}/{eid}').status_code==204
    assert client.get(f"/api/households/{h['id']}/balances").json['debts']==[]


@pytest.mark.parametrize('shares',[
    None,[],[{'user_id':1,'percentage_bps':10000}],
    [{'user_id':1,'percentage_bps':6000},{'user_id':2,'percentage_bps':3000}],
    [{'user_id':1,'percentage_bps':6000},{'user_id':1,'percentage_bps':4000}],
    [{'user_id':1,'percentage_bps':6000},{'user_id':999,'percentage_bps':4000}],
    [{'user_id':1,'percentage_bps':6000.0},{'user_id':2,'percentage_bps':4000}],
    [{'user_id':1,'percentage_bps':True},{'user_id':2,'percentage_bps':9999}],
    [{'user_id':1,'percentage_bps':-1},{'user_id':2,'percentage_bps':10001}],
    [None,{}],
])
def test_invalid_percentage_shares(client,shares):
    a,b,h,payload=expense_household(client)
    payload['percentage_shares']=shares
    url=f"/api/households/{h['id']}/expenses"
    assert client.post(url,json=payload).status_code==400
    assert client.get(url).json==[]


def test_partial_payments_reduce_debt_and_can_be_undone(client):
    a,b,h,payload=expense_household(client)
    hid=h['id']; payload.update(amount_cents=10000,split_method='equal')
    assert client.post(f'/api/households/{hid}/expenses',json=payload).status_code==201
    payment={'from_user_id':b,'to_user_id':a,'amount_cents':1000,'date':'2026-12-01'}
    r=client.post(f'/api/households/{hid}/settlements',json=payment)
    assert r.status_code==201
    sid=r.json['id']
    assert client.get(f'/api/households/{hid}/balances').json['debts'][0]['amount_cents']==4000
    payment['amount_cents']=4001
    assert client.post(f'/api/households/{hid}/settlements',json=payment).status_code==400
    payment['amount_cents']=4000
    assert client.post(f'/api/households/{hid}/settlements',json=payment).status_code==201
    assert client.get(f'/api/households/{hid}/balances').json['debts']==[]
    assert client.delete(f'/api/households/{hid}/settlements/{sid}').status_code==204
    assert client.get(f'/api/households/{hid}/balances').json['debts'][0]['amount_cents']==1000


def test_disputes_comments_permissions_and_resolution(client):
    a,b,h,payload=expense_household(client)
    url=f"/api/households/{h['id']}/expenses"
    eid=client.post(url,json=payload).json['id']
    dispute_url=f'{url}/{eid}/disputes'
    assert client.post(dispute_url,json={'comment':'  '}).status_code==400
    assert client.post(dispute_url,json={'comment':'x'*1001}).status_code==400
    r=client.post(dispute_url,json={'comment':'I only agreed to 30%, not 40%.'})
    assert r.status_code==201
    did=r.json['id']
    assert client.post(dispute_url,json={'comment':'Duplicate'}).status_code==409
    stored=client.get(url).json[0]['disputes'][0]
    assert stored['comment']=='I only agreed to 30%, not 40%.' and stored['resolved_at'] is None
    assert client.get(f"/api/households/{h['id']}/balances").json['debts'][0]['amount_cents']==4000
    client.post('/api/auth/logout'); outsider=register(client,'outsider')
    assert client.post(dispute_url,json={'comment':'No access'}).status_code==404
    assert client.patch(f'{dispute_url}/{did}',json={'resolved':True}).status_code==404
    other=client.post('/api/households',json={'name':'Other household'}).json
    assert client.patch(f"/api/households/{other['id']}/expenses/{eid}/disputes/{did}",json={'resolved':True}).status_code==404
    client.post('/api/households/join',json={'invite_code':h['invite_code']})
    assert client.post(dispute_url,json={'comment':'Not charged'}).status_code==403
    assert client.patch(f'{dispute_url}/{did}',json={'resolved':True}).status_code==403
    client.post('/api/auth/logout'); client.post('/api/auth/login',json={'email':'a@example.com','password':'password123'})
    assert client.post(dispute_url,json={'comment':'I paid'}).status_code==403
    assert client.patch(f'{dispute_url}/{did}',json={'resolved':False}).status_code==400
    r=client.patch(f'{dispute_url}/{did}',json={'resolved':True})
    assert r.status_code==200 and r.json['resolved_at'] and r.json['resolved_by']==a
    client.post('/api/auth/logout'); client.post('/api/auth/login',json={'email':'b@example.com','password':'password123'})
    r=client.post(dispute_url,json={'comment':'Still incorrect after discussion.'})
    assert r.status_code==201
    # The disputing roommate can also close their own dispute.
    assert client.patch(f"{dispute_url}/{r.json['id']}",json={'resolved':True}).status_code==200
    assert client.delete(f'{url}/{eid}').status_code==204
    from models import ExpenseDispute, ExpensePercentageSplit
    assert db.session.query(ExpenseDispute).count()==0
    assert db.session.query(ExpensePercentageSplit).count()==0

def test_auth_households_privacy(client):
    a=register(client,'a')
    h=client.post('/api/households',json={'name':'Apt'}).json
    assert len(h['invite_code'])==8
    client.post('/api/auth/logout')
    b=register(client,'b')
    assert client.get(f"/api/households/{h['id']}").status_code==404
    assert client.get(f"/api/households/{h['id']}/chores").status_code==404
    assert client.post('/api/households/join',json={'invite_code':h['invite_code']}).status_code==200
    assert client.get(f"/api/households/{h['id']}").status_code==200
    assert client.post('/api/households/join',json={'invite_code':h['invite_code']}).status_code==200
    assert client.post('/api/auth/login',json={'email':'a@example.com','password':'wrong'}).status_code==401
    assert client.post('/api/auth/register',json={'email':'A@example.com','display_name':'A','password':'password123'}).status_code==409

def test_expenses_settlement_and_chores(client):
    a=register(client,'a'); h=client.post('/api/households',json={'name':'Apt'}).json; hid=h['id']; code=h['invite_code']
    client.post('/api/auth/logout'); b=register(client,'b'); client.post('/api/households/join',json={'invite_code':code})
    client.post('/api/auth/logout'); c=register(client,'c'); client.post('/api/households/join',json={'invite_code':code})
    expense={'description':'Groceries','amount_cents':6000,'date':'2026-11-11','payer_id':a,'participant_ids':[a,b,c]}
    r=client.post(f'/api/households/{hid}/expenses',json=expense)
    assert r.status_code==201
    assert [s['share_cents'] for s in r.json['shares']]==[2000,2000,2000]
    balances=client.get(f'/api/households/{hid}/balances').json
    assert len(balances['debts'])==2
    client.post('/api/auth/logout'); client.post('/api/auth/login',json={'email':'b@example.com','password':'password123'})
    r=client.post(f'/api/households/{hid}/settlements',json={'from_user_id':b,'to_user_id':a,'amount_cents':2000,'date':'2026-11-12'})
    assert r.status_code==201
    assert client.get(f'/api/households/{hid}/balances').json['debts']==[{'from_user_id':c,'to_user_id':a,'amount_cents':2000}]
    r=client.post(f'/api/households/{hid}/chores',json={'title':'Trash','assignee_id':c,'due_date':'2026-11-20'})
    assert r.status_code==201
    cid=r.json['id']
    assert len(client.get(f'/api/households/{hid}/chores?status=open').json)==1
    assert client.patch(f'/api/households/{hid}/chores/{cid}',json={'completed':True}).status_code==200
    assert len(client.get(f'/api/households/{hid}/chores?status=done').json)==1
    assert client.patch(f'/api/households/{hid}/chores/{cid}',json={'completed':False}).status_code==200
    assert client.post(f'/api/households/{hid}/chores',json={'title':'Bad','assignee_id':999,'due_date':'2026-11-20'}).status_code==400
