// ============================================
// SettingsRail (UX-11) — sticky right-half rail for the Settings page.
// Extracted from SettingsPage so section links can carry per-section
// health status without threading more markup through the page body.
// ============================================

import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from './ui/card';
import { cn } from '../lib/utils';

export type SettingsSectionKey = 'brokers' | 'risk' | 'security' | 'appearance';

export interface SettingsRailSection {
  key: SettingsSectionKey;
  to: string;
  label: string;
  icon: typeof ArrowRight;
}

export interface SettingsRailHealth {
  brokersConnected: boolean;
  upstoxTrading: boolean;
  twoFactorEnabled: boolean;
  passkeyCount: number;
  maxDailyLossPct: number;
  maxPositions: number;
}

/** Per-section status chip: what the operator would care about before clicking. */
function sectionStatus(
  key: SettingsSectionKey,
  health: SettingsRailHealth,
): { label: string; variant: 'success' | 'warning' | 'default' | 'info' } {
  switch (key) {
    case 'brokers':
      return health.brokersConnected
        ? { label: 'Live', variant: 'success' }
        : { label: 'Pending', variant: 'warning' };
    case 'risk':
      return { label: `${health.maxDailyLossPct}% cap`, variant: 'info' };
    case 'security':
      return health.twoFactorEnabled
        ? { label: '2FA on', variant: 'success' }
        : { label: '2FA off', variant: 'warning' };
    case 'appearance':
      return { label: 'Local', variant: 'default' };
  }
}

export function SettingsRail({
  activeSection,
  sections,
  health,
}: {
  activeSection: SettingsSectionKey;
  sections: readonly SettingsRailSection[];
  health: SettingsRailHealth;
}) {
  return (
    <aside className="lg:sticky lg:top-6 space-y-4">
      <Card className="border-slate-800/80 bg-slate-900/75 backdrop-blur-xl">
        <CardHeader className="pb-3">
          <CardTitle className="text-sm font-semibold text-white">Settings Sections</CardTitle>
          <CardDescription className="text-xs">Switch configuration modules</CardDescription>
        </CardHeader>
        <CardContent className="space-y-1">
          {sections.map((item) => {
            const Icon = item.icon;
            const isActive = activeSection === item.key;
            const status = sectionStatus(item.key, health);
            return (
              <Link
                key={item.key}
                to={item.to}
                aria-current={isActive ? 'page' : undefined}
                className={cn(
                  'flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs transition-colors border',
                  isActive
                    ? 'bg-emerald-500/15 text-emerald-300 font-medium border-emerald-500/30'
                    : 'text-slate-300 hover:bg-slate-800/70 hover:text-white border-transparent',
                )}
              >
                <Icon className="h-3.5 w-3.5 shrink-0 text-sky-400" />
                <span className="flex-1 truncate">{item.label}</span>
                <Badge variant={status.variant} className="shrink-0 text-[9px]">
                  {status.label}
                </Badge>
              </Link>
            );
          })}
        </CardContent>
      </Card>

      <Card className="border-slate-800/80 bg-slate-900/75 backdrop-blur-xl">
        <CardHeader className="pb-3">
          <CardTitle className="text-sm font-semibold text-white">Operator Readiness</CardTitle>
          <CardDescription className="text-xs">Live broker &amp; security snapshot</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2.5 text-xs">
          <div className="flex items-center justify-between border-b border-slate-800/80 pb-2">
            <span className="text-slate-400">Groww TOTP</span>
            <Badge variant={health.brokersConnected ? 'success' : 'warning'}>
              {health.brokersConnected ? 'Connected' : 'Pending'}
            </Badge>
          </div>
          <div className="flex items-center justify-between border-b border-slate-800/80 pb-2">
            <span className="text-slate-400">Upstox OAuth</span>
            <Badge variant={health.upstoxTrading ? 'success' : 'default'}>
              {health.upstoxTrading ? 'Trading Ready' : 'Not Linked'}
            </Badge>
          </div>
          <div className="flex items-center justify-between border-b border-slate-800/80 pb-2">
            <span className="text-slate-400">Operator 2FA</span>
            <Badge variant={health.twoFactorEnabled ? 'success' : 'warning'}>
              {health.twoFactorEnabled ? 'Enabled' : 'Disabled'}
            </Badge>
          </div>
          <div className="flex items-center justify-between border-b border-slate-800/80 pb-2">
            <span className="text-slate-400">Passkeys</span>
            <Badge variant={health.passkeyCount > 0 ? 'success' : 'default'}>
              {health.passkeyCount} Active
            </Badge>
          </div>
          <div className="flex items-center justify-between border-b border-slate-800/80 pb-2">
            <span className="text-slate-400">Daily Loss Cap</span>
            <span className="font-mono text-emerald-300">{health.maxDailyLossPct}%</span>
          </div>
          <div className="flex items-center justify-between pb-1">
            <span className="text-slate-400">Max Positions</span>
            <span className="font-mono text-sky-300">{health.maxPositions}</span>
          </div>
          <div className="pt-1 flex flex-col gap-2">
            <Link to="/live-trading">
              <Button variant="outline" size="sm" className="w-full justify-between text-xs">
                Open Live Trading Desk
                <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            </Link>
            <Link to="/profile">
              <Button variant="outline" size="sm" className="w-full justify-between text-xs">
                Profile &amp; Devices
                <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            </Link>
          </div>
        </CardContent>
      </Card>
    </aside>
  );
}
