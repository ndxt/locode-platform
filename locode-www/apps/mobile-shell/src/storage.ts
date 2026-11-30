import * as SecureStore from 'expo-secure-store';
import type { LoginMode } from './api';
import { parseAutoLoginCredential, type AutoLoginCredential } from './auto-login';
import { parseShellSettings, type ShellSettings } from './settings';

const TOKEN_KEY = 'locode.mobileShell.authToken';
const AUTO_LOGIN_KEY = 'locode.mobileShell.autoLogin';
const SETTINGS_KEY = 'locode.mobileShell.settings';
const LOGIN_MODE_KEY = 'locode.mobileShell.loginMode';
const LOGIN_META_KEY = 'locode.mobileShell.loginMeta';

export interface StoredLoginMeta {
  loginName?: string;
  userName?: string;
  directoryName?: string;
}

export async function loadStoredToken(): Promise<string | undefined> {
  try {
    const token = await SecureStore.getItemAsync(TOKEN_KEY);
    return token?.trim() || undefined;
  } catch {
    return undefined;
  }
}

export async function saveStoredToken(token: string): Promise<void> {
  await SecureStore.setItemAsync(TOKEN_KEY, token);
}

export async function clearStoredToken(): Promise<void> {
  try {
    await SecureStore.deleteItemAsync(TOKEN_KEY);
  } catch {
    // Signing out still returns to the login screen when the device store is unavailable.
  }
}

export async function loadAutoLoginCredential(): Promise<AutoLoginCredential | undefined> {
  try {
    const raw = await SecureStore.getItemAsync(AUTO_LOGIN_KEY);
    if (!raw) return undefined;
    return parseAutoLoginCredential(JSON.parse(raw) as unknown);
  } catch {
    return undefined;
  }
}

export async function saveAutoLoginCredential(credential: AutoLoginCredential): Promise<void> {
  await SecureStore.setItemAsync(AUTO_LOGIN_KEY, JSON.stringify(credential));
}

export async function clearAutoLoginCredential(): Promise<void> {
  try {
    await SecureStore.deleteItemAsync(AUTO_LOGIN_KEY);
  } catch {
    // A missing credential still leaves the next launch on the password form.
  }
}

export async function loadStoredSettings(): Promise<ShellSettings | null> {
  try {
    const raw = await SecureStore.getItemAsync(SETTINGS_KEY);
    if (!raw) return null;
    const parsed = parseShellSettings(JSON.parse(raw) as unknown);
    return parsed.ok ? parsed.settings : null;
  } catch {
    return null;
  }
}

export async function saveStoredSettings(settings: ShellSettings): Promise<void> {
  await SecureStore.setItemAsync(SETTINGS_KEY, JSON.stringify(settings));
}

export async function loadStoredLoginMode(): Promise<LoginMode | undefined> {
  try {
    const raw = await SecureStore.getItemAsync(LOGIN_MODE_KEY);
    return raw === 'password' || raw === 'ldap' ? raw : undefined;
  } catch {
    return undefined;
  }
}

export async function saveStoredLoginMode(mode: LoginMode): Promise<void> {
  try {
    await SecureStore.setItemAsync(LOGIN_MODE_KEY, mode);
  } catch {
    // Keep the selected mode in memory when device storage is unavailable.
  }
}

export async function loadStoredLoginMeta(): Promise<StoredLoginMeta> {
  try {
    const raw = await SecureStore.getItemAsync(LOGIN_META_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return {};
    return {
      ...(typeof parsed.loginName === 'string' && parsed.loginName.trim()
        ? { loginName: parsed.loginName.trim() }
        : {}),
      ...(typeof parsed.userName === 'string' && parsed.userName.trim()
        ? { userName: parsed.userName.trim() }
        : {}),
      ...(typeof parsed.directoryName === 'string' && parsed.directoryName.trim()
        ? { directoryName: parsed.directoryName.trim() }
        : {}),
    };
  } catch {
    return {};
  }
}

export async function saveStoredLoginMeta(meta: StoredLoginMeta): Promise<void> {
  try {
    await SecureStore.setItemAsync(LOGIN_META_KEY, JSON.stringify(meta));
  } catch {
    // Keep metadata in memory when device storage is unavailable.
  }
}

export async function clearStoredLoginMeta(): Promise<void> {
  await SecureStore.deleteItemAsync(LOGIN_META_KEY);
}
