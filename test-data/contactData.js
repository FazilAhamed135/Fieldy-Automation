const { randomUUID, randomInt } = require('node:crypto');

function relatedData(id, revised, today) {
  const suffix = (revised ? 'B' : 'A') + id;
  const date = (offset) => {
    const d = new Date(today);
    d.setDate(d.getDate() + offset);
    return [d.getFullYear(), d.getMonth() + 1, d.getDate()]
      .map((n) => String(n).padStart(2, '0'))
      .join('-');
  };
  const site = revised ? 'QA West Campus' : 'QA East Campus';
  return {
    location: {
      'location name': 'QA Site ' + suffix,
      location: site,
      'address line 1': revised ? '202 QA Avenue' : '101 QA Road',
      'address line 2': revised ? 'Suite B' : 'Suite A',
      city: revised ? 'Austin' : 'Bengaluru',
      state: revised ? 'Texas' : 'Karnataka',
      country: revised ? 'United States' : 'India',
      'zip code': revised ? '78701' : '560001',
    },
    asset: {
      'asset name': 'QA Unit ' + suffix,
      'asset location': site,
      description: 'Synthetic QA equipment ' + suffix,
      'serial number': 'SN' + suffix,
      'model number': revised ? 'QA202' : 'QA101',
      manufacturer: revised ? 'QA West Works' : 'QA East Works',
      year: String(today.getFullYear() - (revised ? 2 : 1)),
    },
    type: 'General',
    priority: revised ? 'Medium' : 'Low',
    installed: date(revised ? -3 : -7),
    expires: date(revised ? 28 : 21),
  };
}

function dataForRun() {
  const id = randomUUID().replaceAll('-', '').slice(0, 16);
  const today = new Date();
  const initial = {
    ...relatedData(id, false, today),
    id,
    name: 'QA Contact ' + id,
    email: 'qa-' + id + '@example.test',
    tax_number: 'QA' + id.slice(0, 10),
    opening_balance: '321',
    credit: '137',
    debit: '42',
    phone: '9' + randomInt(100000000, 1000000000),
    tag: 'qa-' + id,
    file: 'qa-' + id + '.txt',
  };
  const changed = {
    ...initial,
    ...relatedData(id, true, today),
    tax_number: 'QB' + id.slice(0, 10),
    opening_balance: '413',
    phone: '8' + initial.phone.slice(1),
    tag: 'revised-' + id,
    name: 'QA Revised ' + id,
    email: 'qa-revised-' + id + '@example.test',
    credit: '163',
    debit: '51',
  };
  return { initial, changed };
}

function jobData(id, edited) {
  const date = new Date();
  date.setDate(date.getDate() + (edited ? 5 : 2));
  const day = [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map((n) => String(n).padStart(2, '0'))
    .join('-');
  const ref = (edited ? 'B' : 'A') + id;
  return {
    title: 'QA Service ' + ref,
    description: 'Inspect equipment ' + ref,
    location: edited ? '202 QA Avenue' : '101 QA Road',
    service_type_id: edited ? 'Maintenance' : 'General',
    priority_id: edited ? 'High' : 'Medium',
    business_unit_id: 'General',
    estimated_hours: edited ? '2' : '1',
    estimated_minutes: edited ? '45' : '30',
    job_value: edited ? '850' : '620',
    tag: 'service-' + ref,
    file: ref.slice(0, 10) + '.txt',
    day,
    times: edited ? ['01:00 PM', '03:45 PM'] : ['10:00 AM', '11:30 AM'],
  };
}

module.exports = { dataForRun, jobData };
