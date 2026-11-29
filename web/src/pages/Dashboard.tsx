import { useEffect, useState } from 'react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import PhGauge from '../components/PhGauge';
import Esp32WifiPanel from '../components/Esp32WifiPanel';
import EmptyState from '../components/EmptyState';
import NewReadingModal from '../components/NewReadingModal';
import { usePools } from '../context/PoolContext';
import { api } from '../lib/api';
import type { Reading, Alert, Pool } from '../lib/types';
import type { Page } from '../App';
import { getPhColor } from '../lib/phColor';

interface Props {
  onNavigate: (page: Page) => void;
  onCreatePool: () => void;
  onEditPool: () => void;
  onDeletePool: () => Promise<void>;
}

function CustomTooltip({ active, payload, label }: { active?: boolean; payload?: { value: number }[]; label?: string }) {
  if (!active || !payload?.length) return null;
  return (
    <div style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 8, padding: '8px 12px', fontFamily: "'JetBrains Mono', monospace", fontSize: 12, color: 'var(--card-foreground)' }}>
      <div style={{ color: 'var(--muted-foreground)', marginBottom: 4 }}>{label}</div>
      <div style={{ color: getPhColor(payload[0].value), fontWeight: 600 }}>pH {payload[0].value.toFixed(2)}</div>
    </div>
  );
}

function Stat({ label, value, accent }: { label: string; value: string; accent?: string }) {
  return (
    <div className="rounded-lg p-3" style={{ background: 'rgba(255,255,255,0.025)', border: '1px solid var(--border)' }}>
      <div className="text-xs" style={{ color: 'var(--muted-foreground)' }}>{label}</div>
      <div className="text-lg font-bold mt-1" style={{ color: accent ?? 'var(--foreground)', fontFamily: "'JetBrains Mono', monospace" }}>{value}</div>
    </div>
  );
}

function PoolCard({ pool, history, alerts, onNavigate, onRegister, onEditPool, onDeletePool }: {
  pool: Pool;
  history: Reading[];
  alerts: Alert[];
  onNavigate: (page: Page) => void;
  onRegister: (poolId: number) => void;
  onEditPool: () => void;
  onDeletePool: () => Promise<void>;
}) {
  const hasReadings = pool.readings > 0 && pool.pH !== null;
  const chartData = [...history].reverse().slice(-12).map(reading => ({
    time: new Date(reading.recordedAt).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).replace(',', ''),
    ph: reading.ph,
  }));
  const totalAlerts = history.filter(reading => reading.status !== 'ok').length;
  const hasCriticalAlerts = history.some(reading => reading.status === 'danger');
  const hasWarningAlerts = history.some(reading => reading.status === 'warn');
  const alertsColor = hasCriticalAlerts ? '#ef4444' : hasWarningAlerts ? '#f59e0b' : 'var(--accent)';
  const avgPh = history.length ? (history.reduce((sum, reading) => sum + reading.ph, 0) / history.length).toFixed(2) : '--';
  const outOfRange = pool.pH !== null && (pool.pH < 7.2 || pool.pH > 7.6);
  const latestPh = pool.pH ?? (history.length ? history[0].ph : null);
  const latestColor = latestPh !== null ? getPhColor(latestPh) : 'var(--accent)';

  return (
    <article className="flex min-h-0 flex-1 flex-col gap-4 rounded-xl p-4 sm:gap-5 sm:p-5" style={{ background: 'var(--card)', border: `1px solid ${outOfRange ? 'rgba(245,158,11,0.35)' : 'var(--border)'}` }}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold" style={{ color: 'var(--foreground)' }}>{pool.name}</h2>
          <p className="text-xs mt-1" style={{ color: 'var(--muted-foreground)' }}>{pool.size ?? 'Tamanho não informado'}</p>
        </div>
        <div className="flex flex-shrink-0 items-center gap-2">
          <button
            onClick={onEditPool}
            className="whitespace-nowrap rounded-lg px-2 py-2 text-xs font-medium sm:px-3 sm:text-sm"
            style={{ color: 'var(--muted-foreground)' }}
          >
            <i className="fi fi-sr-pencil"></i>
          </button>
          <button
            onClick={() => { void onDeletePool(); }}
            className="whitespace-nowrap rounded-lg px-2 py-2 text-xs font-medium sm:px-3 sm:text-sm"
            style={{ color: '#ef4444' }}
          >
            <i className="fi fi-ss-trash"></i>
          </button>
        </div>
      </div>

      <div className="grid flex-1 min-h-0 grid-cols-1 lg:grid-cols-[220px_minmax(0,1fr)] gap-5 items-stretch">
        <div className="flex flex-col items-center justify-center">
          <PhGauge ph={pool.pH ?? undefined} state={hasReadings ? undefined : 'empty'} />
          <button onClick={() => onRegister(pool.id)} className="w-full mt-4 py-3 rounded-lg text-sm font-semibold" style={{ background: 'rgba(6,182,212,0.12)', border: '1px solid rgba(6,182,212,0.3)', color: 'var(--accent)' }}>
            + Registrar medição
          </button>
        </div>

        <div className="flex min-h-0 min-w-0 flex-col gap-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <Stat label="pH atual" value={pool.pH !== null ? pool.pH.toFixed(2) : '--'} accent={latestColor} />
            <Stat label="Média" value={avgPh} accent={history.length ? getPhColor(Number(avgPh)) : 'var(--accent)'} />
            <Stat label="Alertas" value={`${totalAlerts}`} accent={alertsColor} />
          </div>
          <div className="flex justify-between text-xs" style={{ color: 'var(--muted-foreground)', fontFamily: "'JetBrains Mono', monospace" }}>
            <span>Última medição</span>
            <span>{pool.lastReadingAt ? new Date(pool.lastReadingAt).toLocaleString('pt-BR') : 'Nenhuma ainda'}</span>
          </div>
          <div className="flex-1 min-h-56">
            {chartData.length === 0 ? <EmptyState title="Sem leituras para o gráfico." hint="Registre uma medição para acompanhar a evolução." /> : (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={chartData} margin={{ top: 4, right: 8, left: -20, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(6,182,212,0.07)" />
                  <XAxis dataKey="time" tick={{ fill: 'var(--muted-foreground)', fontSize: 10 }} tickLine={false} axisLine={false} />
                  <YAxis domain={[6.8, 8.0]} tick={{ fill: 'var(--muted-foreground)', fontSize: 10 }} tickLine={false} axisLine={false} tickFormatter={value => value.toFixed(1)} />
                  <Tooltip content={<CustomTooltip />} />
                  <Line type="monotone" dataKey="ph" stroke={latestColor} strokeWidth={2} dot={props => {
                    const { cx, cy, payload } = props;
                    return <circle key={`dot-${cx}-${cy}`} cx={cx} cy={cy} r={3} fill={getPhColor(payload.ph)} stroke="var(--background)" strokeWidth={1} />;
                  }} activeDot={props => (
                    <circle
                      cx={props.cx}
                      cy={props.cy}
                      r={5}
                      fill={getPhColor(props.payload.ph)}
                      stroke="var(--background)"
                      strokeWidth={1}
                    />
                  )} />
                </LineChart>
              </ResponsiveContainer>
            )}
          </div>
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs" style={{ color: 'var(--muted-foreground)' }}>{alerts.length ? `${alerts.length} alerta(s) recente(s)` : 'Nenhum alerta recente'}</span>
            <button className="px-3 py-2 rounded-lg text-sm font-medium" style={{ color: 'var(--muted-foreground)', background: 'var(--muted)' }} onClick={() => onNavigate('historico')}>Ver histórico</button>
          </div>
        </div>
      </div>
    </article>
  );
}

export default function Dashboard({ onNavigate, onCreatePool, onEditPool, onDeletePool }: Props) {
  const { pools, loading: poolsLoading, selectedPool } = usePools();
  const [histories, setHistories] = useState<Record<number, Reading[]>>({});
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [loadingData, setLoadingData] = useState(true);
  const [readingPoolId, setReadingPoolId] = useState<number | null>(null);
  useEffect(() => {
    if (!selectedPool) {
      setHistories({});
      setAlerts([]);
      setLoadingData(false);
      return;
    }
    setLoadingData(true);
    Promise.all([
      api.get<Reading[]>(`/pools/${selectedPool.id}/history?limit=50`),
      api.get<Alert[]>('/alerts'),
    ]).then(([history, allAlerts]) => {
      setHistories({ [selectedPool.id]: history });
      setAlerts(allAlerts);
    }).finally(() => setLoadingData(false));
  }, [selectedPool]);

  const initialDataLoading = loadingData && pools.length > 0 && Object.keys(histories).length === 0;
  if (poolsLoading || initialDataLoading) return null;

  return (
    <div className="flex min-h-full flex-col gap-4 p-4 sm:gap-6 sm:p-6 md:p-8">
      <Esp32WifiPanel />
      {pools.length === 0 ? (
        <div className="rounded-lg" style={{ background: 'var(--card)', border: '1px solid var(--border)' }}>
          <EmptyState title="Você ainda não tem nenhuma piscina cadastrada." hint="Cadastre sua primeira piscina para começar a registrar medições de pH." action={{ label: '+ Cadastrar piscina', onClick: onCreatePool }} />
        </div>
      ) : (
        <>
      <div>
        <h1 className="text-xl font-semibold" style={{ color: 'var(--foreground)' }}>Sua piscina</h1>
        <p className="text-sm mt-1" style={{ color: 'var(--muted-foreground)' }}>Visão geral dos dados mais recentes</p>
      </div>
      <div className="grid flex-1 min-h-0 grid-cols-1 gap-6">
        {selectedPool && (
          <PoolCard key={selectedPool.id} pool={selectedPool} history={histories[selectedPool.id] ?? []} alerts={alerts.filter(alert => alert.pool === selectedPool.name)} onNavigate={onNavigate} onRegister={setReadingPoolId} onEditPool={onEditPool} onDeletePool={onDeletePool} />
        )}
      </div>
      {readingPoolId !== null && <NewReadingModal poolId={readingPoolId} onClose={() => setReadingPoolId(null)} />}
        </>
      )}
    </div>
  );
}
