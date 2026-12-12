#!/usr/bin/env python3
"""
Sample data the end-to-end tests read (docs/TESTING.md), in the working company,
through the API: a 2026 fiscal year, customers CA000001 (Yoan Kervadec) and
CA000002 (Blanche Kervadec) and three more, four products, a store and an employee
(the invoices' sales staff), five posted invoices and two drafts. For a dev database made from the setup
profiles (ca-tax, ca-accounts). Run again, it adds nothing twice.

    STEMPY_E2E_USER=... STEMPY_E2E_PASSWORD=... python3 scripts/seed-dev-data.py [company id]

The server is .env's MAIN_VITE_SERVER_URL, as for the tests. Never on a real company.
"""
import json
import os
import pathlib
import sys
import urllib.error
import urllib.request


def server_url() -> str:
    if os.environ.get('MAIN_VITE_SERVER_URL'):
        return os.environ['MAIN_VITE_SERVER_URL']
    env = pathlib.Path(__file__).resolve().parent.parent / '.env'
    for line in env.read_text().splitlines() if env.exists() else []:
        if line.startswith('MAIN_VITE_SERVER_URL='):
            return line.split('=', 1)[1].strip()
    sys.exit('No server: set MAIN_VITE_SERVER_URL or put it in .env')


B = server_url().rstrip('/')
COMPANY = int(sys.argv[1]) if len(sys.argv) > 1 else None


def _req(method, path, body=None, token=None, company=None):
    data = None if body is None else json.dumps(body).encode()
    r = urllib.request.Request(B + path, data=data, method=method)
    r.add_header('Content-Type', 'application/json')
    if token:
        r.add_header('Authorization', 'Bearer ' + token)
    if company:
        r.add_header('X-Company-Id', str(company))
    try:
        with urllib.request.urlopen(r) as res:
            raw = res.read()
            return res.status, (json.loads(raw) if raw else None)
    except urllib.error.HTTPError as e:
        raw = e.read()
        return e.code, (json.loads(raw) if raw else None)

USER, PASSWORD = os.environ.get('STEMPY_E2E_USER'), os.environ.get('STEMPY_E2E_PASSWORD')
if not USER or not PASSWORD:
    sys.exit('Set STEMPY_E2E_USER and STEMPY_E2E_PASSWORD')
_status, _login = _req('POST', '/auth/login', {'userNo': USER, 'password': PASSWORD})
if _status != 200:
    sys.exit(f"Sign-in refused: {_login.get('code') if _login else _status}")
TOKEN = _login['token']
if COMPANY is None:
    COMPANY = _login['defaultCompanyId']
if COMPANY is None or any(c['id'] == COMPANY and c.get('isSystem') for c in _login['companies']):
    sys.exit('Name a working company: python3 scripts/seed-dev-data.py <company id>')


def call(method, path, body=None, ok=(200, 201, 204)):
    s, b = _req(method, path, body, TOKEN, COMPANY)
    if s not in ok:
        raise SystemExit(f'{method} {path} -> {s} {json.dumps(b)[:800]}')
    return b


def q(path, where=None, limit=200):
    body = {'page': {'limit': limit}}
    if where:
        body['where'] = where
    return call('QUERY', path, body)['data']


def one(path, field, value):
    rows = q(path, {'field': field, 'op': 'equals', 'value': value})
    return rows[0] if rows else None


# Fiscal year 2026 (its periods open).
if not q('/gl/fiscal-years'):
    print('fiscal year', call('POST', '/gl/fiscal-years', {'startDate': '2026-01-01'})['id'])

# Customers: numbered by the CA series, so CA000001 and CA000002 first (the filter tests name them).
customers = [
    ('Yoan Kervadec', 'yoan@example.com', '12 rue des Pins', 'Montréal', 'QC', 'H2X 1Y4', 'fr'),
    ('Blanche Kervadec', 'blanche@example.com', '44 avenue du Parc', 'Québec', 'QC', 'G1R 2L3', 'fr'),
    ('Northern Builders Ltd.', 'orders@northern.example', '200 King St W', 'Toronto', 'ON', 'M5H 3T4', 'en'),
    ('Atlantic Supply Co.', 'ap@atlantic.example', '15 Water St', "St. John's", 'NL', 'A1C 1A1', 'en'),
    ('Rénovations Tremblay', 'info@tremblay.example', '8 boul. Laurier', 'Laval', 'QC', 'H7N 5B2', 'fr'),
]
ids = {}
for name, email, addr, city, prov, postal, lang in customers:
    c = one('/masterdata/customers', 'name', name)
    if not c:
        c = call('POST', '/masterdata/customers', {
            'name': name, 'email': email, 'addressLine1': addr, 'city': city, 'provinceCode': prov,
            'postalCode': postal, 'countryCode': 'CA', 'currencyId': 1, 'language': lang})
        print('customer', c['customerNo'], name)
    ids[name] = c['id']

# A product category and some products (UN: unit, M: metre, H: hour).
cat = one('/masterdata/product-categories', 'code', 'HW') or call(
    'POST', '/masterdata/product-categories', {'code': 'HW', 'description': 'Hardware'})
products = [
    ('PR0001', 'Wood screws 2 in. (box of 100)', 1, '12.99', '6.50'),
    ('PR0002', 'Cordless drill 20 V', 1, '149.00', '92.00'),
    ('PR0003', 'Copper pipe 1/2 in.', 4, '8.75', '4.10'),
    ('PR0004', 'Installation labour', 2, '85.00', None),
]
prod = {}
for no, name, uom, price, cost in products:
    p = one('/masterdata/products', 'productNo', no)
    if not p:
        body = {'productNo': no, 'name': name, 'unitOfMeasureId': uom, 'unitAmount': price,
                'currencyId': 1, 'productCategoryId': cat['id'], 'taxCategoryCode': 'STANDARD',
                'type': 'SERVICE' if cost is None else 'INVENTORY'}
        if cost:
            body['unitCost'] = cost
        p = call('POST', '/masterdata/products', body)
        print('product', no)
    prod[no] = p

def line(no, qty):
    p = prod[no]
    return {'productId': p['id'], 'description': p['name'], 'quantity': qty,
            'unitOfMeasureId': p['unitOfMeasureId'], 'unitPrice': p['unitAmount'], 'taxCategoryCode': 'STANDARD'}

# Invoices in 2026: most posted (the ledger, the trial balance, statistics), two drafts.
invoices = [
    ('Yoan Kervadec', '2026-11-03', [('PR0001', '4'), ('PR0002', '1')], True),
    ('Blanche Kervadec', '2026-11-18', [('PR0003', '12'), ('PR0004', '3')], True),
    ('Northern Builders Ltd.', '2026-12-01', [('PR0002', '5'), ('PR0001', '20')], True),
    ('Atlantic Supply Co.', '2026-12-04', [('PR0003', '40')], True),
    ('Yoan Kervadec', '2026-12-08', [('PR0004', '2'), ('PR0001', '1')], True),
    ('Rénovations Tremblay', '2026-12-09', [('PR0002', '2'), ('PR0003', '6')], False),
    ('Blanche Kervadec', '2026-12-10', [('PR0001', '3')], False),
]
# A store, and an employee working there (sales staff are employees since 2026-12-12).
store = one('/inventory/sites', 'kind', 'STORE') or call('POST', '/inventory/sites', {
    'code': 'MTL', 'name': 'Magasin Montréal', 'kind': 'STORE', 'addressLine1': '1000 rue Sherbrooke O',
    'city': 'Montréal', 'provinceCode': 'QC', 'postalCode': 'H3A 3G4', 'countryCode': 'CA'})
staff = one('/staff/employees', 'employeeNo', 'S01') or call(
    'POST', '/staff/employees', {'employeeNo': 'S01', 'name': 'Marie Tremblay', 'homeSiteId': store['id']})
for name, date, lines, post in invoices:
    found = q('/sales/invoices', {'and': [{'field': 'customerId', 'op': 'equals', 'value': ids[name]},
                                          {'field': 'invoiceDate', 'op': 'equals', 'value': date}]})
    inv = found[0] if found else call('POST', '/sales/invoices', {
        'customerId': ids[name], 'currencyId': 1, 'invoiceDate': date, 'dueDate': date,
        'salesStaffId': staff['id'], 'lines': [line(no, qty) for no, qty in lines]})
    if inv.get('salesStaffId') is None:
        inv = call('PATCH', f"/sales/invoices/{inv['id']}", {'version': inv['version'], 'salesStaffId': staff['id']})
    if post and inv['status'] == 'DRAFT':
        inv = call('POST', f"/sales/invoices/{inv['id']}/post?version={inv['version']}", {})
    print('invoice', inv.get('invoiceNo') or f"draft {inv['id']}", name, inv['status'])
