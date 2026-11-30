import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import EmptyState from '../components/EmptyState';
import { ApiError, api } from '../lib/api';
import type {
  LabAnalysis, LabAnalysesResponse, LabClassification, LabIntervalUnit, LabRun,
} from '../lib/types';

const units: { value: LabIntervalUnit; label: string }[] = [
  { value: 'seconds', label: 'Segundos' },
  { value: 'minutes', label: 'Minutos' },
  { value: 'hours', label: 'Horas' },
  { value: 'days', label: 'Dias' },
];

const maxIntervalValues: Record<LabIntervalUnit, number> = {
  seconds: 31536000,
  minutes: 525600,
  hours: 8760,
  days: 365,
};

const classificationFilters: { value: LabClassification | 'all'; label: string }[] = [
  { value: 'all', label: 'Todas' },
  { value: 'strong_acid', label: 'Ácidos fortes' },
  { value: 'acid', label: 'Ácidos' },
  { value: 'neutral', label: 'Neutros' },
  { value: 'base', label: 'Bases' },
  { value: 'strong_base', label: 'Bases fortes' },
];

const statusLabels = {
  pending: 'Aguardando leitura do ESP32',
  completed: 'Concluída',
  failed: 'Falhou',
} as const;

const fieldClass = 'w-full rounded-lg px-3 py-2 text-sm outline-none';
const fieldStyle = { background: 'var(--background)', border: '1px solid var(--border)', color: 'var(--foreground)' };
const primaryButtonStyle = { background: 'var(--accent)', color: '#06202a' };

function messageFromError(error: unknown, fallback: string) {
  return error instanceof ApiError ? error.message : fallback;
}

function formatDate(value: string | null) {
  return value ? new Date(value).toLocaleString('pt-BR') : '—';
}

function intervalLabel(value: number, unit: LabIntervalUnit) {
  const label = units.find(option => option.value === unit)?.label.toLowerCase() ?? unit;
  return `${value} ${label}`;
}

function StatusBadge({ run }: { run: LabRun | NonNullable<LabAnalysis['latestRun']> }) {
  const status = run.status;
  const color = status === 'completed' ? run.color ?? '#22c55e'
    : status === 'failed' ? '#ef4444' : '#f59e0b';
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium"
      style={{ color, background: `${color}18`, border: `1px solid ${color}45` }}
    >
      <span className="h-1.5 w-1.5 rounded-full" style={{ background: color }} />
      {statusLabels[status]}
    </span>
  );
}

function ChartTooltip({ active, payload }: { active?: boolean; payload?: { payload: LabRun }[] }) {
  const run = payload?.[0]?.payload;
  if (!active || !run || run.ph === null) return null;
  return (
    <div className="rounded-lg p-3 text-xs" style={{ background: 'var(--card)', border: '1px solid var(--border)', color: 'var(--foreground)' }}>
      <div>{formatDate(run.measuredAt)}</div>
      <strong style={{ color: run.color ?? 'var(--accent)' }}>pH {run.ph.toFixed(2)} · {run.classificationLabel}</strong>
    </div>
  );
}

export default function AnalisesLaboratoriais() {
  const [analyses, setAnalyses] = useState<LabAnalysis[]>([]);
  const [deviceBusy, setDeviceBusy] = useState(false);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [runs, setRuns] = useState<LabRun[]>([]);
  const [history, setHistory] = useState<LabRun[]>([]);
  const [classificationColors, setClassificationColors] = useState<Partial<Record<LabClassification, string>>>({});
  const [filter, setFilter] = useState<LabClassification | 'all'>('all');
  const [refreshKey, setRefreshKey] = useState(0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [newName, setNewName] = useState('Análise 1');
  const [newSample, setNewSample] = useState('');
  const [newInterval, setNewInterval] = useState('30');
  const [newUnit, setNewUnit] = useState<LabIntervalUnit>('minutes');
  const [newAutomatic, setNewAutomatic] = useState(false);

  const [editName, setEditName] = useState('');
  const [editSample, setEditSample] = useState('');
  const [editInterval, setEditInterval] = useState('');
  const [editUnit, setEditUnit] = useState<LabIntervalUnit>('minutes');
  const [editAutomatic, setEditAutomatic] = useState(false);

  const selectedAnalysis = analyses.find(analysis => analysis.id === selectedId) ?? null;
  const completedRuns = useMemo(
    () => runs.filter(run => run.status === 'completed' && run.ph !== null && run.measuredAt)
      .sort((a, b) => new Date(a.measuredAt!).getTime() - new Date(b.measuredAt!).getTime()),
    [runs],
  );
  const chartData = completedRuns.map(run => ({
    ...run,
    time: new Date(run.measuredAt!).toLocaleString('pt-BR', {
      day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit',
    }),
  }));
  const hasPendingRun = deviceBusy || runs.some(run => run.status === 'pending');
  const filterColor = (value: LabClassification | 'all') => value === 'all'
    ? 'var(--accent)'
    : classificationColors[value] ?? 'var(--muted-foreground)';

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const [response, historyRows] = await Promise.all([
          api.get<LabAnalysesResponse>('/lab-analyses'),
          api.get<LabRun[]>(`/lab-analyses/history?classification=${filter}`),
        ]);
        if (!active) return;
        setAnalyses(response.analyses);
        setDeviceBusy(response.deviceBusy);
        setClassificationColors(Object.fromEntries(response.classifications.map(item => [item.key, item.color])));
        setHistory(historyRows);
        setSelectedId(current => current && response.analyses.some(item => item.id === current)
          ? current
          : response.analyses[0]?.id ?? null);
        setError('');
      } catch (caught) {
        if (active) setError(messageFromError(caught, 'Não foi possível carregar as análises.'));
      } finally {
        if (active) setLoading(false);
      }
    };

    void load();
    const timer = window.setInterval(() => { void load(); }, 5000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [filter, refreshKey]);

  useEffect(() => {
    let active = true;
    if (selectedId === null) {
      setRuns([]);
      return () => { active = false; };
    }

    const loadRuns = async () => {
      try {
        const rows = await api.get<LabRun[]>(`/lab-analyses/${selectedId}/runs`);
        if (active) setRuns(rows);
      } catch (caught) {
        if (active) setError(messageFromError(caught, 'Não foi possível carregar os resultados desta análise.'));
      }
    };
    void loadRuns();
    const timer = window.setInterval(() => { void loadRuns(); }, 5000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [selectedId, refreshKey]);

  useEffect(() => {
    if (!selectedAnalysis) return;
    setEditName(selectedAnalysis.name);
    setEditSample(selectedAnalysis.sampleIdentifier);
    setEditInterval(String(selectedAnalysis.intervalValue));
    setEditUnit(selectedAnalysis.intervalUnit);
    setEditAutomatic(selectedAnalysis.autoEnabled);
  }, [selectedAnalysis?.id]);

  async function createAnalysis(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const created = await api.post<{ id: number }>('/lab-analyses', {
        name: newName,
        sampleIdentifier: newSample,
        intervalValue: Number(newInterval),
        intervalUnit: newUnit,
        autoEnabled: newAutomatic,
      });
      setSelectedId(created.id);
      setNewName(`Análise ${analyses.length + 2}`);
      setNewSample('');
      setNotice('Análise criada. Ela aguarda uma leitura real do ESP32 quando uma execução for solicitada.');
      setRefreshKey(value => value + 1);
    } catch (caught) {
      setError(messageFromError(caught, 'Não foi possível criar a análise.'));
    } finally {
      setSaving(false);
    }
  }

  async function saveAnalysis(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedAnalysis) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      await api.put(`/lab-analyses/${selectedAnalysis.id}`, {
        name: editName,
        sampleIdentifier: editSample,
        intervalValue: Number(editInterval),
        intervalUnit: editUnit,
        autoEnabled: editAutomatic,
      });
      setNotice('Configuração da análise salva.');
      setRefreshKey(value => value + 1);
    } catch (caught) {
      setError(messageFromError(caught, 'Não foi possível salvar a análise.'));
    } finally {
      setSaving(false);
    }
  }

  async function requestRun() {
    if (!selectedAnalysis) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      await api.post(`/lab-analyses/${selectedAnalysis.id}/runs`);
      setNotice('Solicitação registrada. O próximo valor válido recebido do ESP32 será associado a esta execução.');
      setRefreshKey(value => value + 1);
    } catch (caught) {
      setError(messageFromError(caught, 'Não foi possível solicitar a análise.'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6 p-4 sm:p-6 md:p-8">
      <header>
        <h2 className="text-xl font-semibold" style={{ color: 'var(--foreground)' }}>Análises laboratoriais</h2>
        <p className="mt-1 text-sm" style={{ color: 'var(--muted-foreground)' }}>
          Cada execução usa uma leitura real enviada pelo ESP32; o sistema não cria nem aceita valores de pH digitados.
        </p>
      </header>

      <div className="rounded-lg p-4 text-sm" style={{ background: 'rgba(245,158,11,0.08)', border: '1px solid rgba(245,158,11,0.28)', color: 'var(--foreground)' }}>
        Confirme que a sonda está na amostra identificada antes de iniciar uma execução. O firmware mede a solução presente na sonda e não troca fisicamente as amostras.
      </div>

      {error && <p role="alert" className="rounded-lg p-3 text-sm" style={{ background: 'rgba(239,68,68,0.1)', color: '#ef4444' }}>{error}</p>}
      {notice && <p role="status" className="rounded-lg p-3 text-sm" style={{ background: 'rgba(34,197,94,0.1)', color: '#22c55e' }}>{notice}</p>}

      <section className="grid gap-5 xl:grid-cols-[minmax(280px,0.8fr)_minmax(0,1.5fr)]">
        <div className="space-y-5">
          <form onSubmit={createAnalysis} className="space-y-3 rounded-xl p-4 sm:p-5" style={{ background: 'var(--card)', border: '1px solid var(--border)' }}>
            <h3 className="text-base font-semibold" style={{ color: 'var(--foreground)' }}>Criar nova análise</h3>
            <label className="block text-xs" style={{ color: 'var(--muted-foreground)' }}>
              Nome da análise
              <input required maxLength={100} value={newName} onChange={event => setNewName(event.target.value)} className={`${fieldClass} mt-1`} style={fieldStyle} />
            </label>
            <label className="block text-xs" style={{ color: 'var(--muted-foreground)' }}>
              Identificação da amostra
              <input required maxLength={100} value={newSample} onChange={event => setNewSample(event.target.value)} placeholder="Ex.: Amostra A" className={`${fieldClass} mt-1`} style={fieldStyle} />
            </label>
            <div className="grid grid-cols-[1fr_1.2fr] gap-2">
              <label className="block text-xs" style={{ color: 'var(--muted-foreground)' }}>
                Tempo entre análises
                <input required type="number" min="1" max={maxIntervalValues[newUnit]} step="1" value={newInterval} onChange={event => setNewInterval(event.target.value)} className={`${fieldClass} mt-1`} style={fieldStyle} />
              </label>
              <label className="block text-xs" style={{ color: 'var(--muted-foreground)' }}>
                Unidade
                <select value={newUnit} onChange={event => setNewUnit(event.target.value as LabIntervalUnit)} className={`${fieldClass} mt-1`} style={fieldStyle}>
                  {units.map(unit => <option key={unit.value} value={unit.value}>{unit.label}</option>)}
                </select>
              </label>
            </div>
            <label className="flex items-center gap-2 text-sm" style={{ color: 'var(--foreground)' }}>
              <input type="checkbox" checked={newAutomatic} onChange={event => setNewAutomatic(event.target.checked)} />
              Agendamento automático ativo
            </label>
            <button disabled={saving} className="rounded-lg px-4 py-2 text-sm font-semibold disabled:opacity-50" style={primaryButtonStyle}>
              {saving ? 'Salvando…' : 'Criar análise'}
            </button>
          </form>

          <section className="rounded-xl p-4 sm:p-5" style={{ background: 'var(--card)', border: '1px solid var(--border)' }}>
            <h3 className="mb-3 text-base font-semibold" style={{ color: 'var(--foreground)' }}>Minhas análises</h3>
            {loading ? <p className="text-sm" style={{ color: 'var(--muted-foreground)' }}>Carregando…</p>
              : analyses.length === 0 ? <EmptyState title="Nenhuma análise criada." hint="Crie uma análise para acompanhar uma amostra." />
                : <div className="space-y-2">
                  {analyses.map(analysis => (
                    <button
                      type="button"
                      key={analysis.id}
                      onClick={() => setSelectedId(analysis.id)}
                      className="w-full rounded-lg p-3 text-left"
                      style={{
                        background: selectedId === analysis.id ? 'rgba(6,182,212,0.1)' : 'var(--background)',
                        border: `1px solid ${selectedId === analysis.id ? 'var(--accent)' : 'var(--border)'}`,
                      }}
                    >
                      <span className="flex items-center justify-between gap-2">
                        <strong className="truncate text-sm" style={{ color: 'var(--foreground)' }}>{analysis.name}</strong>
                        <span className="text-xs" style={{ color: analysis.autoEnabled ? '#22c55e' : 'var(--muted-foreground)' }}>
                          {analysis.autoEnabled ? 'Automática' : 'Manual'}
                        </span>
                      </span>
                      <span className="mt-1 block truncate text-xs" style={{ color: 'var(--muted-foreground)' }}>
                        {analysis.sampleIdentifier} · a cada {intervalLabel(analysis.intervalValue, analysis.intervalUnit)}
                      </span>
                      <span className="mt-1 block text-xs" style={{ color: 'var(--muted-foreground)' }}>
                        Última: {formatDate(analysis.lastRunAt)} · Próxima: {analysis.autoEnabled ? formatDate(analysis.nextRunAt) : 'não agendada'}
                      </span>
                      <span className="mt-2 flex items-center justify-between gap-2 text-xs">
                        {analysis.latestRun
                          ? <StatusBadge run={analysis.latestRun} />
                          : <span style={{ color: 'var(--muted-foreground)' }}>Sem resultados</span>}
                        {analysis.latestRun?.ph !== null && analysis.latestRun?.ph !== undefined
                          && <strong style={{ color: analysis.latestRun.color ?? 'var(--accent)' }}>pH {analysis.latestRun.ph.toFixed(2)}</strong>}
                      </span>
                    </button>
                  ))}
                </div>}
          </section>
        </div>

        <section className="min-w-0 space-y-5 rounded-xl p-4 sm:p-5" style={{ background: 'var(--card)', border: '1px solid var(--border)' }}>
          {!selectedAnalysis ? <EmptyState title="Selecione ou crie uma análise." /> : (
            <>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 className="text-lg font-semibold" style={{ color: 'var(--foreground)' }}>{selectedAnalysis.name}</h3>
                  <p className="text-sm" style={{ color: 'var(--muted-foreground)' }}>Amostra: {selectedAnalysis.sampleIdentifier}</p>
                </div>
                <button
                  type="button"
                  onClick={() => { void requestRun(); }}
                  disabled={saving || hasPendingRun}
                  className="rounded-lg px-4 py-2 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50"
                  style={primaryButtonStyle}
                  title={hasPendingRun ? 'Aguarde a leitura ou o timeout da execução que já está pendente.' : undefined}
                >
                  {hasPendingRun ? 'Aguardando leitura do ESP32…' : 'Executar análise agora'}
                </button>
              </div>

              {deviceBusy && !runs.some(run => run.status === 'pending') && (
                <p className="text-xs" style={{ color: '#f59e0b' }}>O pHmetro está reservado para uma execução pendente. A fila é compartilhada entre as contas.</p>
              )}

              <div className="grid gap-2 text-xs sm:grid-cols-3">
                <div className="rounded-lg p-3" style={{ background: 'var(--background)' }}>
                  <span style={{ color: 'var(--muted-foreground)' }}>Agendamento</span>
                  <p className="mt-1 font-medium" style={{ color: selectedAnalysis.autoEnabled ? '#22c55e' : 'var(--foreground)' }}>
                    {selectedAnalysis.autoEnabled ? 'Ativo' : 'Pausado'}
                  </p>
                </div>
                <div className="rounded-lg p-3" style={{ background: 'var(--background)' }}>
                  <span style={{ color: 'var(--muted-foreground)' }}>Última medição</span>
                  <p className="mt-1 font-medium" style={{ color: 'var(--foreground)' }}>{formatDate(selectedAnalysis.lastRunAt)}</p>
                </div>
                <div className="rounded-lg p-3" style={{ background: 'var(--background)' }}>
                  <span style={{ color: 'var(--muted-foreground)' }}>Próxima solicitação automática</span>
                  <p className="mt-1 font-medium" style={{ color: 'var(--foreground)' }}>
                    {selectedAnalysis.autoEnabled ? formatDate(selectedAnalysis.nextRunAt) : 'Não agendada'}
                  </p>
                </div>
              </div>

              <details>
                <summary className="cursor-pointer text-sm font-medium" style={{ color: 'var(--accent)' }}>Configurar análise e intervalo</summary>
                <form onSubmit={saveAnalysis} className="mt-3 grid gap-3 sm:grid-cols-2">
                  <label className="text-xs" style={{ color: 'var(--muted-foreground)' }}>
                    Nome
                    <input required maxLength={100} value={editName} onChange={event => setEditName(event.target.value)} className={`${fieldClass} mt-1`} style={fieldStyle} />
                  </label>
                  <label className="text-xs" style={{ color: 'var(--muted-foreground)' }}>
                    Identificação da amostra
                    <input required maxLength={100} value={editSample} onChange={event => setEditSample(event.target.value)} className={`${fieldClass} mt-1`} style={fieldStyle} />
                  </label>
                  <label className="text-xs" style={{ color: 'var(--muted-foreground)' }}>
                    Intervalo
                    <input required type="number" min="1" max={maxIntervalValues[editUnit]} step="1" value={editInterval} onChange={event => setEditInterval(event.target.value)} className={`${fieldClass} mt-1`} style={fieldStyle} />
                  </label>
                  <label className="text-xs" style={{ color: 'var(--muted-foreground)' }}>
                    Unidade
                    <select value={editUnit} onChange={event => setEditUnit(event.target.value as LabIntervalUnit)} className={`${fieldClass} mt-1`} style={fieldStyle}>
                      {units.map(unit => <option key={unit.value} value={unit.value}>{unit.label}</option>)}
                    </select>
                  </label>
                  <label className="flex items-center gap-2 text-sm sm:col-span-2" style={{ color: 'var(--foreground)' }}>
                    <input type="checkbox" checked={editAutomatic} onChange={event => setEditAutomatic(event.target.checked)} />
                    Agendamento automático ativo
                  </label>
                  <button disabled={saving} className="justify-self-start rounded-lg px-4 py-2 text-sm font-semibold disabled:opacity-50" style={primaryButtonStyle}>
                    Salvar configuração
                  </button>
                </form>
              </details>

              <div className="rounded-lg p-3" style={{ background: 'var(--background)', border: '1px solid var(--border)' }}>
                <h4 className="mb-3 text-sm font-semibold" style={{ color: 'var(--foreground)' }}>Evolução do pH · {selectedAnalysis.name}</h4>
                {chartData.length === 0 ? <EmptyState title="Ainda não há medições concluídas." hint="Os resultados recebidos do ESP32 aparecerão neste gráfico." /> : (
                  <div className="h-64">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={chartData} margin={{ top: 8, right: 12, left: -16, bottom: 4 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="rgba(6,182,212,0.12)" />
                        <XAxis dataKey="time" tick={{ fill: 'var(--muted-foreground)', fontSize: 10 }} />
                        <YAxis domain={[0, 14]} tick={{ fill: 'var(--muted-foreground)', fontSize: 10 }} />
                        <Tooltip content={<ChartTooltip />} />
                        <Line
                          type="monotone"
                          dataKey="ph"
                          stroke="var(--accent)"
                          strokeWidth={2}
                          dot={props => {
                            const { cx, cy, payload } = props;
                            return <circle key={`lab-dot-${cx}-${cy}`} cx={cx} cy={cy} r={4} fill={payload.color ?? 'var(--accent)'} stroke="var(--background)" strokeWidth={1} />;
                          }}
                          activeDot={props => (
                            <circle cx={props.cx} cy={props.cy} r={6} fill={props.payload.color ?? 'var(--accent)'} stroke="var(--background)" strokeWidth={1} />
                          )}
                        />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </div>

              <div>
                <h4 className="mb-2 text-sm font-semibold" style={{ color: 'var(--foreground)' }}>Resultados desta análise</h4>
                <RunTable rows={runs} emptyText="Esta análise ainda não possui execuções." />
              </div>
            </>
          )}
        </section>
      </section>

      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-lg font-semibold" style={{ color: 'var(--foreground)' }}>Histórico de todas as análises</h3>
          <div className="flex flex-wrap gap-1">
            {classificationFilters.map(option => (
              <button
                type="button"
                key={option.value}
                onClick={() => setFilter(option.value)}
                className="rounded-md px-3 py-1.5 text-xs"
                style={{
                  color: filterColor(option.value),
                  border: `1px solid ${filter === option.value ? filterColor(option.value) : 'var(--border)'}`,
                }}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>
        <RunTable rows={history} emptyText={filter === 'all' ? 'Ainda não há execuções no histórico.' : 'Nenhum resultado corresponde a este filtro.'} />
      </section>
    </div>
  );
}

function RunTable({ rows, emptyText }: { rows: LabRun[]; emptyText: string }) {
  if (rows.length === 0) {
    return <div className="rounded-xl p-4" style={{ background: 'var(--card)', border: '1px solid var(--border)' }}><EmptyState title={emptyText} /></div>;
  }

  return (
    <div className="overflow-x-auto rounded-xl" style={{ background: 'var(--card)', border: '1px solid var(--border)' }}>
      <table className="w-full min-w-[820px]">
        <thead>
          <tr style={{ borderBottom: '1px solid var(--border)' }}>
            {['Análise / amostra', 'pH', 'Classificação', 'Data e hora', 'Execução', 'Status'].map(label => (
              <th key={label} className="px-4 py-3 text-left text-xs font-medium uppercase" style={{ color: 'var(--muted-foreground)' }}>{label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(run => (
            <tr key={run.id} style={{ borderBottom: '1px solid var(--border)' }}>
              <td className="px-4 py-3 text-sm" style={{ color: 'var(--foreground)' }}>
                <strong>{run.analysisName}</strong>
                <span className="block text-xs" style={{ color: 'var(--muted-foreground)' }}>{run.sampleIdentifier}</span>
              </td>
              <td className="px-4 py-3 font-mono text-sm font-semibold" style={{ color: run.color ?? 'var(--muted-foreground)' }}>
                {run.ph === null ? '—' : run.ph.toFixed(2)}
              </td>
              <td className="px-4 py-3 text-sm" style={{ color: run.color ?? 'var(--muted-foreground)' }}>
                {run.classificationLabel ?? (run.status === 'failed' ? run.errorMessage : 'Aguardando leitura')}
              </td>
              <td className="px-4 py-3 text-xs" style={{ color: 'var(--muted-foreground)' }}>{formatDate(run.measuredAt ?? run.requestedAt)}</td>
              <td className="px-4 py-3 text-xs" style={{ color: 'var(--foreground)' }}>{run.source === 'automatic' ? 'Automática' : 'Manual'}</td>
              <td className="px-4 py-3"><StatusBadge run={run} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
