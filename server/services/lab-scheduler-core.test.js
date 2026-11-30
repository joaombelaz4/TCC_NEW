import test from 'node:test';
import assert from 'node:assert/strict';
import { queueOneDueLabRun } from './lab-scheduler-core.js';

function createFakeStore(analyses) {
  const runs = [];
  return {
    runs,
    async hasPendingRun() {
      return runs.some(run => run.status === 'pending');
    },
    async lockNextDueAnalysis() {
      return analyses
        .filter(analysis => analysis.status === 'active' && analysis.nextRunAt <= Date.now())
        .sort((a, b) => a.nextRunAt - b.nextRunAt || a.id - b.id)[0] ?? null;
    },
    async createPendingRun(analysisId) {
      runs.push({ analysisId, status: 'pending', source: 'automatic' });
    },
    async advanceNextRun(analysisId, intervalSeconds) {
      const analysis = analyses.find(item => item.id === analysisId);
      analysis.nextRunAt = Date.now() + intervalSeconds * 1000;
    },
  };
}

test('queues only one due run at a time and preserves analysis ownership of each run', async () => {
  const store = createFakeStore([
    { id: 21, status: 'active', nextRunAt: Date.now() - 5000, interval_seconds: 60 },
    { id: 22, status: 'active', nextRunAt: Date.now() - 1000, interval_seconds: 120 },
    { id: 23, status: 'paused', nextRunAt: Date.now() - 10000, interval_seconds: 30 },
  ]);

  assert.equal(await queueOneDueLabRun(store), true);
  assert.deepEqual(store.runs.map(run => run.analysisId), [21]);
  assert.equal(await queueOneDueLabRun(store), false);

  store.runs[0].status = 'completed';
  assert.equal(await queueOneDueLabRun(store), true);
  assert.deepEqual(store.runs.map(run => run.analysisId), [21, 22]);
});

test('does not queue work when no analysis is due', async () => {
  const store = createFakeStore([
    { id: 1, status: 'active', nextRunAt: Date.now() + 60000, interval_seconds: 60 },
  ]);
  assert.equal(await queueOneDueLabRun(store), false);
  assert.equal(store.runs.length, 0);
});
