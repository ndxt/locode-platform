const PUBLIC_CONFIG_KEYS = [
  'VITE_APPLICATIONS_DEFAULT_LOGIN_MODE',
  'VITE_APPLICATIONS_ORIGIN',
  'VITE_APPLICATIONS_PUBLIC_BASE',
  'VITE_DOCUMENTS_PUBLIC_BASE',
  'VITE_DOCUMENTS_URL',
  'VITE_IM_CONNECTION_ENABLED',
  'VITE_LOCODE_AGENT_PREFIX',
  'VITE_LOCODE_API_PREFIX',
  'VITE_LOCODE_IDE_ORIGIN',
  'VITE_LOCODE_IDE_URL',
  'VITE_LOCODE_REQUEST_TIMEOUT_MS',
  'VITE_LOCODE_MCP_STATUS_TOKEN',
  'VITE_PREVIEW_PUBLIC_BASE',
  'VITE_SHELL_PUBLIC_BASE',
  'VITE_SHOW_BRAND_FOOTER',
] as const;

export function createLocodePublicDefines(
  env: Record<string, string | undefined>,
): Record<string, string> {
  return Object.fromEntries(
    PUBLIC_CONFIG_KEYS.filter((key) => env[key] !== undefined).map((key) => [
      `import.meta.env.${key}`,
      JSON.stringify(env[key]),
    ]),
  );
}
