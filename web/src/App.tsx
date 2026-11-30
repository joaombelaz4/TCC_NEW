import { useState, type ReactNode } from 'react';
import { useAuth } from './context/AuthContext';
import { PoolProvider, usePools } from './context/PoolContext';
import { useTheme } from './context/ThemeContext';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import Historico from './pages/Historico';
import Graficos from './pages/Graficos';
import Alertas from './pages/Alertas';
import Configuracoes from './pages/Configuracoes';
import AnalisesLaboratoriais from './pages/AnalisesLaboratoriais';
import NewPoolModal from './components/NewPoolModal';

type Page = 'dashboard' | 'historico' | 'graficos' | 'analises' | 'alertas' | 'configuracoes';

const navItems: { id: Page; label: string; icon: ReactNode }[] = [
  { id: 'dashboard', label: 'Painel de controle', icon: <i className="fi fi-sr-home" aria-hidden="true" /> },
  { id: 'historico', label: 'Histórico', icon: <i className="fi fi-sr-calendar" aria-hidden="true" /> },
  { id: 'graficos', label: 'Gráficos', icon: <i className="fi fi-sr-chart-histogram"></i> },
  { id: 'analises', label: 'Análises laboratoriais', icon: <i className="fi fi-sr-flask" aria-hidden="true" /> },
  { id: 'alertas', label: 'Alertas', icon: <i className="fi fi-sr-exclamation"></i> },
  { id: 'configuracoes', label: 'Configurações', icon: <i className="fi fi-sr-settings" aria-hidden="true" /> },
];

export default function App() {
  const { user, loading } = useAuth();

  if (loading) return null;
  if (!user) return <Login />;

  return (
    <PoolProvider>
      <AppShell />
    </PoolProvider>
  );
}

function ThemeToggle() {
  const { theme, toggleTheme } = useTheme();
  const isDark = theme === 'dark';
  return (
    <button
      onClick={toggleTheme}
      title={isDark ? 'Mudar para tema claro' : 'Mudar para tema escuro'}
      aria-label="Alternar tema claro/escuro"
      className="p-2 rounded-lg transition-colors"
      style={{ background: 'var(--muted)', border: '1px solid var(--border)', color: 'var(--muted-foreground)' }}
    >
      {isDark ? (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
        </svg>
      ) : (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M21 12.8A9 9 0 1 1 11.2 3 7 7 0 0 0 21 12.8z" />
        </svg>
      )}
    </button>
  );
}

function AppShell() {
  const { user, logout } = useAuth();
  const { pools, selectedPool, deletePool } = usePools();
  const [page, setPage] = useState<Page>('dashboard');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [newPoolOpen, setNewPoolOpen] = useState(false);
  const [editPoolOpen, setEditPoolOpen] = useState(false);
  const { theme } = useTheme();

  const lastSyncLabel = selectedPool?.lastReadingAt
    ? new Date(selectedPool.lastReadingAt).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
    : 'sem leituras ainda';

  return (
    <div className="flex h-full w-full overflow-hidden" style={{ background: 'var(--background)' }}>
      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-30 flex h-full w-56 flex-col overflow-y-auto transition-all duration-300 min-[901px]:static min-[901px]:flex-shrink-0 min-[901px]:translate-x-0 ${sidebarOpen ? 'translate-x-0 min-[901px]:w-56' : '-translate-x-full min-[901px]:w-16'}`}
        style={{ background: 'linear-gradient(180deg, var(--sidebar-from) 0%, var(--background) 100%)', borderRight: '1px solid rgba(6,182,212,0.1)' }}
      >
        <div className="flex min-h-[72px] items-center px-4 py-4">
          <img
            src={theme === 'dark' ? '/logoEscuro.png' : '/logoClaro.png'}
            alt="Logo MOpH"
            className={`${sidebarOpen ? 'h-10 w-full' : 'h-8 w-8'} object-contain object-left`}
          />
        </div>

        <nav className="flex-1 flex flex-col gap-1 px-2 py-2">
          {navItems.map(item => (
            <button
              key={item.id}
              onClick={() => {
                setPage(item.id);
                if (window.matchMedia('(max-width: 900px)').matches) setSidebarOpen(false);
              }}
              title={!sidebarOpen ? item.label : undefined}
              aria-label={item.label}
              className="flex items-center gap-3 px-3 py-2.5 rounded-lg text-left transition-all duration-150 cursor-pointer"
              style={{
                color: page === item.id ? 'var(--primary)' : 'var(--muted-foreground)',
              }}
            >
              <span className="text-xl flex-shrink-0 w-5 text-center">
                {item.icon}
              </span>
              {sidebarOpen && <span className="text-sm font-medium">{item.label}</span>}
            </button>
          ))}
        </nav>

        {/* Usuário logado (dado real) + sair */}
        <div className="p-3 m-3 rounded-lg" >
          {sidebarOpen ? (
            <>
              <div className="text-xs font-medium truncate" style={{ color: 'var(--secondary-foreground)' }}>{user!.name}</div>
              <div className="text-xs truncate mb-2" style={{ color: 'var(--muted-foreground)' }}>{user!.email}</div>
              <button onClick={() => { if (window.confirm('Você realmente deseja sair?')) logout(); }} className="text-xs underline" style={{ color: 'var(--muted-foreground)' }}>Sair da conta</button>
            </>
          ) : (
            <button onClick={() => { if (window.confirm('Você realmente deseja sair?')) logout(); }} title="Sair da conta" className="text-xs" style={{ color: 'var(--muted-foreground)' }}><i className="fi fi-ss-exit"></i></button>
          )}
        </div>
      </aside>

      {sidebarOpen && (
        <div className="fixed inset-0 z-20 min-[901px]:hidden" style={{ background: 'rgba(0,0,0,0.5)' }} onClick={() => setSidebarOpen(false)} />
      )}

      {/* Main */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <header className="flex w-full flex-shrink-0 flex-col gap-1 px-3 py-2 sm:px-6 sm:py-2" style={{ borderBottom: '1px solid rgba(6,182,212,0.08)' }}>
          <div className="flex min-h-10 items-center gap-2 sm:gap-4">
            <button onClick={() => setSidebarOpen(v => !v)} title={sidebarOpen ? 'Recolher menu' : 'Abrir menu'} aria-label={sidebarOpen ? 'Recolher menu' : 'Abrir menu'} className="p-2 rounded-md transition-colors" style={{ color: 'var(--muted-foreground)' }}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                <line x1="3" y1="6" x2="21" y2="6" /><line x1="3" y1="12" x2="21" y2="12" /><line x1="3" y1="18" x2="21" y2="18" />
              </svg>
            </button>
            <h1 className="min-w-0 flex-1 truncate text-sm font-semibold leading-none sm:text-base" style={{ color: 'var(--foreground)' }}>
              {navItems.find(n => n.id === page)?.label}
            </h1>

            <div className="ml-auto flex flex-shrink-0 items-center gap-1 sm:gap-2">
            <ThemeToggle />
            {pools.length === 0 && (
              <button
                onClick={() => setNewPoolOpen(true)}
                className="whitespace-nowrap rounded-lg px-3 py-2 text-xs font-medium sm:px-4 sm:text-sm"
                style={{ background: 'rgba(34,211,238,0.08)', border: '1px solid rgba(34,211,238,0.2)', color: 'var(--accent)' }}
              >
                + Cadastrar piscina
              </button>
            )}
            </div>
          </div>
          {pools.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 pl-11">
              <p
                className="min-w-0 flex-1 truncate text-xs"
                title={selectedPool ? `${selectedPool.name} · Última leitura: ${lastSyncLabel}` : 'Nenhuma piscina selecionada'}
                style={{ color: 'var(--muted-foreground)', fontFamily: "'JetBrains Mono', monospace" }}
              >
                {selectedPool ? `${selectedPool.name} · Última leitura: ${lastSyncLabel}` : 'Nenhuma piscina selecionada'}
              </p>
            </div>
          )}
        </header>

        <main className="min-w-0 flex-1 overflow-y-auto">
          {page === 'dashboard' && (
            <Dashboard
              onNavigate={setPage}
              onCreatePool={() => setNewPoolOpen(true)}
              onEditPool={() => setEditPoolOpen(true)}
              onDeletePool={async () => {
                if (!selectedPool || !window.confirm(`Excluir a piscina "${selectedPool.name}"? As medições e alertas também serão removidos.`)) return;
                await deletePool(selectedPool.id);
              }}
            />
          )}
          {page === 'historico' && <Historico />}
          {page === 'graficos' && <Graficos />}
          {page === 'analises' && <AnalisesLaboratoriais />}
          {page === 'alertas' && <Alertas />}
          {page === 'configuracoes' && <Configuracoes />}
        </main>
      </div>

      {newPoolOpen && <NewPoolModal onClose={() => setNewPoolOpen(false)} />}
      {editPoolOpen && selectedPool && <NewPoolModal pool={selectedPool} onClose={() => setEditPoolOpen(false)} />}
    </div>
  );
}

export type { Page };
