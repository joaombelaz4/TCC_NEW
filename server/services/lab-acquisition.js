import { classifyPh } from '../shared/ph-classification.js';

const STALE_RUN_TIMEOUT_MINUTES = 10;

export async function expireStaleLabRuns(connection) {
  await connection.query(
    `UPDATE lab_analysis_runs
     SET status = 'failed',
         error_message = 'Nenhuma leitura válida do ESP32 foi recebida dentro de 10 minutos.',
         processed_at = NOW()
     WHERE status = 'pending'
       AND requested_at < DATE_SUB(NOW(), INTERVAL ? MINUTE)`,
    [STALE_RUN_TIMEOUT_MINUTES],
  );
}

export async function capturePendingLabAnalysis(connection, ph) {
  const [runs] = await connection.query(
    `SELECT id, analysis_id, source
     FROM lab_analysis_runs
     WHERE status = 'pending'
     ORDER BY requested_at, id
     LIMIT 1
     FOR UPDATE`,
  );
  const run = runs[0];
  if (!run) return null;

  const measuredAt = new Date();
  let classification;
  try {
    classification = classifyPh(ph);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Falha ao classificar o pH recebido.';
    await connection.query(
      `UPDATE lab_analysis_runs
       SET status = 'failed', error_message = ?, processed_at = ?
       WHERE id = ? AND status = 'pending'`,
      [message.slice(0, 255), measuredAt, run.id],
    );
    return { id: run.id, analysisId: run.analysis_id, status: 'failed' };
  }

  const [result] = await connection.query(
    `UPDATE lab_analysis_runs
     SET ph = ?, classification = ?, color = ?, measured_at = ?, status = 'completed', processed_at = ?
     WHERE id = ? AND status = 'pending'`,
    [ph, classification.key, classification.color, measuredAt, measuredAt, run.id],
  );
  if (result.affectedRows !== 1) return null;

  await connection.query(
    'UPDATE lab_analyses SET last_run_at = ? WHERE id = ?',
    [measuredAt, run.analysis_id],
  );

  return {
    id: run.id,
    analysisId: run.analysis_id,
    ph,
    classification: classification.key,
    label: classification.label,
    color: classification.color,
    measuredAt,
    source: run.source,
    status: 'completed',
  };
}
