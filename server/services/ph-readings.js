import { db } from '../db.js';
import { phStatus } from '../shared/thresholds.js';
import { capturePendingLabAnalysis, expireStaleLabRuns } from './lab-acquisition.js';

async function insertPhReading(connection, poolId, ph, userId) {
  const [pools] = userId === undefined
    ? await connection.query('SELECT id FROM pools WHERE id = ? FOR UPDATE', [poolId])
    : await connection.query('SELECT id FROM pools WHERE id = ? AND user_id = ? FOR UPDATE', [poolId, userId]);

  if (pools.length === 0) return null;

  const status = phStatus(ph);
  const recordedAt = new Date();

  await connection.query(
    'INSERT INTO pool_history (pool_id, recorded_at, ph, cl, status) VALUES (?, ?, ?, NULL, ?)',
    [poolId, recordedAt, ph, status],
  );
  await connection.query(
    `UPDATE pools
      SET current_ph = ?, current_cl = NULL, temp = NULL, last_reading_at = ?, readings = readings + 1
     WHERE id = ?`,
    [ph, recordedAt, poolId],
  );

  if (status !== 'ok') {
    const [recentAlerts] = await connection.query(
      `SELECT id FROM pool_alerts
       WHERE pool_id = ? AND type = ? AND occurred_at >= DATE_SUB(NOW(), INTERVAL 30 MINUTE)
       LIMIT 1`,
      [poolId, status],
    );

    if (recentAlerts.length === 0) {
      await connection.query(
        'INSERT INTO pool_alerts (pool_id, type, title, msg, occurred_at) VALUES (?, ?, ?, ?, ?)',
        [poolId, status, status === 'danger' ? 'pH fora da faixa segura' : 'pH próximo do limite', `pH ${ph.toFixed(2)}`, recordedAt],
      );
    }
  }

  return recordedAt;
}

async function inTransaction(action) {
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const result = await action(connection);
    if (result === null) {
      await connection.rollback();
      return null;
    }
    await connection.commit();
    return result;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

export async function recordPhReading(poolId, ph, userId) {
  return inTransaction(connection => insertPhReading(connection, poolId, ph, userId));
}

export async function recordDevicePhReading(ph) {
  return inTransaction(async (connection) => {
    const [rows] = await connection.query(
      'SELECT pool_id FROM esp32_device_state WHERE id = 1 FOR UPDATE',
    );
    const poolId = rows[0]?.pool_id;
    const poolRecordedAt = poolId == null ? null : await insertPhReading(connection, poolId, ph);

    const [acquisitionState] = await connection.query(
      'SELECT id FROM lab_acquisition_state WHERE id = 1 FOR UPDATE',
    );
    if (acquisitionState.length === 0) {
      throw new Error('A tabela de aquisição laboratorial não foi inicializada; aplique a migração 003.');
    }

    await expireStaleLabRuns(connection);
    const labRun = await capturePendingLabAnalysis(connection, ph);
    if (!poolRecordedAt && !labRun) return null;
    return { poolRecordedAt, labRun };
  });
}
