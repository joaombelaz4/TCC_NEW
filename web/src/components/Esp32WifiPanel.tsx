import { useEffect, useState } from 'react';
import { ApiError } from '../lib/api';
import { usePools } from '../context/PoolContext';

export default function Esp32WifiPanel() {
  const { selectedPool, refresh } = usePools();
  const [serverCheckedAt, setServerCheckedAt] = useState<Date | null>(null);
  const [error, setError] = useState('');
  const [syncing, setSyncing] = useState(false);

  useEffect(() => {
    let active = true;

    async function sync() {
      if (active) setSyncing(true);
      try {
        await refresh();
        if (active) {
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

  const lastReadingLabel = selectedPool?.lastReadingAt
    ? new Date(selectedPool.lastReadingAt).toLocaleString('pt-BR')
    : 'Nenhuma leitura recebida';

  return (
    <section className="flex flex-col gap-4 p-4" style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 8 }}>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2 text-sm font-medium" style={{ color: 'var(--foreground)' }}>
            <span className="inline-block h-2 w-2 rounded-full" style={{ background: error ? '#ef4444' : selectedPool?.lastReadingAt ? '#22c55e' : 'var(--muted-foreground)' }} />
            Leituras recebidas do ESP32
          </div>
          <p className="mt-1 text-xs" style={{ color: error ? '#ef4444' : 'var(--muted-foreground)' }} aria-live="polite">
            {error || (syncing && !serverCheckedAt
              ? 'Conectando ao servidor…'
              : selectedPool
                ? selectedPool.lastReadingAt
                  ? `Última leitura registrada: ${lastReadingLabel} · ${syncing ? 'consultando servidor…' : serverCheckedAt ? `servidor consultado às ${serverCheckedAt.toLocaleTimeString('pt-BR')}` : 'aguardando consulta ao servidor'}`
                  : `Servidor ${syncing ? 'sendo consultado' : serverCheckedAt ? `consultado às ${serverCheckedAt.toLocaleTimeString('pt-BR')}` : 'aguardando consulta'}; nenhuma leitura de pH recebida ainda. Confira no Monitor Serial se o envio à API retorna HTTP 201.`
                : 'Nenhuma piscina selecionada')}
          </p>
        </div>
        <div className="font-mono text-2xl font-semibold tabular-nums" style={{ color: 'var(--accent)' }} aria-live="polite">
          {selectedPool?.pH == null ? '--' : selectedPool.pH.toFixed(2)} <span className="text-xs font-normal">pH</span>
        </div>
      </div>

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
