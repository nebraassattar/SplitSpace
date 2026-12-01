"""Validate reviewed receipt items and allocate all money using integer cents."""

MAX_CENTS = 10_000_000


def allocate(amount, weights):
    total = sum(weights.values())
    shares = {uid: amount * weight // total for uid, weight in weights.items()}
    remainder = amount - sum(shares.values())
    order = sorted(weights, key=lambda uid: (-(amount * weights[uid] % total), uid))
    for uid in order[:remainder]:
        shares[uid] += 1
    return shares


def validate_receipt(value, amount, participant_ids, members):
    if not isinstance(value, dict):
        return None, None, 'Provide the reviewed receipt items'
    rows = value.get('items')
    if not isinstance(rows, list) or not 1 <= len(rows) <= 100:
        return None, None, 'Include between 1 and 100 receipt items'
    items = []
    base = {}
    for row in rows:
        if not isinstance(row, dict):
            return None, None, 'Invalid receipt item'
        name, cost, ids = row.get('name'), row.get('amount_cents'), row.get('participant_ids')
        if not isinstance(name, str) or not 0 < len(name.strip()) <= 120:
            return None, None, 'Each item needs a name of up to 120 characters'
        if type(cost) is not int or not 0 < cost <= MAX_CENTS:
            return None, None, 'Each item needs a positive amount in cents'
        if (not isinstance(ids, list) or not ids or any(type(uid) is not int for uid in ids)
                or len(set(ids)) != len(ids) or not set(ids) <= members):
            return None, None, 'Assign every item to one or more distinct household members'
        items.append({'name': name.strip(), 'amount_cents': cost, 'participant_ids': sorted(ids)})
        for uid, share in allocate(cost, {uid: 1 for uid in ids}).items():
            base[uid] = base.get(uid, 0) + share
    if set(base) != set(participant_ids):
        return None, None, 'Expense participants must match the receipt assignments'
    extras = {key: value.get(key, 0) for key in ('tax_cents', 'tip_cents', 'discount_cents')}
    if any(type(n) is not int or not 0 <= n <= MAX_CENTS for n in extras.values()):
        return None, None, 'Tax, tip and discount must be nonnegative amounts in cents'
    subtotal = sum(base.values())
    if subtotal > MAX_CENTS or extras['discount_cents'] > subtotal:
        return None, None, 'Discount cannot exceed the item subtotal (maximum $100,000)'
    if subtotal + extras['tax_cents'] + extras['tip_cents'] - extras['discount_cents'] != amount:
        return None, None, 'Items plus tax and tip minus discounts must match the expense total'
    shares = dict(base)
    for key, sign in (('tax_cents', 1), ('tip_cents', 1), ('discount_cents', -1)):
        for uid, share in allocate(extras[key], base).items():
            shares[uid] += sign * share
    return {'items': items, **extras}, shares, None
