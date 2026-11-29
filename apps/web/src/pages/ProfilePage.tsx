// ============================================
// ProfilePage (S14-004: Profile, Active Devices (Max 3) & Password)
// ============================================

import { useEffect, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { KeyRound, Laptop, LogOut, ShieldCheck, Smartphone, Trash2, UserCircle2 } from 'lucide-react';
import { RoleGuard } from '../components/AuthGuard';
import { Alert } from '../components/ui/alert';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/card';
import { Input } from '../components/ui/input';
import { useAuth } from '../context/AuthContext';
import { QueryErrorState } from '../components/ui/query-feedback';
import { toast } from '../components/ui/use-toast';
import { fetchJson } from '../lib/api';
import { getDeviceMetadata } from '../lib/device';

interface SessionItem {
  id: string;
  ipAddress?: string | null;
  userAgent?: string | null;
  deviceId?: string | null;
  deviceName?: string | null;
  platform?: string | null;
  createdAt: string;
  updatedAt: string;
  expiresAt: string;
  isCurrent: boolean;
}

interface RegisteredDeviceItem {
  id: string;
  deviceId: string;
  deviceName: string;
  platform: string;
  pushEnabled: boolean;
  lastIp: string | null;
  lastSeenAt: string;
  isCurrent: boolean;
}

function summarizeUserAgent(ua?: string | null): string {
  if (!ua) return 'Unknown Device';
  if (ua.includes('Chrome')) return 'Chrome Browser';
  if (ua.includes('Firefox')) return 'Firefox Browser';
  if (ua.includes('Safari')) return 'Safari Browser';
  if (ua.includes('curl')) return 'CLI / API Client';
  return ua.slice(0, 40);
}

export function ProfilePage() {
  const { user, isDemo, logout } = useAuth();
  const [displayName, setDisplayName] = useState(user?.name ?? '');
  const [timezone, setTimezone] = useState('Asia/Kolkata');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [feedback, setFeedback] = useState<{ variant: 'info' | 'danger' | 'success'; text: string } | null>(null);

  const { error: profileError } = useQuery({
    queryKey: ['user-profile'],
    queryFn: async () => {
      const data = await fetchJson<{
        profile?: { displayName?: string | null; timezone?: string | null } | null;
      }>('/api/user/profile', { credentials: 'include' });
      if (data.profile?.displayName) setDisplayName(data.profile.displayName);
      if (data.profile?.timezone) setTimezone(data.profile.timezone);
      return data;
    },
  });

  const { data: sessionsData, refetch: refetchSessions, error: sessionsError } = useQuery<{
    maxSessions: number;
    sessions: SessionItem[];
  }>({
    queryKey: ['auth-sessions'],
    queryFn: () => fetchJson<{ maxSessions: number; sessions: SessionItem[] }>('/api/auth/sessions', { credentials: 'include' }),
  });

  const { data: devicesData, refetch: refetchDevices } = useQuery<{ items: RegisteredDeviceItem[] }>({
    queryKey: ['auth-devices'],
    queryFn: () => fetchJson<{ items: RegisteredDeviceItem[] }>('/api/auth/devices', { credentials: 'include' }),
    retry: false,
  });

  useEffect(() => {
    const meta = getDeviceMetadata();
    void fetchJson('/api/auth/devices/register', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(meta),
    })
      .then(() => {
        void refetchDevices();
      })
      .catch(() => {
        // Non-blocking device registration
      });
  }, [refetchDevices]);

  const revokeDeviceMutation = useMutation({
    mutationFn: (deviceId: string) =>
      fetchJson(`/api/auth/devices/${encodeURIComponent(deviceId)}`, {
        method: 'DELETE',
        credentials: 'include',
      }),
    onSuccess: () => {
      toast({ title: 'Device revoked', description: 'Device registration and push token cleared.', variant: 'default' });
      void refetchDevices();
    },
    onError: (e: Error) => setFeedback({ variant: 'danger', text: e.message }),
  });

  const saveProfileMutation = useMutation({
    mutationFn: () =>
      fetchJson('/api/user/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ displayName, timezone }),
      }),
    onSuccess: () => {
      setFeedback({ variant: 'success', text: 'Profile updated.' });
      toast({ title: 'Profile updated', description: 'Display name and timezone saved.', variant: 'success' });
    },
    onError: (e: Error) => setFeedback({ variant: 'danger', text: e.message }),
  });

  const revokeSessionMutation = useMutation({
    mutationFn: (id: string) =>
      fetchJson(`/api/auth/sessions/${id}`, {
        method: 'DELETE',
        credentials: 'include',
      }),
    onSuccess: () => {
      setFeedback({ variant: 'info', text: 'Device session revoked.' });
      toast({ title: 'Session revoked', description: 'Selected device has been signed out.', variant: 'default' });
      void refetchSessions();
    },
    onError: (e: Error) => setFeedback({ variant: 'danger', text: e.message }),
  });

  const logoutAllMutation = useMutation({
    mutationFn: () =>
      fetchJson('/api/auth/logout-all', {
        method: 'POST',
        credentials: 'include',
      }),
    onSuccess: async () => {
      toast({ title: 'Signed out everywhere', description: 'All active sessions have been revoked.', variant: 'default' });
      await logout();
    },
    onError: (e: Error) => setFeedback({ variant: 'danger', text: e.message }),
  });

  const changePasswordMutation = useMutation({
    mutationFn: async () => {
      if (newPassword !== confirmPassword) {
        throw new Error('New passwords do not match.');
      }
      return fetchJson<{ message?: string }>('/api/auth/change-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
    },
    onSuccess: () => {
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      toast({ title: 'Password updated', description: 'Your account password has been changed.', variant: 'success' });
      setFeedback({ variant: 'success', text: 'Password updated successfully.' });
    },
    onError: (e: Error) => setFeedback({ variant: 'danger', text: e.message }),
  });

  const sessions = sessionsData?.sessions ?? [];
  const maxSessions = sessionsData?.maxSessions ?? 3;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-white flex items-center gap-2">
            <UserCircle2 className="h-6 w-6 text-sky-400" />
            Profile &amp; Session Security
          </h2>
          <p className="text-sm text-slate-400">
            Account details, active devices (max {maxSessions} concurrent), and password rotation
          </p>
        </div>
        <Badge variant={isDemo ? 'warning' : 'success'}>
          <ShieldCheck className="h-3.5 w-3.5" />
          {user?.role ?? 'SUPER_ADMIN'}
        </Badge>
      </div>

      {feedback && <Alert variant={feedback.variant}>{feedback.text}</Alert>}
      {profileError && <QueryErrorState error={profileError} title="Profile data is unavailable" />}
      {sessionsError && <QueryErrorState error={sessionsError} onRetry={() => void refetchSessions()} title="Active sessions are unavailable" />}

      <div className="grid gap-6 lg:grid-cols-2">
        <RoleGuard role="SUPER_ADMIN" message="Demo account profile is read-only.">
          <Card>
            <CardHeader>
              <CardTitle>Operator Profile</CardTitle>
              <CardDescription>Signed in as {user?.email}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <label className="block text-xs text-slate-400">
                Display Name
                <Input
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="mt-1.5"
                />
              </label>
              <label className="block text-xs text-slate-400">
                Timezone
                <Input
                  value={timezone}
                  onChange={(e) => setTimezone(e.target.value)}
                  className="mt-1.5 font-mono"
                />
              </label>
              <Button
                variant="primary"
                onClick={() => saveProfileMutation.mutate()}
                disabled={saveProfileMutation.isPending || !displayName}
              >
                {saveProfileMutation.isPending ? 'Saving…' : 'Save Profile'}
              </Button>
            </CardContent>
          </Card>
        </RoleGuard>

        <RoleGuard role="SUPER_ADMIN" message="Password changes are disabled for the demo account.">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-indigo-400" />
                Change Password
              </CardTitle>
              <CardDescription>Minimum 8 characters · Verified against current scrypt hash</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <Input
                type="password"
                placeholder="Current password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
              />
              <Input
                type="password"
                placeholder="New password (min 8 chars)"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
              />
              <Input
                type="password"
                placeholder="Confirm new password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
              />
              <Button
                variant="primary"
                onClick={() => changePasswordMutation.mutate()}
                disabled={changePasswordMutation.isPending || !currentPassword || newPassword.length < 8}
              >
                {changePasswordMutation.isPending ? 'Updating…' : 'Update Password'}
              </Button>
            </CardContent>
          </Card>
        </RoleGuard>
      </div>

      <Card>
        <CardHeader className="flex-row flex-wrap items-center justify-between gap-3 space-y-0">
          <div>
            <CardTitle className="flex items-center gap-2">
              <Laptop className="h-4 w-4 text-emerald-400" />
              Active Devices ({sessions.length} / {maxSessions} max)
            </CardTitle>
            <CardDescription>
              Logging in on a 4th device automatically revokes the oldest session
            </CardDescription>
          </div>
          <Button
            variant="danger"
            size="sm"
            onClick={() => logoutAllMutation.mutate()}
            disabled={logoutAllMutation.isPending}
          >
            <LogOut className="h-3.5 w-3.5" />
            Log Out All Devices
          </Button>
        </CardHeader>
        <CardContent>
          {sessionsError && !sessionsData ? null : sessions.length === 0 ? (
            <p className="text-xs text-slate-400">No active sessions found.</p>
          ) : (
            <div className="space-y-2.5">
              {sessions.map((s) => (
                <div
                  key={s.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/60 px-4 py-3 text-xs"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-white">
                        {s.deviceName || summarizeUserAgent(s.userAgent)}
                      </span>
                      {s.platform && <Badge variant="default">{s.platform}</Badge>}
                      {s.isCurrent && <Badge variant="success">Current Device</Badge>}
                    </div>
                    <div className="font-mono text-slate-400">
                      IP: {s.ipAddress ?? '—'} · Expires: {new Date(s.expiresAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}
                    </div>
                  </div>

                  {!s.isCurrent && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => revokeSessionMutation.mutate(s.id)}
                      disabled={revokeSessionMutation.isPending}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Revoke
                    </Button>
                  )}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex-row flex-wrap items-center justify-between gap-3 space-y-0">
          <div>
            <CardTitle className="flex items-center gap-2">
              <Smartphone className="h-4 w-4 text-sky-400" />
              Registered Devices (FCM-Ready Registry)
            </CardTitle>
            <CardDescription>
              Persistent device IDs tracked via X-Device-Id for session attribution and push alert routing
            </CardDescription>
          </div>
          <Badge variant="info">{devicesData?.items.length ?? 0} Active</Badge>
        </CardHeader>
        <CardContent>
          {(devicesData?.items.length ?? 0) === 0 ? (
            <p className="text-xs text-slate-400">No devices registered yet.</p>
          ) : (
            <div className="space-y-2.5">
              {devicesData?.items.map((d) => (
                <div
                  key={d.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/60 px-4 py-3 text-xs"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-white">{d.deviceName}</span>
                      <Badge variant="default">{d.platform}</Badge>
                      {d.isCurrent && <Badge variant="success">This Device</Badge>}
                      {d.pushEnabled && <Badge variant="info">Push Ready</Badge>}
                    </div>
                    <div className="font-mono text-slate-400">
                      ID: {d.deviceId.slice(0, 8)}… · IP: {d.lastIp ?? '—'} · Last seen:{' '}
                      {new Date(d.lastSeenAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}
                    </div>
                  </div>
                  {!d.isCurrent && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => revokeDeviceMutation.mutate(d.deviceId)}
                      disabled={revokeDeviceMutation.isPending}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Revoke
                    </Button>
                  )}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
