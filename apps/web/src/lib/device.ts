const DEVICE_ID_STORAGE_KEY = 'aitrader.device_id';

export interface DeviceMetadata {
  deviceId: string;
  deviceName: string;
  platform: 'ios' | 'android' | 'macos' | 'windows' | 'linux' | 'web';
}

export function getOrCreateDeviceId(): string {
  if (typeof window === 'undefined') return 'server';
  try {
    const existing = window.localStorage.getItem(DEVICE_ID_STORAGE_KEY);
    if (existing && existing.length >= 8) return existing;
    const created = typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : `dev-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    window.localStorage.setItem(DEVICE_ID_STORAGE_KEY, created);
    return created;
  } catch {
    return 'ephemeral-device';
  }
}

export function getDeviceMetadata(): DeviceMetadata {
  const deviceId = getOrCreateDeviceId();
  if (typeof navigator === 'undefined') {
    return { deviceId, deviceName: 'Web Terminal', platform: 'web' };
  }

  const ua = navigator.userAgent || '';
  const browser = ua.includes('Edg/')
    ? 'Edge'
    : ua.includes('Chrome') && !ua.includes('Chromium')
      ? 'Chrome'
      : ua.includes('Firefox')
        ? 'Firefox'
        : ua.includes('Safari')
          ? 'Safari'
          : 'Browser';

  if (/iPhone/i.test(ua)) return { deviceId, deviceName: `iPhone · ${browser}`, platform: 'ios' };
  if (/iPad/i.test(ua)) return { deviceId, deviceName: `iPad · ${browser}`, platform: 'ios' };
  if (/Android/i.test(ua)) return { deviceId, deviceName: `Android · ${browser}`, platform: 'android' };
  if (/Macintosh|Mac OS X/i.test(ua)) return { deviceId, deviceName: `Mac · ${browser}`, platform: 'macos' };
  if (/Windows/i.test(ua)) return { deviceId, deviceName: `Windows · ${browser}`, platform: 'windows' };
  if (/Linux/i.test(ua)) return { deviceId, deviceName: `Linux · ${browser}`, platform: 'linux' };
  return { deviceId, deviceName: `Web · ${browser}`, platform: 'web' };
}
