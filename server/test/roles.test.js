import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeRole } from '../src/roles.js';

test('existing display-name sales roles normalize to the protected sales role', () => {
  assert.equal(normalizeRole('Sales Executive'), 'sales');
  assert.equal(normalizeRole(' sales_executive '), 'sales');
  assert.equal(normalizeRole('administrator'), 'admin');
  assert.equal(normalizeRole('customer'), 'customer');
  assert.equal(normalizeRole('superuser'), null);
});
