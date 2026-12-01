import test from 'node:test';
import assert from 'node:assert/strict';
import { validateLabAnalysis, validatePhReading } from './validate.js';

test('accepts a complete laboratory analysis configuration', () => {
  assert.deepEqual(validateLabAnalysis({
    name: 'Análise 1',
    sampleIdentifier: 'Amostra A',
    intervalValue: 30,
    intervalUnit: 'minutes',
    autoEnabled: true,
  }), []);
});

test('rejects invalid analysis names, sample identifiers and schedules', () => {
  const errors = validateLabAnalysis({
    name: ' ',
    sampleIdentifier: ' ',
    intervalValue: 0,
    intervalUnit: 'weeks',
    autoEnabled: 'yes',
  });
  assert.equal(errors.length, 5);
});

test('refuses to process invalid sensor pH values', () => {
  for (const ph of [-1, 14.1, Number.NaN, '7']) {
    assert.notEqual(validatePhReading({ ph }).length, 0);
  }
});
