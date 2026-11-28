import { timingSafeEqual } from 'node:crypto';
import { Router } from 'express';
import { config } from '../config.js';
import { recordPhReading } from '../services/ph-readings.js';
import { validatePhReading } from '../utils/validate.js';

export const deviceRouter = Router();

function hasValidDeviceKey(providedKey) {
  if (typeof providedKey !== 'string' || !config.esp32.deviceKey) return false;

  const provided = Buffer.from(providedKey);
  const expected = Buffer.from(config.esp32.deviceKey);
  return provided.length === expected.length && timingSafeEqual(provided, expected);
}

deviceRouter.post('/readings/ph', async (req, res) => {
  const { deviceKey, poolId } = config.esp32;
  if (!deviceKey || !poolId) {
    return res.status(503).json({ error: 'A integração do ESP32 ainda não foi configurada no servidor.' });
  }

  if (!hasValidDeviceKey(req.get('X-Device-Key'))) {
    return res.status(401).json({ error: 'Credencial do dispositivo inválida.' });
  }

  const errors = validatePhReading(req.body);
  if (errors.length) return res.status(400).json({ errors });

  try {
    const recordedAt = await recordPhReading(poolId, req.body.ph);
    if (!recordedAt) {
      return res.status(404).json({ error: 'A piscina configurada para o ESP32 não foi encontrada.' });
    }

    res.status(201).json({ message: 'Leitura de pH registrada.', recordedAt });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Falha ao registrar a leitura do ESP32.' });
  }
});
