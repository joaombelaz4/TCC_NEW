import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyPh } from './ph-classification.js';

test('classifies pH values across all defined chemistry boundaries', () => {
  const cases = [
    [0, 'strong_acid'],
    [3, 'strong_acid'],
    [3.01, 'acid'],
    [6, 'acid'],
    [6.8, 'acid'],
    [7, 'neutral'],
    [7.2, 'base'],
    [10, 'base'],
    [10.01, 'strong_base'],
    [14, 'strong_base'],
  ];

  for (const [ph, key] of cases) assert.equal(classifyPh(ph).key, key);
});

test('rejects non-finite, non-numeric and out-of-scale pH values', () => {
  for (const ph of [-0.01, 14.01, Number.NaN, Number.POSITIVE_INFINITY, '7']) {
    assert.throws(() => classifyPh(ph), RangeError);
  }
});
