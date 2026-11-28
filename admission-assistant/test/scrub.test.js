const test = require('node:test');
const assert = require('node:assert');
const { scrub, looksIdentifying, relative } = require('../public/scrub.js');

const REF = new Date(Date.UTC(2026, 10, 28));

test('removes ID numbers, phones and emails', () => {
  const r = scrub('ת.ז 123456789, טלפון 050-1234567, a.b@mail.com', { ref: REF });
  assert.ok(!/123456789|1234567|mail\.com/.test(r.text), r.text);
  assert.ok(r.text.includes('[טלפון]'));
});

test('removes names after triggers and from the manual blocklist', () => {
  const r = scrub('שם המטופל: ישראל ישראלי. אשתו שרה אמרה שבישראלי כואב', { blocklist: ['ישראלי', 'שרה'], ref: REF });
  assert.ok(!r.text.includes('ישראלי'), r.text);
  assert.ok(!r.text.includes('שרה'), r.text);
  assert.ok(r.text.includes('ב[שם]'), 'keeps the Hebrew prefix letter: ' + r.text);
});

test('turns dates into relative time, keeps lab values intact', () => {
  const r = scrub('אקו מתאריך 14/03/2026: EF 40%. HbA1c 8.1, Cr 1.4, NT-proBNP 4200', { ref: REF });
  assert.ok(r.text.includes('לפני 9 חודשים'), r.text);
  for (const keep of ['EF 40%', '8.1', '1.4', '4200']) assert.ok(r.text.includes(keep), keep);
});

test('hides date of birth and street address', () => {
  const r = scrub('נולד 03/05/1951, מתגורר ברחוב הרצל 12 בחולון', { ref: REF });
  assert.ok(!r.text.includes('1951') && !r.text.includes('הרצל'), r.text);
  assert.ok(r.text.includes('בחולון'));
});

test('looksIdentifying catches leftovers', () => {
  assert.ok(looksIdentifying('מספר 123456789 כאן'));
  assert.ok(!looksIdentifying('NT-proBNP 4200, סטורציה 92%'));
});

test('relative()', () => {
  assert.strictEqual(relative(REF, REF), 'היום');
  assert.strictEqual(relative(new Date(REF - 3 * 86400000), REF), 'לפני 3 ימים');
});
