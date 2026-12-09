export interface DeviceSecurityConfig {
  enabled: boolean;
  pinHash: string;
  pinSalt: string;
  hashAlgo: 'pbkdf2-v1' | 'sha256-v1';
  pinLength: number;
  biometricEnabled: boolean;
  biometricCredentialId?: string;
  autoLockOnBackground: boolean;
  accountIdentifier?: string;
  updatedAt: string;
}

interface SecurityAttemptsState {
  attempts: number;
  lockedUntilMs: number;
}

const SECURITY_CONFIG_KEY = 'deeniyat_device_security_v1';
const SECURITY_ATTEMPTS_KEY = 'deeniyat_security_attempts_v1';
const MAX_PIN_ATTEMPTS = 5;
const LOCKOUT_DURATION_MS = 30 * 1000;

function bufferToHex(buf: ArrayBuffer | Uint8Array): string {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function bufferToBase64Url(buf: ArrayBuffer | Uint8Array): string {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToUint8Array(b64url: string): Uint8Array {
  const pad = '='.repeat((4 - (b64url.length % 4)) % 4);
  const b64 = (b64url + pad).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(b64);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) {
    out[i] = raw.charCodeAt(i);
  }
  return out;
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export function normalizePinDigits(raw: string): string {
  const bnDigits = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];
  return String(raw || '')
    .replace(/[০-৯]/g, (d) => String(bnDigits.indexOf(d)))
    .replace(/[^0-9]/g, '');
}

async function derivePinHash(
  pin: string,
  saltHex: string
): Promise<{ hash: string; algo: 'pbkdf2-v1' | 'sha256-v1' }> {
  const cleanPin = normalizePinDigits(pin);
  const enc = new TextEncoder();
  const payload = enc.encode(`deeniyat_pin:${saltHex}:${cleanPin}`);

  try {
    if (crypto?.subtle && typeof crypto.subtle.importKey === 'function') {
      const keyMaterial = await crypto.subtle.importKey(
        'raw',
        enc.encode(cleanPin),
        { name: 'PBKDF2' },
        false,
        ['deriveBits']
      );
      const saltBytes = enc.encode(`deeniyat_salt:${saltHex}`);
      const bits = await crypto.subtle.deriveBits(
        {
          name: 'PBKDF2',
          salt: saltBytes,
          iterations: 50000,
          hash: 'SHA-256',
        },
        keyMaterial,
        256
      );
      return { hash: bufferToHex(bits), algo: 'pbkdf2-v1' };
    }
  } catch {
    // Fallback to SHA-256 below if PBKDF2 is unavailable in legacy WebView
  }

  const digest = await crypto.subtle.digest('SHA-256', payload);
  return { hash: bufferToHex(digest), algo: 'sha256-v1' };
}

export function getSecurityConfig(): DeviceSecurityConfig | null {
  try {
    const raw = localStorage.getItem(SECURITY_CONFIG_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as DeviceSecurityConfig;
    if (parsed && parsed.enabled && parsed.pinHash && parsed.pinSalt) {
      return parsed;
    }
  } catch {}
  return null;
}

export function isSecurityEnabled(): boolean {
  return Boolean(getSecurityConfig()?.enabled);
}

export function getPinLockoutStatus(): SecurityAttemptsState {
  try {
    const raw = localStorage.getItem(SECURITY_ATTEMPTS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as SecurityAttemptsState;
      const now = Date.now();
      if (parsed.lockedUntilMs && parsed.lockedUntilMs > now) {
        return {
          attempts: Number(parsed.attempts) || MAX_PIN_ATTEMPTS,
          lockedUntilMs: Number(parsed.lockedUntilMs),
        };
      }
      if (parsed.lockedUntilMs && parsed.lockedUntilMs <= now) {
        localStorage.removeItem(SECURITY_ATTEMPTS_KEY);
        return { attempts: 0, lockedUntilMs: 0 };
      }
      return { attempts: Number(parsed.attempts) || 0, lockedUntilMs: 0 };
    }
  } catch {}
  return { attempts: 0, lockedUntilMs: 0 };
}

function savePinAttemptsState(state: SecurityAttemptsState) {
  try {
    if (state.attempts === 0 && state.lockedUntilMs === 0) {
      localStorage.removeItem(SECURITY_ATTEMPTS_KEY);
    } else {
      localStorage.setItem(SECURITY_ATTEMPTS_KEY, JSON.stringify(state));
    }
  } catch {}
}

export async function setupPinSecurity(
  pin: string,
  opts?: {
    credentialId?: string;
    autoLockOnBackground?: boolean;
    accountIdentifier?: string;
  }
): Promise<DeviceSecurityConfig> {
  const cleanPin = normalizePinDigits(pin);
  if (cleanPin.length < 4 || cleanPin.length > 6) {
    throw new Error('পিন অবশ্যই ৪ থেকে ৬ সংখ্যার হতে হবে।');
  }
  const saltBytes = new Uint8Array(16);
  crypto.getRandomValues(saltBytes);
  const pinSalt = bufferToHex(saltBytes);
  const { hash: pinHash, algo } = await derivePinHash(cleanPin, pinSalt);
  const existing = getSecurityConfig();

  const credentialId = opts?.credentialId ?? existing?.biometricCredentialId;
  const config: DeviceSecurityConfig = {
    enabled: true,
    pinHash,
    pinSalt,
    hashAlgo: algo,
    pinLength: cleanPin.length,
    biometricEnabled: Boolean(credentialId),
    biometricCredentialId: credentialId || undefined,
    autoLockOnBackground: opts?.autoLockOnBackground ?? existing?.autoLockOnBackground ?? true,
    accountIdentifier: opts?.accountIdentifier ?? existing?.accountIdentifier,
    updatedAt: new Date().toISOString(),
  };

  localStorage.setItem(SECURITY_CONFIG_KEY, JSON.stringify(config));
  savePinAttemptsState({ attempts: 0, lockedUntilMs: 0 });
  return config;
}

export function updateSecurityPreferences(patch: {
  autoLockOnBackground?: boolean;
  accountIdentifier?: string;
}): DeviceSecurityConfig | null {
  const current = getSecurityConfig();
  if (!current) return null;
  const next: DeviceSecurityConfig = {
    ...current,
    ...patch,
    updatedAt: new Date().toISOString(),
  };
  localStorage.setItem(SECURITY_CONFIG_KEY, JSON.stringify(next));
  return next;
}

export function attachBiometricToSecurity(credentialId: string): DeviceSecurityConfig | null {
  const current = getSecurityConfig();
  if (!current) return null;
  const next: DeviceSecurityConfig = {
    ...current,
    biometricEnabled: true,
    biometricCredentialId: credentialId,
    updatedAt: new Date().toISOString(),
  };
  localStorage.setItem(SECURITY_CONFIG_KEY, JSON.stringify(next));
  return next;
}

export function removeBiometricFromSecurity(): DeviceSecurityConfig | null {
  const current = getSecurityConfig();
  if (!current) return null;
  const next: DeviceSecurityConfig = {
    ...current,
    biometricEnabled: false,
    biometricCredentialId: undefined,
    updatedAt: new Date().toISOString(),
  };
  localStorage.setItem(SECURITY_CONFIG_KEY, JSON.stringify(next));
  return next;
}

export function disableSecurity(): void {
  try {
    localStorage.removeItem(SECURITY_CONFIG_KEY);
    localStorage.removeItem(SECURITY_ATTEMPTS_KEY);
  } catch {}
}

export async function verifyPin(
  pinInput: string
): Promise<{ ok: boolean; remainingAttempts?: number; lockedUntilMs?: number }> {
  const config = getSecurityConfig();
  if (!config) return { ok: true };

  const status = getPinLockoutStatus();
  if (status.lockedUntilMs > Date.now()) {
    return { ok: false, remainingAttempts: 0, lockedUntilMs: status.lockedUntilMs };
  }

  const cleanPin = normalizePinDigits(pinInput);
  if (!cleanPin) {
    return { ok: false, remainingAttempts: MAX_PIN_ATTEMPTS - status.attempts };
  }

  let computedHash = '';
  if (config.hashAlgo === 'sha256-v1') {
    const enc = new TextEncoder();
    const digest = await crypto.subtle.digest(
      'SHA-256',
      enc.encode(`deeniyat_pin:${config.pinSalt}:${cleanPin}`)
    );
    computedHash = bufferToHex(digest);
  } else {
    const res = await derivePinHash(cleanPin, config.pinSalt);
    computedHash = res.hash;
  }

  if (constantTimeEqual(computedHash, config.pinHash)) {
    savePinAttemptsState({ attempts: 0, lockedUntilMs: 0 });
    return { ok: true };
  }

  const nextAttempts = status.attempts + 1;
  if (nextAttempts >= MAX_PIN_ATTEMPTS) {
    const lockedUntilMs = Date.now() + LOCKOUT_DURATION_MS;
    savePinAttemptsState({ attempts: nextAttempts, lockedUntilMs });
    return { ok: false, remainingAttempts: 0, lockedUntilMs };
  }

  savePinAttemptsState({ attempts: nextAttempts, lockedUntilMs: 0 });
  return { ok: false, remainingAttempts: MAX_PIN_ATTEMPTS - nextAttempts };
}

export async function checkBiometricSupport(): Promise<{
  supported: boolean;
  platformAvailable: boolean;
  isFramed: boolean;
}> {
  const isFramed = (() => {
    try {
      return window.self !== window.top;
    } catch {
      return true;
    }
  })();

  if (
    typeof window === 'undefined' ||
    !window.PublicKeyCredential ||
    !navigator.credentials
  ) {
    return { supported: false, platformAvailable: false, isFramed };
  }

  try {
    const available = await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
    return { supported: true, platformAvailable: Boolean(available), isFramed };
  } catch {
    return { supported: true, platformAvailable: false, isFramed };
  }
}

export async function registerDeviceBiometric(
  userLabel = 'মক্তব ব্যবহারকারী'
): Promise<{ credentialId: string }> {
  if (typeof window === 'undefined' || !window.PublicKeyCredential || !navigator.credentials) {
    throw new Error('এই ব্রাউজার বা ডিভাইসে ফিঙ্গারপ্রিন্ট / বায়োমেট্রিক সাপোর্ট পাওয়া যায়নি।');
  }

  const challenge = new Uint8Array(32);
  crypto.getRandomValues(challenge);
  const userId = new Uint8Array(16);
  crypto.getRandomValues(userId);

  const hostname = window.location.hostname;
  const rpConfig: PublicKeyCredentialRpEntity =
    hostname && hostname !== 'localhost' && !/^\d+\.\d+\.\d+\.\d+$/.test(hostname)
      ? { name: 'দ্বীনিয়াত মক্তব সাতক্ষীরা', id: hostname }
      : { name: 'দ্বীনিয়াত মক্তব সাতক্ষীরা' };

  try {
    const cred = (await navigator.credentials.create({
      publicKey: {
        challenge,
        rp: rpConfig,
        user: {
          id: userId,
          name: userLabel.slice(0, 64) || 'maktab-user',
          displayName: userLabel.slice(0, 64) || 'মক্তব ব্যবহারকারী',
        },
        pubKeyCredParams: [
          { type: 'public-key', alg: -7 },
          { type: 'public-key', alg: -257 },
        ],
        authenticatorSelection: {
          authenticatorAttachment: 'platform',
          userVerification: 'required',
          residentKey: 'preferred',
        },
        timeout: 60000,
        attestation: 'none',
      },
    })) as PublicKeyCredential | null;

    if (!cred || !cred.rawId) {
      throw new Error('ফিঙ্গারপ্রিন্ট নিবন্ধন সম্পন্ন হয়নি।');
    }

    return { credentialId: bufferToBase64Url(cred.rawId) };
  } catch (err: any) {
    const name = String(err?.name || '');
    const msg = String(err?.message || '');
    if (name === 'NotAllowedError') {
      throw new Error(
        'ফিঙ্গারপ্রিন্ট অনুমতি পাওয়া যায়নি বা বাতিল করা হয়েছে। সরাসরি Chrome বা ইনস্টল করা অ্যাপ থেকে চেষ্টা করুন।'
      );
    }
    if (name === 'SecurityError' || msg.includes('Permissions Policy') || msg.includes('iframe')) {
      throw new Error(
        'প্রিভিউ ফ্রেমের ভেতরে ফিঙ্গারপ্রিন্ট সীমাবদ্ধ; সরাসরি পাবলিক লিংক বা ইনস্টল করা অ্যাপে এটি পূর্ণভাবে কাজ করবে।'
      );
    }
    throw new Error(msg || 'ফিঙ্গারপ্রিন্ট যুক্ত করা যায়নি। অনুগ্রহ করে পিন ব্যবহার করুন।');
  }
}

export async function verifyDeviceBiometric(
  credentialId: string
): Promise<{ ok: boolean; error?: string }> {
  if (!credentialId) {
    return { ok: false, error: 'ফিঙ্গারপ্রিন্ট সেটআপ পাওয়া যায়নি।' };
  }
  if (typeof window === 'undefined' || !window.PublicKeyCredential || !navigator.credentials) {
    return { ok: false, error: 'এই ডিভাইসে বায়োমেট্রিক সাপোর্ট নেই। অনুগ্রহ করে পিন ব্যবহার করুন।' };
  }

  try {
    const challenge = new Uint8Array(32);
    crypto.getRandomValues(challenge);
    const credIdBytes = base64UrlToUint8Array(credentialId);

    const assertion = (await navigator.credentials.get({
      publicKey: {
        challenge,
        allowCredentials: [
          {
            id: credIdBytes.buffer as ArrayBuffer,
            type: 'public-key',
            transports: ['internal'],
          },
        ],
        userVerification: 'required',
        timeout: 60000,
      },
    })) as PublicKeyCredential | null;

    if (!assertion || !assertion.rawId) {
      return { ok: false, error: 'ফিঙ্গারপ্রিন্ট যাচাই সম্পন্ন হয়নি।' };
    }

    const returnedId = bufferToBase64Url(assertion.rawId);
    if (!constantTimeEqual(returnedId, credentialId)) {
      return { ok: false, error: 'ফিঙ্গারপ্রিন্ট মিলেনি।' };
    }

    const response = assertion.response as AuthenticatorAssertionResponse;
    if (response?.authenticatorData) {
      const authData = new Uint8Array(response.authenticatorData);
      const flags = authData[32] ?? 0;
      const userPresent = (flags & 0x01) !== 0;
      const userVerified = (flags & 0x04) !== 0;
      if (!userPresent || !userVerified) {
        return { ok: false, error: 'ডিভাইস থেকে বায়োমেট্রিক ভেরিফিকেশন নিশ্চিত হয়নি।' };
      }
    }

    savePinAttemptsState({ attempts: 0, lockedUntilMs: 0 });
    return { ok: true };
  } catch (err: any) {
    const name = String(err?.name || '');
    if (name === 'NotAllowedError') {
      return { ok: false, error: 'ফিঙ্গারপ্রিন্ট বাতিল বা ব্যর্থ হয়েছে। পিন দিয়ে প্রবেশ করুন।' };
    }
    return { ok: false, error: err?.message || 'ফিঙ্গারপ্রিন্ট যাচাই করা যায়নি।' };
  }
}
