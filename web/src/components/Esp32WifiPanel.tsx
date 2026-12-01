import { useEffect, useState } from 'react';
import { api, ApiError } from '../lib/api';
import { usePools } from '../context/PoolContext';

interface Esp32Assignment {
  poolId: number | null;
  assignedToOtherUser: boolean;
}

export default function Esp32WifiPanel() {
  const { pools, selectedPool, refresh } = usePools();
  const [serverCheckedAt, setServerCheckedAt] = useState<Date | null>(null);
  const [error, setError] = useState('');
  const [syncing, setSyncing] = useState(false);
  const [assignment, setAssignment] = useState<Esp32Assignment | null>(null);
  const [assigning, setAssigning] = useState(false);

  useEffect(() => {
    let active = true;

    async function sync() {
      if (active) setSyncing(true);
      try {
        const [, currentAssignment] = await Promise.all([
          refresh(),
          api.get<Esp32Assignment>('/esp32/assignment'),
        ]);
        if (active) {
          setAssignment(currentAssignment);
          setServerCheckedAt(new Date());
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

  async function assignSelectedPool() {
    if (!selectedPool) return;
    setAssigning(true);
    setError('');
    try {
      const nextAssignment = await api.post<Esp32Assignment>('/esp32/assignment', {
        poolId: selectedPool.id,
      });
      setAssignment(nextAssignment);
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'Não foi possível associar o ESP32 à piscina.');
    } finally {
      setAssigning(false);
    }
  }

  const assignedPool = assignment?.poolId == null
    ? null
    : pools.find(pool => pool.id === assignment.poolId) ?? null;
  const lastReadingLabel = assignedPool?.lastReadingAt
    ? new Date(assignedPool.lastReadingAt).toLocaleString('pt-BR')
    : null;
  const alreadyAssignedToSelectedPool = assignment?.poolId === selectedPool?.id
    && !assignment?.assignedToOtherUser;

  return (
    <section className="flex flex-col gap-4 p-4" style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 8 }}>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2 text-sm font-medium" style={{ color: 'var(--foreground)' }}>
            <span className="inline-block h-2 w-2 rounded-full" style={{ background: error ? '#ef4444' : assignedPool?.lastReadingAt ? '#22c55e' : 'var(--muted-foreground)' }} />
            Leituras recebidas do ESP32
          </div>
          <p className="mt-1 text-xs" style={{ color: error ? '#ef4444' : 'var(--muted-foreground)' }} aria-live="polite">
            {error || (syncing && !serverCheckedAt
              ? 'Conectando ao servidor…'
              : assignment === null
                ? 'Consultando a piscina associada ao ESP32…'
                : assignment.assignedToOtherUser
                  ? 'O pHmetro está associado a uma piscina de outra conta.'
                  : assignedPool
                    ? `Destino do ESP32: ${assignedPool.name}. ${lastReadingLabel ? `Última leitura registrada: ${lastReadingLabel}.` : 'Ainda não há leituras registradas nesta piscina.'} ${syncing ? 'Consultando servidor…' : serverCheckedAt ? `Consultado às ${serverCheckedAt.toLocaleTimeString('pt-BR')}.` : ''}`
                    : 'O ESP32 ainda não está associado a uma piscina.')}
          </p>
        </div>
        <div className="font-mono text-2xl font-semibold tabular-nums" style={{ color: 'var(--accent)' }} aria-live="polite">
          {assignedPool?.pH == null ? '--' : assignedPool.pH.toFixed(2)} <span className="text-xs font-normal">pH</span>
        </div>
      </div>

      <button
        type="button"
        onClick={assignSelectedPool}
        disabled={!selectedPool || !assignment || assigning || alreadyAssignedToSelectedPool}
        className="self-start rounded-md px-4 py-2 text-sm font-medium text-white disabled:cursor-not-allowed disabled:opacity-50"
        style={{ background: 'var(--accent)' }}
      >
        {assigning ? 'Associando…' : alreadyAssignedToSelectedPool ? 'pHmetro associado a esta piscina' : `Usar pHmetro nesta piscina${selectedPool ? `: ${selectedPool.name}` : ''}`}
      </button>

      <details className="text-xs" style={{ color: 'var(--muted-foreground)' }}>
        <summary className="cursor-pointer font-medium" style={{ color: 'var(--accent)' }}>Configurar o Wi-Fi do ESP32</summary>
        <ol className="mt-3 list-decimal space-y-1.5 pl-5">
          <li>Ligue o ESP32 e consulte no visor LCD o nome e a senha temporária da rede MOpH.</li>
          <li>Conecte seu celular ou computador a essa rede. Se avisar que ela não tem internet, permaneça conectado.</li>
          <li>Abra <strong>http://192.168.4.1</strong> e informe o nome e a senha da rede Wi-Fi da piscina.</li>
          <li>Quando o portal confirmar a conexão, volte a conectar seu celular ou computador à rede habitual.</li>
        </ol>
        <p className="mt-2">A senha da rede da piscina é enviada diretamente ao ESP32 e não passa pelo site nem pelo servidor.</p>
      </details>
    </section>
  );
}
