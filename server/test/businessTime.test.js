import test from 'node:test';
import assert from 'node:assert/strict';
import { businessDayStart, businessDayEnd, businessMonthStart, parseBusinessDate } from '../src/businessTime.js';

test('business day boundaries follow Asia/Kolkata at UTC date boundaries', () => {
  const instant = new Date('2026-11-26T20:00:00.000Z');
  assert.equal(businessDayStart(instant).toISOString(), '2026-11-26T18:30:00.000Z');
  assert.equal(businessDayEnd(instant).toISOString(), '2026-11-27T18:30:00.000Z');
  assert.equal(businessMonthStart(instant).toISOString(), '2026-10-31T18:30:00.000Z');
});

test('follow-up date input is stored at Kolkata midnight and rejects impossible dates', () => {
  assert.equal(parseBusinessDate('2026-11-27').toISOString(), '2026-11-26T18:30:00.000Z');
  assert.throws(() => parseBusinessDate('2026-02-30'), /invalid/i);
  assert.throws(() => parseBusinessDate('27-11-2026'), /YYYY-MM-DD/);
  assert.equal(parseBusinessDate(null), null);
});
