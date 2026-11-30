// Expo statically replaces direct EXPO_PUBLIC_* reads while bundling release JS.
// These are public deployment values, never credentials.
declare const process: { env: Record<string, string | undefined> };

export const buildDefaults = {
  apiBaseUrl: process.env.EXPO_PUBLIC_MOBILE_SHELL_API_URL,
  h5BaseUrl: process.env.EXPO_PUBLIC_MOBILE_SHELL_H5_URL,
  applicationId: process.env.EXPO_PUBLIC_MOBILE_SHELL_RUNTIME_APPLICATION_ID,
  entryPageId: process.env.EXPO_PUBLIC_MOBILE_SHELL_ENTRY_PAGE_ID,
};

export const shellVersion = process.env.EXPO_PUBLIC_MOBILE_SHELL_VERSION || '0.1.0';
