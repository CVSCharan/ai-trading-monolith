// ============================================
// SettingsPage — shell: section navigation + health rail
// Section bodies live in ./settings/*Settings.tsx
// ============================================

import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Activity, ShieldAlert, ShieldCheck, Sparkles } from 'lucide-react';
import { PageFrame } from '../components/layout/PageFrame';
import { SettingsRail } from '../components/SettingsRail';
import { PageGuide } from '../components/ui/PageGuide';
import { useThreeEffects } from '../context/EffectsPreferenceContext';
import { fetchJson } from '../lib/api';
import {
  BrokersSettings,
  type GrowwStatusResponse,
  type UpstoxStatusResponse,
} from './settings/BrokersSettings';
import { RiskSettings } from './settings/RiskSettings';
import { SecuritySettings, type TwoFactorStatusResponse } from './settings/SecuritySettings';
import { AppearanceSettings } from './settings/AppearanceSettings';

const SETTINGS_SECTIONS = [
  { key: 'brokers', to: '/settings/brokers', label: 'Brokers (Groww & Upstox)', icon: Activity },
  { key: 'risk', to: '/settings/risk', label: 'Risk Guardrails', icon: ShieldAlert },
  { key: 'security', to: '/settings/security', label: 'Security & 2FA', icon: ShieldCheck },
  { key: 'appearance', to: '/settings/appearance', label: 'Appearance & Effects', icon: Sparkles },
] as const;

type SettingsSection = (typeof SETTINGS_SECTIONS)[number]['key'];

const SECTION_COPY: Record<SettingsSection, { title: string; subtitle: string }> = {
  brokers: {
    title: 'Broker Connections',
    subtitle: 'Link Groww TOTP and Upstox tokens for market data and order execution',
  },
  risk: {
    title: 'Risk Guardrails',
    subtitle: 'Plain-English limits the server enforces on every paper and live session',
  },
  security: {
    title: 'Security & Passkeys',
    subtitle: 'Two-factor authentication and biometric passkeys for live trading access',
  },
  appearance: {
    title: 'Appearance & Effects',
    subtitle: 'Visual effects and table density stored only in this browser',
  },
};

export function SettingsPage() {
  const { section } = useParams<{ section?: string }>();
  // Track active appearance section so AppearanceSettings reads the right context
  const { threeEnabled, setThreeEnabled, compactDensity, setCompactDensity } = useThreeEffects();
  const activeSection: SettingsSection = SETTINGS_SECTIONS.some((s) => s.key === section)
    ? (section as SettingsSection)
    : 'brokers';

  const { data: growwStatus } = useQuery<GrowwStatusResponse>({
    queryKey: ['groww-status'],
    queryFn: () => fetchJson<GrowwStatusResponse>('/api/groww/status', { credentials: 'include' }),
  });

  const { data: upstoxStatus } = useQuery<UpstoxStatusResponse>({
    queryKey: ['upstox-status'],
    queryFn: () => fetchJson<UpstoxStatusResponse>('/api/upstox/status', { credentials: 'include' }),
  });

  const { data: twoFactorStatus } = useQuery<TwoFactorStatusResponse>({
    queryKey: ['2fa-status'],
    queryFn: () => fetchJson<TwoFactorStatusResponse>('/api/auth/2fa/status', { credentials: 'include' }),
  });

  const { data: passkeysRes } = useQuery<{ items: Array<{ id: string }> }>({
    queryKey: ['passkey-list'],
    queryFn: () => fetchJson('/api/auth/passkey/list', { credentials: 'include' }),
    retry: false,
  });

  const { data: profileRes } = useQuery<{
    profile?: { riskLimits?: { maxDailyLossPct?: number; maxPositions?: number } };
  }>({
    queryKey: ['user-profile'],
    queryFn: () => fetchJson('/api/user/profile', { credentials: 'include' }),
  });

  const copy = SECTION_COPY[activeSection];

  return (
    <PageFrame pattern="split">
      <div>
        <h2 className="text-2xl font-semibold tracking-tight text-white">{copy.title}</h2>
        <p className="text-sm text-slate-400">{copy.subtitle}</p>
      </div>

      <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Settings sections">
        {SETTINGS_SECTIONS.map((s) => {
          const Icon = s.icon;
          const isActive = activeSection === s.key;
          return (
            <Link
              key={s.key}
              to={s.to}
              role="tab"
              aria-selected={isActive}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                isActive
                  ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40'
                  : 'bg-slate-900/60 text-slate-400 border border-slate-800 hover:text-slate-200'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {s.label}
            </Link>
          );
        })}
      </div>

      <PageGuide
        pageId="settings"
        summary="Connect brokers, set daily loss limits, enroll Face ID / Passkeys + 2FA, and customize display density."
        steps={[
          'Link Groww / Upstox tokens in Brokers (keep Live disabled until burn-in is done).',
          'Set max daily loss % and max open positions in Risk Guardrails.',
          'Enroll a Passkey + Authenticator 2FA in Security before enabling live orders.',
        ]}
      />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px] items-start">
        <div className="min-w-0 space-y-6">
          {activeSection === 'brokers' && <BrokersSettings />}
          {activeSection === 'risk' && <RiskSettings />}
          {activeSection === 'security' && <SecuritySettings />}
          {activeSection === 'appearance' && <AppearanceSettings />}
        </div>

        <SettingsRail
          activeSection={activeSection}
          sections={SETTINGS_SECTIONS}
          health={{
            brokersConnected: Boolean(growwStatus?.connected),
            upstoxTrading: Boolean(upstoxStatus?.tradingConnected),
            twoFactorEnabled: Boolean(twoFactorStatus?.enabled),
            passkeyCount: passkeysRes?.items.length ?? 0,
            maxDailyLossPct: profileRes?.profile?.riskLimits?.maxDailyLossPct ?? 2,
            maxPositions: profileRes?.profile?.riskLimits?.maxPositions ?? 3,
          }}
        />
      </div>
    </PageFrame>
  );
}
