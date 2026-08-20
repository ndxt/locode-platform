import * as SecureStore from 'expo-secure-store';

const TOKEN_KEY = 'locode.mobileAgent.authToken';

export async function loadStoredToken(): Promise<string | undefined> {
  const token = await SecureStore.getItemAsync(TOKEN_KEY);
  return token?.trim() || undefined;
}

export async function saveStoredToken(token: string): Promise<void> {
  await SecureStore.setItemAsync(TOKEN_KEY, token);
}

export async function clearStoredToken(): Promise<void> {
  await SecureStore.deleteItemAsync(TOKEN_KEY);
}
