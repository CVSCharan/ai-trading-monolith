import { fetchJson } from './api';

export interface PasskeyItem {
  id: string;
  name: string | null;
  deviceType: string | null;
  backedUp: boolean | null;
  transports: string | null;
  createdAt: string;
}

export interface PasskeyCapabilities {
  supported: boolean;
  platformAvailable: boolean;
  conditionalGet: boolean;
  isMobile: boolean;
  methodLabel: string;
}

type PublicKeyCredentialWithModern = typeof PublicKeyCredential & {
  getClientCapabilities?: () => Promise<Record<string, boolean>>;
  parseCreationOptionsFromJSON?: (json: Record<string, unknown>) => PublicKeyCredentialCreationOptions;
  parseRequestOptionsFromJSON?: (json: Record<string, unknown>) => PublicKeyCredentialRequestOptions;
  signalUnknownCredential?: (opts: { rpId: string; credentialId: string }) => Promise<void>;
  isConditionalMediationAvailable?: () => Promise<boolean>;
};

function base64UrlToBuffer(base64url: string): ArrayBuffer {
  const pad = base64url.length % 4 === 0 ? '' : '='.repeat(4 - (base64url.length % 4));
  const base64 = base64url.replace(/-/g, '+').replace(/_/g, '/') + pad;
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes.buffer;
}

function bufferToBase64Url(buf: ArrayBuffer | null | undefined): string {
  if (!buf) return '';
  const bytes = new Uint8Array(buf);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function detectDeviceMethodLabel(): { isMobile: boolean; methodLabel: string } {
  if (typeof navigator === 'undefined') {
    return { isMobile: false, methodLabel: 'Passkey' };
  }
  const ua = navigator.userAgent || '';
  const isIOS = /iPhone|iPad|iPod/i.test(ua);
  const isAndroid = /Android/i.test(ua);
  const isMobile = isIOS || isAndroid || /webOS|BlackBerry|IEMobile|Opera Mini/i.test(ua);

  if (isIOS) return { isMobile: true, methodLabel: 'Face ID / Touch ID' };
  if (isAndroid) return { isMobile: true, methodLabel: 'Device Biometrics' };
  if (/Macintosh|Mac OS X/i.test(ua)) return { isMobile: false, methodLabel: 'Touch ID / Passkey' };
  if (/Windows/i.test(ua)) return { isMobile: false, methodLabel: 'Windows Hello / Passkey' };
  return { isMobile, methodLabel: 'Passkey' };
}

export async function getPasskeyCapabilities(): Promise<PasskeyCapabilities> {
  const { isMobile, methodLabel } = detectDeviceMethodLabel();
  if (typeof window === 'undefined' || !window.PublicKeyCredential) {
    return { supported: false, platformAvailable: false, conditionalGet: false, isMobile, methodLabel };
  }

  const pkc = window.PublicKeyCredential as PublicKeyCredentialWithModern;
  let platformAvailable = false;
  let conditionalGet = false;

  try {
    if (typeof pkc.getClientCapabilities === 'function') {
      const caps = await pkc.getClientCapabilities();
      platformAvailable = Boolean(caps.passkeyPlatformAuthenticator ?? caps.userVerifyingPlatformAuthenticator);
      conditionalGet = Boolean(caps.conditionalGet);
    } else {
      platformAvailable = await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
      conditionalGet =
        typeof pkc.isConditionalMediationAvailable === 'function'
          ? await pkc.isConditionalMediationAvailable()
          : false;
    }
  } catch {
    platformAvailable = false;
    conditionalGet = false;
  }

  return {
    supported: true,
    platformAvailable,
    conditionalGet,
    isMobile,
    methodLabel,
  };
}

function parseCreationOptions(json: Record<string, unknown>): PublicKeyCredentialCreationOptions {
  const pkc = window.PublicKeyCredential as PublicKeyCredentialWithModern;
  if (typeof pkc.parseCreationOptionsFromJSON === 'function') {
    return pkc.parseCreationOptionsFromJSON(json);
  }
  const userObj = json.user as Record<string, unknown>;
  const exclude = (json.excludeCredentials as Array<Record<string, unknown>> | undefined) ?? [];
  return {
    ...(json as unknown as PublicKeyCredentialCreationOptions),
    challenge: base64UrlToBuffer(String(json.challenge)),
    user: {
      ...(userObj as unknown as PublicKeyCredentialUserEntity),
      id: base64UrlToBuffer(String(userObj.id)),
    },
    excludeCredentials: exclude.map((c) => ({
      ...(c as unknown as PublicKeyCredentialDescriptor),
      id: base64UrlToBuffer(String(c.id)),
    })),
  };
}

function parseRequestOptions(json: Record<string, unknown>): PublicKeyCredentialRequestOptions {
  const pkc = window.PublicKeyCredential as PublicKeyCredentialWithModern;
  if (typeof pkc.parseRequestOptionsFromJSON === 'function') {
    return pkc.parseRequestOptionsFromJSON(json);
  }
  const allow = (json.allowCredentials as Array<Record<string, unknown>> | undefined) ?? [];
  return {
    ...(json as unknown as PublicKeyCredentialRequestOptions),
    challenge: base64UrlToBuffer(String(json.challenge)),
    allowCredentials: allow.map((c) => ({
      ...(c as unknown as PublicKeyCredentialDescriptor),
      id: base64UrlToBuffer(String(c.id)),
    })),
  };
}

function serializeCredential(cred: PublicKeyCredential): Record<string, unknown> {
  const withToJson = cred as PublicKeyCredential & { toJSON?: () => Record<string, unknown> };
  if (typeof withToJson.toJSON === 'function') {
    return withToJson.toJSON();
  }
  const resp = cred.response as AuthenticatorAttestationResponse & AuthenticatorAssertionResponse;
  return {
    id: cred.id,
    rawId: bufferToBase64Url(cred.rawId),
    type: cred.type,
    authenticatorAttachment: cred.authenticatorAttachment ?? undefined,
    clientExtensionResults: cred.getClientExtensionResults(),
    response: {
      clientDataJSON: bufferToBase64Url(resp.clientDataJSON),
      ...(resp.attestationObject ? { attestationObject: bufferToBase64Url(resp.attestationObject) } : {}),
      ...(resp.authenticatorData ? { authenticatorData: bufferToBase64Url(resp.authenticatorData) } : {}),
      ...(resp.signature ? { signature: bufferToBase64Url(resp.signature) } : {}),
      ...(resp.userHandle ? { userHandle: bufferToBase64Url(resp.userHandle) } : {}),
    },
  };
}

export async function registerDevicePasskey(opts?: {
  mode?: 'platform' | 'cross-platform' | 'auto';
  name?: string;
}): Promise<{ ok: true; id: string; name: string }> {
  const { options, challengeToken } = await fetchJson<{
    options: Record<string, unknown>;
    challengeToken: string;
  }>('/api/auth/passkey/register/options', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ mode: opts?.mode }),
  });

  const publicKey = parseCreationOptions(options);
  const credential = (await navigator.credentials.create({ publicKey })) as PublicKeyCredential | null;
  if (!credential) {
    throw new Error('Passkey creation was cancelled');
  }

  const encoded = serializeCredential(credential);
  try {
    return await fetchJson<{ ok: true; id: string; name: string }>('/api/auth/passkey/register/verify', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        challengeToken,
        name: opts?.name,
        credential: encoded,
      }),
    });
  } catch (err) {
    const pkc = window.PublicKeyCredential as PublicKeyCredentialWithModern;
    if (typeof pkc.signalUnknownCredential === 'function' && publicKey.rp?.id && typeof encoded.id === 'string') {
      await pkc.signalUnknownCredential({ rpId: publicKey.rp.id, credentialId: encoded.id }).catch(() => {});
    }
    throw err;
  }
}

export async function getPasskeyAuthOptions(opts?: {
  email?: string;
}): Promise<{
  options: Record<string, unknown>;
  challengeToken: string;
  hasPasskey: boolean;
  userExists: boolean;
}> {
  return await fetchJson('/api/auth/passkey/authenticate/options', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: opts?.email }),
  });
}

export async function authenticateWithPasskey(opts?: {
  email?: string;
  options?: Record<string, unknown>;
  challengeToken?: string;
  mediation?: CredentialMediationRequirement;
  signal?: AbortSignal;
}): Promise<{ ok: true; user: { id: string; email: string; name: string } }> {
  let options = opts?.options;
  let challengeToken = opts?.challengeToken;

  if (!options || !challengeToken) {
    const res = await getPasskeyAuthOptions({ email: opts?.email });
    options = res.options;
    challengeToken = res.challengeToken;
  }

  const publicKey = parseRequestOptions(options);
  const credential = (await navigator.credentials.get({
    publicKey,
    mediation: opts?.mediation,
    signal: opts?.signal,
  })) as PublicKeyCredential | null;

  if (!credential) {
    throw new Error('Passkey sign-in was cancelled');
  }

  const encoded = serializeCredential(credential);
  try {
    return await fetchJson<{ ok: true; user: { id: string; email: string; name: string } }>(
      '/api/auth/passkey/authenticate/verify',
      {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          challengeToken,
          credential: encoded,
        }),
      },
    );
  } catch (err) {
    const pkc = window.PublicKeyCredential as PublicKeyCredentialWithModern;
    if (typeof pkc.signalUnknownCredential === 'function' && publicKey.rpId && typeof encoded.id === 'string') {
      await pkc.signalUnknownCredential({ rpId: publicKey.rpId, credentialId: encoded.id }).catch(() => {});
    }
    throw err;
  }
}
