import { Router } from 'express';
import { db } from '../db.js';
import { requireAuth } from '../middleware/auth.js';

export const esp32Router = Router();

esp32Router.use(requireAuth);

esp32Router.get('/assignment', async (req, res) => {
  try {
    const [rows] = await db.query(
      `SELECT state.pool_id, pools.user_id
       FROM esp32_device_state AS state
       LEFT JOIN pools ON pools.id = state.pool_id
       WHERE state.id = 1`,
    );
    if (rows.length === 0) {
      return res.status(503).json({ error: 'A configuração do ESP32 ainda não foi inicializada no banco.' });
    }

    const { pool_id: poolId, user_id: userId } = rows[0];
    const assignedToOtherUser = poolId !== null && String(userId) !== String(req.userId);
    res.json({
      poolId: assignedToOtherUser || poolId === null ? null : poolId,
      assignedToOtherUser,
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Falha ao consultar a piscina associada ao ESP32.' });
  }
});

esp32Router.post('/assignment', async (req, res) => {
  const poolId = req.body?.poolId;
  if (!Number.isSafeInteger(poolId) || poolId < 1) {
    return res.status(400).json({ error: 'Id de piscina inválido.' });
  }

  let connection;
  try {
    connection = await db.getConnection();
    await connection.beginTransaction();
    const [state] = await connection.query(
      'SELECT id FROM esp32_device_state WHERE id = 1 FOR UPDATE',
    );
    if (state.length === 0) {
      await connection.rollback();
      return res.status(503).json({ error: 'A configuração do ESP32 ainda não foi inicializada no banco.' });
    }

    const [pools] = await connection.query(
      'SELECT id FROM pools WHERE id = ? AND user_id = ? FOR UPDATE',
      [poolId, req.userId],
    );
    if (pools.length === 0) {
      await connection.rollback();
      return res.status(404).json({ error: 'Piscina não encontrada.' });
    }

    await connection.query(
      'UPDATE esp32_device_state SET pool_id = ? WHERE id = 1',
      [poolId],
    );
    await connection.commit();
    res.json({ poolId, assignedToOtherUser: false });
  } catch (error) {
    if (connection) await connection.rollback();
    console.error(error);
    res.status(500).json({ error: 'Falha ao associar o ESP32 à piscina.' });
  } finally {
    connection?.release();
  }
});
