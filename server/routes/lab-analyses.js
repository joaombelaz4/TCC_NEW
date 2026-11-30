import { Router } from 'express';
import { db } from '../db.js';
import { requireAuth } from '../middleware/auth.js';
import { phClassifications } from '../shared/ph-classification.js';
import { labIntervalSeconds } from '../shared/lab-interval.js';
import { expireStaleLabRuns } from '../services/lab-acquisition.js';
import { validateLabAnalysis } from '../utils/validate.js';

export const labAnalysesRouter = Router();

labAnalysesRouter.use(requireAuth);

const classificationKeys = new Set(phClassifications.map(classification => classification.key));

function mapRun(row) {
  const classification = phClassifications.find(item => item.key === row.classification);
  return {
    id: row.id,
    analysisId: row.analysis_id,
    analysisName: row.analysis_name,
    sampleIdentifier: row.sample_identifier,
    ph: row.ph === null ? null : Number(row.ph),
    classification: row.classification,
    classificationLabel: classification?.label ?? null,
    color: row.color,
    measuredAt: row.measured_at,
    requestedAt: row.requested_at,
    processedAt: row.processed_at,
    source: row.source,
    status: row.status,
    errorMessage: row.error_message,
  };
}

function validId(value) {
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

async function lockAcquisition(connection) {
  const [rows] = await connection.query(
    'SELECT id FROM lab_acquisition_state WHERE id = 1 FOR UPDATE',
  );
  return rows.length > 0;
}

labAnalysesRouter.get('/', async (req, res) => {
  try {
    const [rows] = await db.query(
      `SELECT analyses.*,
              latest.id AS latest_run_id,
              latest.ph AS latest_ph,
              latest.classification AS latest_classification,
              latest.color AS latest_color,
              latest.measured_at AS latest_measured_at,
              latest.source AS latest_source,
              latest.status AS latest_run_status
       FROM lab_analyses AS analyses
       LEFT JOIN lab_analysis_runs AS latest
         ON latest.id = (
           SELECT runs.id FROM lab_analysis_runs AS runs
           WHERE runs.analysis_id = analyses.id
           ORDER BY runs.id DESC LIMIT 1
         )
       WHERE analyses.user_id = ?
       ORDER BY analyses.created_at DESC, analyses.id DESC`,
      [req.userId],
    );
    const [busyRows] = await db.query(
      "SELECT EXISTS(SELECT 1 FROM lab_analysis_runs WHERE status = 'pending') AS device_busy",
    );

    res.json({
      analyses: rows.map(row => {
        const classification = phClassifications.find(item => item.key === row.latest_classification);
        return {
          id: row.id,
          name: row.name,
          sampleIdentifier: row.sample_identifier,
          intervalValue: row.interval_value,
          intervalUnit: row.interval_unit,
          autoEnabled: Boolean(row.auto_enabled),
          status: row.status,
          createdAt: row.created_at,
          nextRunAt: row.next_run_at,
          lastRunAt: row.last_run_at,
          latestRun: row.latest_run_id === null ? null : {
            id: row.latest_run_id,
            ph: row.latest_ph === null ? null : Number(row.latest_ph),
            classification: row.latest_classification,
            classificationLabel: classification?.label ?? null,
            color: row.latest_color,
            measuredAt: row.latest_measured_at,
            source: row.latest_source,
            status: row.latest_run_status,
          },
        };
      }),
      deviceBusy: Boolean(busyRows[0]?.device_busy),
      classifications: phClassifications,
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Falha ao carregar as análises laboratoriais.' });
  }
});

labAnalysesRouter.get('/history', async (req, res) => {
  const classification = req.query.classification;
  if (classification && classification !== 'all' && !classificationKeys.has(classification)) {
    return res.status(400).json({ error: 'Filtro de classificação inválido.' });
  }

  try {
    const filterClause = classification && classification !== 'all' ? 'AND runs.classification = ?' : '';
    const params = classification && classification !== 'all'
      ? [req.userId, classification]
      : [req.userId];
    const [rows] = await db.query(
      `SELECT runs.*, analyses.name AS analysis_name, analyses.sample_identifier
       FROM lab_analysis_runs AS runs
       JOIN lab_analyses AS analyses ON analyses.id = runs.analysis_id
       WHERE analyses.user_id = ? ${filterClause}
       ORDER BY COALESCE(runs.measured_at, runs.requested_at) DESC, runs.id DESC
       LIMIT 1000`,
      params,
    );
    res.json(rows.map(mapRun));
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Falha ao carregar o histórico laboratorial.' });
  }
});

labAnalysesRouter.post('/', async (req, res) => {
  const errors = validateLabAnalysis(req.body);
  if (errors.length) return res.status(400).json({ errors });

  const { name, sampleIdentifier, intervalValue, intervalUnit, autoEnabled } = req.body;
  const intervalSeconds = labIntervalSeconds(intervalValue, intervalUnit);
  let connection;
  try {
    connection = await db.getConnection();
    await connection.beginTransaction();
    if (!await lockAcquisition(connection)) {
      await connection.rollback();
      return res.status(503).json({ error: 'A aquisição laboratorial não foi inicializada. Aplique a migração 003.' });
    }

    const [result] = await connection.query(
      `INSERT INTO lab_analyses
       (user_id, name, sample_identifier, interval_value, interval_unit, interval_seconds,
        auto_enabled, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        req.userId,
        name.trim(),
        sampleIdentifier.trim(),
        intervalValue,
        intervalUnit,
        intervalSeconds,
        autoEnabled,
        autoEnabled ? 'active' : 'paused',
      ],
    );
    if (autoEnabled) {
      await connection.query(
        'UPDATE lab_analyses SET next_run_at = DATE_ADD(NOW(), INTERVAL ? SECOND) WHERE id = ?',
        [intervalSeconds, result.insertId],
      );
    }
    await connection.commit();
    res.status(201).json({ id: result.insertId });
  } catch (error) {
    if (connection) await connection.rollback();
    console.error(error);
    res.status(500).json({ error: 'Falha ao criar a análise laboratorial.' });
  } finally {
    connection?.release();
  }
});

labAnalysesRouter.put('/:id', async (req, res) => {
  const id = validId(req.params.id);
  if (!id) return res.status(400).json({ error: 'Identificador de análise inválido.' });

  const errors = validateLabAnalysis(req.body);
  if (errors.length) return res.status(400).json({ errors });

  const { name, sampleIdentifier, intervalValue, intervalUnit, autoEnabled } = req.body;
  const intervalSeconds = labIntervalSeconds(intervalValue, intervalUnit);
  let connection;
  try {
    connection = await db.getConnection();
    await connection.beginTransaction();
    if (!await lockAcquisition(connection)) {
      await connection.rollback();
      return res.status(503).json({ error: 'A aquisição laboratorial não foi inicializada. Aplique a migração 003.' });
    }

    const [analyses] = await connection.query(
      'SELECT id FROM lab_analyses WHERE id = ? AND user_id = ? FOR UPDATE',
      [id, req.userId],
    );
    if (analyses.length === 0) {
      await connection.rollback();
      return res.status(404).json({ error: 'Análise não encontrada.' });
    }

    await connection.query(
      `UPDATE lab_analyses
       SET name = ?, sample_identifier = ?, interval_value = ?, interval_unit = ?,
           interval_seconds = ?, auto_enabled = ?, status = ?,
           next_run_at = IF(? = 1, DATE_ADD(NOW(), INTERVAL ? SECOND), NULL)
       WHERE id = ? AND user_id = ?`,
      [
        name.trim(),
        sampleIdentifier.trim(),
        intervalValue,
        intervalUnit,
        intervalSeconds,
        autoEnabled,
        autoEnabled ? 'active' : 'paused',
        autoEnabled,
        intervalSeconds,
        id,
        req.userId,
      ],
    );
    await connection.commit();
    res.json({ id });
  } catch (error) {
    if (connection) await connection.rollback();
    console.error(error);
    res.status(500).json({ error: 'Falha ao atualizar a análise laboratorial.' });
  } finally {
    connection?.release();
  }
});

labAnalysesRouter.get('/:id/runs', async (req, res) => {
  const id = validId(req.params.id);
  if (!id) return res.status(400).json({ error: 'Identificador de análise inválido.' });

  try {
    const [analyses] = await db.query(
      'SELECT id FROM lab_analyses WHERE id = ? AND user_id = ?',
      [id, req.userId],
    );
    if (analyses.length === 0) return res.status(404).json({ error: 'Análise não encontrada.' });

    const [rows] = await db.query(
      `SELECT runs.*, analyses.name AS analysis_name, analyses.sample_identifier
       FROM lab_analysis_runs AS runs
       JOIN lab_analyses AS analyses ON analyses.id = runs.analysis_id
       WHERE runs.analysis_id = ? AND analyses.user_id = ?
       ORDER BY COALESCE(runs.measured_at, runs.requested_at) DESC, runs.id DESC
       LIMIT 1000`,
      [id, req.userId],
    );
    res.json(rows.map(mapRun));
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Falha ao carregar os resultados da análise.' });
  }
});

labAnalysesRouter.post('/:id/runs', async (req, res) => {
  const id = validId(req.params.id);
  if (!id) return res.status(400).json({ error: 'Identificador de análise inválido.' });

  let connection;
  try {
    connection = await db.getConnection();
    await connection.beginTransaction();
    if (!await lockAcquisition(connection)) {
      await connection.rollback();
      return res.status(503).json({ error: 'A aquisição laboratorial não foi inicializada. Aplique a migração 003.' });
    }
    await expireStaleLabRuns(connection);

    const [analyses] = await connection.query(
      'SELECT id FROM lab_analyses WHERE id = ? AND user_id = ? FOR UPDATE',
      [id, req.userId],
    );
    if (analyses.length === 0) {
      await connection.rollback();
      return res.status(404).json({ error: 'Análise não encontrada.' });
    }

    const [pendingRuns] = await connection.query(
      "SELECT id FROM lab_analysis_runs WHERE status = 'pending' LIMIT 1",
    );
    if (pendingRuns.length > 0) {
      await connection.rollback();
      return res.status(409).json({ error: 'O pHmetro já está aguardando uma leitura de outra execução.' });
    }

    const [result] = await connection.query(
      "INSERT INTO lab_analysis_runs (analysis_id, source, status) VALUES (?, 'manual', 'pending')",
      [id],
    );
    await connection.commit();
    res.status(202).json({ id: result.insertId, status: 'pending', source: 'manual' });
  } catch (error) {
    if (connection) await connection.rollback();
    console.error(error);
    res.status(500).json({ error: 'Falha ao solicitar uma análise laboratorial.' });
  } finally {
    connection?.release();
  }
});
