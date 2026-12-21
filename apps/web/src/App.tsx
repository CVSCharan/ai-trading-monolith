import { Suspense, lazy } from 'react';
import { Route, Routes } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { AuthGuard } from './components/AuthGuard';
import { BackendWakeGate } from './components/BackendWakeGate';
import { AppShell } from './components/layout/AppShell';
import { InitialLoader } from './components/ui/InitialLoader';
import { SkeletonMetricCard, SkeletonTable } from './components/ui/skeleton';

const DashboardPage = lazy(() => import('./pages/DashboardPage').then((m) => ({ default: m.DashboardPage })));
const DeskPage = lazy(() => import('./pages/DeskPage').then((m) => ({ default: m.DeskPage })));
const MarketPulsePage = lazy(() => import('./pages/MarketPulsePage').then((m) => ({ default: m.MarketPulsePage })));
const BotControlPage = lazy(() => import('./pages/BotControlPage').then((m) => ({ default: m.BotControlPage })));
const OptionChainPage = lazy(() => import('./pages/OptionChainPage').then((m) => ({ default: m.OptionChainPage })));
const StrategyBuilderPage = lazy(() => import('./pages/StrategyBuilderPage').then((m) => ({ default: m.StrategyBuilderPage })));
const BacktestResultsPage = lazy(() => import('./pages/BacktestResultsPage').then((m) => ({ default: m.BacktestResultsPage })));
const TradeAuditorPage = lazy(() => import('./pages/TradeAuditorPage').then((m) => ({ default: m.TradeAuditorPage })));
const PaperTradingPage = lazy(() => import('./pages/PaperTradingPage').then((m) => ({ default: m.PaperTradingPage })));
const LiveTradingPage = lazy(() => import('./pages/LiveTradingPage').then((m) => ({ default: m.LiveTradingPage })));
const AuditLogsPage = lazy(() => import('./pages/AuditLogsPage').then((m) => ({ default: m.AuditLogsPage })));
const ProfilePage = lazy(() => import('./pages/ProfilePage').then((m) => ({ default: m.ProfilePage })));
const SettingsPage = lazy(() => import('./pages/SettingsPage').then((m) => ({ default: m.SettingsPage })));
const TradingAcademyPage = lazy(() => import('./pages/TradingAcademyPage').then((m) => ({ default: m.TradingAcademyPage })));
const LoginPage = lazy(() => import('./pages/LoginPage').then((m) => ({ default: m.LoginPage })));
const ForgotPasswordPage = lazy(() => import('./pages/ForgotPasswordPage').then((m) => ({ default: m.ForgotPasswordPage })));
const ResetPasswordPage = lazy(() => import('./pages/ResetPasswordPage').then((m) => ({ default: m.ResetPasswordPage })));
const NotFoundPage = lazy(() => import('./pages/NotFoundPage').then((m) => ({ default: m.NotFoundPage })));

function PageSuspenseFallback() {
  return (
    <div className="space-y-4" aria-busy="true">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <SkeletonMetricCard />
        <SkeletonMetricCard />
        <SkeletonMetricCard />
        <SkeletonMetricCard />
      </div>
      <div className="rounded-xl border border-slate-800 bg-slate-900/40 p-4">
        <SkeletonTable rows={5} cols={4} />
      </div>
    </div>
  );
}

export function App() {
  return (
    <BackendWakeGate>
      <AuthProvider>
        <Suspense fallback={<InitialLoader message="Loading terminal interface..." />}>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />

          <Route
            path="/*"
            element={
              <AuthGuard>
                <AppShell>
                  <Suspense fallback={<PageSuspenseFallback />}>
                    <Routes>
                      <Route path="/" element={<DashboardPage />} />
                      <Route path="/desk" element={<DeskPage />} />
                      <Route path="/pulse" element={<MarketPulsePage />} />
                      <Route path="/bot" element={<BotControlPage />} />
                      <Route path="/option-chain" element={<OptionChainPage />} />
                      <Route path="/strategy/builder" element={<StrategyBuilderPage />} />
                      <Route path="/backtest" element={<BacktestResultsPage />} />
                      <Route path="/trade-auditor" element={<TradeAuditorPage />} />
                      <Route path="/trade-auditor/:id" element={<TradeAuditorPage />} />
                      <Route path="/paper-trading" element={<PaperTradingPage />} />
                      <Route path="/live-trading" element={<LiveTradingPage />} />
                      <Route path="/audit-logs" element={<AuditLogsPage />} />
                      <Route path="/academy" element={<TradingAcademyPage />} />
                      <Route path="/academy/:section" element={<TradingAcademyPage />} />
                      <Route path="/profile" element={<ProfilePage />} />
                      <Route path="/settings" element={<SettingsPage />} />
                      <Route path="/settings/:section" element={<SettingsPage />} />
                      <Route path="*" element={<NotFoundPage />} />
                    </Routes>
                  </Suspense>
                </AppShell>
              </AuthGuard>
            }
          />
        </Routes>
      </Suspense>
    </AuthProvider>
    </BackendWakeGate>
  );
}

export default App;
