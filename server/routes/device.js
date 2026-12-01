import { timingSafeEqual } from 'node:crypto';
import { Router } from 'express';
import { config } from '../config.js';
import { recordDevicePhReading } from '../services/ph-readings.js';
import { validatePhReading } from '../utils/validate.js';

export const deviceRouter = Router();

function hasValidDeviceKey(providedKey) {
  if (typeof providedKey !== 'string' || !config.esp32.deviceKey) return false;

  const provided = Buffer.from(providedKey);
  const expected = Buffer.from(config.esp32.deviceKey);
  return provided.length === expected.length && timingSafeEqual(provided, expected);
}

deviceRouter.post('/readings/ph', async (req, res) => {
  const { deviceKey } = config.esp32;
  if (!deviceKey) {
    return res.status(503).json({ error: 'A chave do ESP32 ainda não foi configurada no servidor.' });
  }

  if (!hasValidDeviceKey(req.get('X-Device-Key'))) {
    return res.status(401).json({ error: 'Credencial do dispositivo inválida.' });
  }

  const errors = validatePhReading(req.body);
  if (errors.length) return res.status(400).json({ errors });

  try {
    const recorded = await recordDevicePhReading(req.body.ph);
    if (!recorded) {
      return res.status(503).json({ error: 'Nenhuma piscina está associada ao ESP32 e não há análise aguardando leitura.' });
    }

    res.status(201).json({
      message: 'Leitura de pH registrada.',
      recordedAt: recorded.poolRecordedAt ?? recorded.labRun?.measuredAt,
      labAnalysisRun: recorded.labRun,
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Falha ao registrar a leitura do ESP32.' });
  }
});
