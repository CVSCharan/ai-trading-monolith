import { useEffect, useState } from 'react';
import { Header } from './Header';
import { Sidebar } from './Sidebar';
import { CommandPalette } from '../CommandPalette';
import { EngineCircuitBreakerBanner } from '../EngineCircuitBreakerBanner';
import { WebSocketProvider } from '../../context/WebSocketContext';

export function AppShell({ children }: { children: React.ReactNode }) {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <WebSocketProvider>
      <div className="h-screen overflow-hidden bg-slate-950 text-slate-100 flex p-2 lg:p-3 gap-2.5 lg:gap-3">
        <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
        <Sidebar
          collapsed={sidebarCollapsed}
          onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
          mobileOpen={mobileOpen}
          onCloseMobile={() => setMobileOpen(false)}
        />

        <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden rounded-2xl border border-slate-800/80 bg-slate-950/70 shadow-2xl">
          <Header onOpenMobile={() => setMobileOpen(true)} onOpenPalette={() => setPaletteOpen(true)} />
          <EngineCircuitBreakerBanner />
          <main className="flex-1 overflow-y-auto thin-scrollbar p-4 lg:p-6">
            <div className="max-w-[1680px] mx-auto w-full">{children}</div>
          </main>
        </div>
      </div>
    </WebSocketProvider>
  );
}
