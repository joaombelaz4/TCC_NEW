import { useEffect, useState } from 'react';
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  ReferenceLine, ReferenceArea, BarChart, Bar, Cell,
} from 'recharts';
import EmptyState from '../components/EmptyState';
import { usePools } from '../context/PoolContext';
import { api } from '../lib/api';
import type { Reading } from '../lib/types';
import { getPhColor } from '../lib/phColor';

function CustomTooltip({ active, payload, label }: { active?: boolean; payload?: { value: number }[]; label?: string }) {
  if (!active || !payload?.length) return null;
  const ph = payload[0].value;
  const color = getPhColor(ph);
  return (
    <div style={{ background: 'var(--card)', border: '1px solid rgba(6,182,212,0.25)', borderRadius: 8, padding: '10px 14px', fontFamily: "'JetBrains Mono', monospace", fontSize: 12, color: 'var(--card-foreground)' }}>
      <div style={{ color: 'var(--muted-foreground)', marginBottom: 4 }}>{label}</div>
      <div style={{ color, fontWeight: 600, fontSize: 16 }}>pH {ph.toFixed(2)}</div>
      <div style={{ color: 'var(--muted-foreground)', fontSize: 11, marginTop: 2 }}>
        {ph < 7.2 ? '⚠ Abaixo do ideal' : ph > 7.6 ? '⚠ Acima do ideal' : '✓ Dentro do intervalo ideal'}
      </div>
    </div>
  );
}

type View = 'linha' | 'desvio';

export default function Graficos() {
  const { selectedPool } = usePools();
  const [readings, setReadings] = useState<Reading[]>([]);
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState<View>('linha');

  useEffect(() => {
    if (!selectedPool) { setReadings([]); setLoading(false); return; }
    setLoading(true);
    api.get<Reading[]>(`/pools/${selectedPool.id}/history?limit=500`)
      .then(setReadings)
      .finally(() => setLoading(false));
  }, [selectedPool?.id]);

  if (!selectedPool) {
    return <div className="p-4 sm:p-6"><EmptyState title="Nenhuma piscina selecionada." /></div>;
  }

  if (loading) return null;

  if (readings.length === 0) {
    return (
      <div className="p-4 sm:p-6">
        <div className="rounded-xl" style={{ background: 'var(--card)', border: '1px solid var(--border)' }}>
          <EmptyState
            title="Ainda não há medições suficientes para gerar gráficos."
            hint="Assim que houver leituras registradas para esta piscina, a evolução do pH aparecerá aqui."
          />
        </div>
      </div>
    );
  }

  const allData = [...readings].reverse().map(r => ({
    time: new Date(r.recordedAt).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }),
    ph: r.ph,
  }));
  const deviationData = allData.map(d => ({ ...d, deviation: parseFloat((d.ph - 7.4).toFixed(3)) }));

  const views: { id: View; label: string }[] = [
    { id: 'linha', label: 'Evolução pH' },
    { id: 'desvio', label: 'Desvio do centro' },
  ];

  const avg = allData.reduce((s, d) => s + d.ph, 0) / allData.length;
  const latestPh = allData.at(-1)?.ph ?? avg;
  const stats = [
    { label: 'Mínimo', value: Math.min(...allData.map(d => d.ph)).toFixed(2), color: getPhColor(Math.min(...allData.map(d => d.ph))) },
    { label: 'Máximo', value: Math.max(...allData.map(d => d.ph)).toFixed(2), color: getPhColor(Math.max(...allData.map(d => d.ph))) },
    { label: 'Média', value: avg.toFixed(2), color: getPhColor(avg) },
    { label: 'Última leitura', value: latestPh.toFixed(2), color: getPhColor(latestPh) },
  ];

  return (
    <div className="space-y-5 p-4 sm:p-6">
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex max-w-full gap-1 overflow-x-auto rounded-lg p-1" style={{ background: 'var(--card)', border: '1px solid var(--border)' }}>
          {views.map(v => (
            <button key={v.id} onClick={() => setView(v.id)}
              className="flex-shrink-0 rounded-md px-3 py-2 text-sm font-medium transition-all sm:px-4"
              style={{ background: view === v.id ? 'rgba(6,182,212,0.15)' : 'transparent', color: view === v.id ? 'var(--accent)' : 'var(--muted-foreground)', border: view === v.id ? '1px solid rgba(6,182,212,0.3)' : '1px solid transparent' }}>
              {v.label}
            </button>
          ))}
        </div>
        <span className="text-xs ml-auto" style={{ color: 'var(--muted-foreground)', fontFamily: "'JetBrains Mono', monospace" }}>
          {allData.length} leitura(s) registrada(s)
        </span>
      </div>

      <div className="rounded-xl p-4 sm:p-6" style={{ background: 'var(--card)', border: '1px solid var(--border)' }}>
        <div className="flex items-center justify-between mb-6 flex-wrap gap-3">
          <div>
            <h2 className="text-sm font-semibold" style={{ color: 'var(--foreground)' }}>
              {view === 'linha' ? 'Evolução do pH ao longo do tempo' : 'Desvio em relação ao pH ideal (7,4)'}
            </h2>
            <p className="text-xs mt-1" style={{ color: 'var(--muted-foreground)', fontFamily: "'JetBrains Mono', monospace" }}>
              Faixa ideal: 7,2 – 7,6 · {allData.length} leituras
            </p>
          </div>
          {view === 'linha' && (
            <div className="flex items-center gap-2 text-xs" style={{ color: 'var(--muted-foreground)' }}>
              <span>Ácido</span>
              <div className="w-24 h-1.5 rounded" style={{ background: 'linear-gradient(90deg, #ef4444, #f97316, #eab308, #22c55e, #06b6d4, #3b82f6, #8b5cf6)' }} />
              <span>Base</span>
            </div>
          )}
        </div>

        {view === 'linha' ? (
          <ResponsiveContainer width="100%" height={300}>
            <LineChart data={allData} margin={{ top: 4, right: 16, left: -16, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(6,182,212,0.07)" />
              <ReferenceArea y1={7.2} y2={7.6} fill="rgba(34,211,238,0.04)" fillOpacity={1} />
              <XAxis dataKey="time" tick={{ fill: 'var(--muted-foreground)', fontSize: 10, fontFamily: "'JetBrains Mono', monospace" }} tickLine={false} axisLine={false} interval={Math.max(0, Math.floor(allData.length / 6))} />
              <YAxis domain={[6.7, 8.1]} tick={{ fill: 'var(--muted-foreground)', fontSize: 10, fontFamily: "'JetBrains Mono', monospace" }} tickLine={false} axisLine={false} tickFormatter={v => v.toFixed(1)} />
              <Tooltip content={<CustomTooltip />} />
              <ReferenceLine y={7.2} stroke="rgba(239,68,68,0.5)" strokeDasharray="5 3" />
              <ReferenceLine y={7.6} stroke="rgba(245,158,11,0.5)" strokeDasharray="5 3" />
              <Line
                type="monotone"
                dataKey="ph"
                stroke={getPhColor(latestPh)}
                strokeWidth={2.5}
                dot={props => {
                  const { cx, cy, payload } = props;
                  const color = getPhColor(payload.ph);
                  return <circle key={`dot-${cx}-${cy}`} cx={cx} cy={cy} r={4} fill={color} stroke="var(--background)" strokeWidth={1.5} />;
                }}
                activeDot={props => (
                  <circle
                    cx={props.cx}
                    cy={props.cy}
                    r={6}
                    fill={getPhColor(props.payload.ph)}
                    stroke="var(--background)"
                    strokeWidth={1.5}
                  />
                )}
              />
            </LineChart>
          </ResponsiveContainer>
        ) : (
          <ResponsiveContainer width="100%" height={300}>
            <BarChart data={deviationData} margin={{ top: 4, right: 16, left: -16, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(6,182,212,0.07)" />
              <XAxis dataKey="time" tick={{ fill: 'var(--muted-foreground)', fontSize: 10, fontFamily: "'JetBrains Mono', monospace" }} tickLine={false} axisLine={false} interval={Math.max(0, Math.floor(deviationData.length / 6))} />
              <YAxis tick={{ fill: 'var(--muted-foreground)', fontSize: 10, fontFamily: "'JetBrains Mono', monospace" }} tickLine={false} axisLine={false} tickFormatter={v => (v > 0 ? `+${v.toFixed(2)}` : v.toFixed(2))} />
              <Tooltip
                formatter={v => [`${Number(v) > 0 ? '+' : ''}${Number(v).toFixed(3)} pH`, 'Desvio']}
                contentStyle={{ background: 'var(--card)', border: '1px solid rgba(6,182,212,0.25)', borderRadius: 8, fontFamily: "'JetBrains Mono', monospace", fontSize: 12, color: 'var(--card-foreground)' }}
              />
              <ReferenceLine y={0} stroke="rgba(34,211,238,0.4)" />
              <Bar dataKey="deviation" radius={[3, 3, 0, 0]}>
                {deviationData.map((entry, index) => (
                  <Cell key={`cell-${index}`} fill={getPhColor(entry.ph)} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        )}
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {stats.map(({ label, value, color }) => (
          <div key={label} className="rounded-xl p-4" style={{ background: 'var(--card)', border: '1px solid var(--border)' }}>
            <div className="text-xs uppercase tracking-wider mb-1" style={{ color: 'var(--muted-foreground)', fontFamily: "'JetBrains Mono', monospace" }}>{label}</div>
            <div className="text-2xl font-bold" style={{ color, fontFamily: "'JetBrains Mono', monospace", letterSpacing: '-0.02em' }}>{value}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
