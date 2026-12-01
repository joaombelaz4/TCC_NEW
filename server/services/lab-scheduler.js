import { db } from '../db.js';
import { expireStaleLabRuns } from './lab-acquisition.js';
import { queueOneDueLabRun } from './lab-scheduler-core.js';

async function queueDueLabAnalysis() {
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const [state] = await connection.query(
      'SELECT id FROM lab_acquisition_state WHERE id = 1 FOR UPDATE',
    );
    if (state.length === 0) {
      throw new Error('A tabela de aquisição laboratorial não foi inicializada; aplique a migração 003.');
    }

    await expireStaleLabRuns(connection);
    await queueOneDueLabRun({
      hasPendingRun: async () => {
        const [runs] = await connection.query(
          "SELECT id FROM lab_analysis_runs WHERE status = 'pending' LIMIT 1",
        );
        return runs.length > 0;
      },
      lockNextDueAnalysis: async () => {
        const [analyses] = await connection.query(
          `SELECT id, interval_seconds
           FROM lab_analyses
           WHERE status = 'active' AND next_run_at <= NOW()
           ORDER BY next_run_at, id
           LIMIT 1
           FOR UPDATE`,
        );
        return analyses[0] ?? null;
      },
      createPendingRun: async (analysisId) => {
        await connection.query(
          "INSERT INTO lab_analysis_runs (analysis_id, source, status) VALUES (?, 'automatic', 'pending')",
          [analysisId],
        );
      },
      advanceNextRun: async (analysisId, intervalSeconds) => {
        await connection.query(
          'UPDATE lab_analyses SET next_run_at = DATE_ADD(NOW(), INTERVAL ? SECOND) WHERE id = ?',
          [intervalSeconds, analysisId],
        );
      },
    });
    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

let schedulerTimer;
let cycleRunning = false;
let retryAfter = 0;

export function startLabScheduler() {
  if (schedulerTimer) return;

  const runCycle = async () => {
    if (cycleRunning || Date.now() < retryAfter) return;
    cycleRunning = true;
    try {
      await queueDueLabAnalysis();
      retryAfter = 0;
    } catch (error) {
      console.error('Falha no agendamento de análises laboratoriais:', error);
      retryAfter = Date.now() + 30_000;
    } finally {
      cycleRunning = false;
    }
  };

  void runCycle();
  schedulerTimer = setInterval(() => { void runCycle(); }, 1000);
  schedulerTimer.unref();
}
