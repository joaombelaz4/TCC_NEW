import { useEffect, useState } from 'react';
import { ApiError } from '../lib/api';
import { usePools } from '../context/PoolContext';

export default function Esp32WifiPanel() {
  const { selectedPool, refresh } = usePools();
  const [lastUpdatedAt, setLastUpdatedAt] = useState<Date | null>(null);
  const [error, setError] = useState('');
  const [syncing, setSyncing] = useState(false);

  useEffect(() => {
    let active = true;

    async function sync() {
      if (active) setSyncing(true);
      try {
        await refresh();
        if (active) {
          setLastUpdatedAt(new Date());
          setError('');
        }
      } catch (caught) {
        if (active) {
          setError(caught instanceof ApiError ? caught.message : 'Não foi possível atualizar as leituras.');
        }
      } finally {
        if (active) setSyncing(false);
      }
    }

    void sync();
    const intervalId = window.setInterval(() => { void sync(); }, 30_000);
    return () => {
      active = false;
      window.clearInterval(intervalId);
    };
  }, [refresh]);

  const lastReadingLabel = selectedPool?.lastReadingAt
    ? new Date(selectedPool.lastReadingAt).toLocaleTimeString('pt-BR')
    : 'Nenhuma leitura recebida';

  return (
    <section className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between" style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 8 }}>
      <div>
        <div className="flex items-center gap-2 text-sm font-medium" style={{ color: 'var(--foreground)' }}>
          <span className="inline-block h-2 w-2 rounded-full" style={{ background: error ? '#ef4444' : lastUpdatedAt ? '#22c55e' : 'var(--muted-foreground)' }} />
          Leituras do ESP32 via Wi-Fi
        </div>
        <p className="mt-1 text-xs" style={{ color: error ? '#ef4444' : 'var(--muted-foreground)' }} aria-live="polite">
          {error || (syncing && !lastUpdatedAt
            ? 'Conectando ao servidor…'
            : selectedPool
              ? `Última leitura: ${lastReadingLabel} · ${syncing ? 'atualizando…' : lastUpdatedAt ? `sincronizado às ${lastUpdatedAt.toLocaleTimeString('pt-BR')}` : 'aguardando sincronização'}`
              : 'Selecione uma piscina para acompanhar as leituras')}
        </p>
      </div>

      <div className="font-mono text-2xl font-semibold tabular-nums" style={{ color: 'var(--accent)' }} aria-live="polite">
        {selectedPool?.pH == null ? '--' : selectedPool.pH.toFixed(2)} <span className="text-xs font-normal">pH</span>
      </div>
    </section>
  );
}
