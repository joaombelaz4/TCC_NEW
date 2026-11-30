export async function queueOneDueLabRun(store) {
  if (await store.hasPendingRun()) return false;

  const analysis = await store.lockNextDueAnalysis();
  if (!analysis) return false;

  await store.createPendingRun(analysis.id);
  await store.advanceNextRun(analysis.id, analysis.interval_seconds);
  return true;
}
