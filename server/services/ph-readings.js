import { db } from '../db.js';
import { phStatus } from '../shared/thresholds.js';

export async function recordPhReading(poolId, ph, userId) {
  const connection = await db.getConnection();

  try {
    await connection.beginTransaction();

    const [pools] = userId === undefined
      ? await connection.query('SELECT id FROM pools WHERE id = ? FOR UPDATE', [poolId])
      : await connection.query('SELECT id FROM pools WHERE id = ? AND user_id = ? FOR UPDATE', [poolId, userId]);

    if (pools.length === 0) {
      await connection.rollback();
      return null;
    }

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

    await connection.commit();
    return recordedAt;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}
