import test from 'node:test';
import assert from 'node:assert/strict';
import { labIntervalSeconds } from './lab-interval.js';

test('converts supported interval units into seconds', () => {
  assert.equal(labIntervalSeconds(15, 'seconds'), 15);
  assert.equal(labIntervalSeconds(2, 'minutes'), 120);
  assert.equal(labIntervalSeconds(3, 'hours'), 10800);
  assert.equal(labIntervalSeconds(1, 'days'), 86400);
});

test('rejects invalid intervals and values longer than one year', () => {
  assert.throws(() => labIntervalSeconds(0, 'minutes'), RangeError);
  assert.throws(() => labIntervalSeconds(1.5, 'hours'), RangeError);
  assert.throws(() => labIntervalSeconds(366, 'days'), RangeError);
  assert.throws(() => labIntervalSeconds(1, 'weeks'), RangeError);
});
