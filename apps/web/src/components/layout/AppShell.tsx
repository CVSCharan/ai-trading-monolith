import { useEffect, useState } from 'react';
import { Header } from './Header';
import { Sidebar } from './Sidebar';
import { CommandPalette } from '../CommandPalette';
import { EngineCircuitBreakerBanner } from '../EngineCircuitBreakerBanner';
import { WebSocketProvider } from '../../context/WebSocketContext';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { MobileActionBar } from './MobileActionBar';

export function AppShell({ children }: { children: React.ReactNode }) {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  useDocumentTitle();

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
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[100] focus:rounded-lg focus:bg-emerald-500 focus:px-3 focus:py-2 focus:text-xs focus:font-semibold focus:text-slate-950 focus:shadow-lg focus:outline-none focus:ring-2 focus:ring-emerald-300"
      >
        Skip to main content
      </a>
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
          <main
            id="main-content"
            tabIndex={-1}
            className="flex-1 overflow-y-auto thin-scrollbar p-4 lg:p-6 focus:outline-none"
          >
            <div className="max-w-[1680px] mx-auto w-full flex flex-col min-h-full">
              <div className="flex-1">{children}</div>
              <MobileActionBar onOpenMenu={() => setMobileOpen(true)} />
            </div>
          </main>
        </div>
      </div>
    </WebSocketProvider>
  );
}
