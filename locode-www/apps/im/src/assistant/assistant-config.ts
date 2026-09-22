/** IM deployment configuration, independent of any application's menu identifiers. */
export const imAssistantConfig = {
  enabled: import.meta.env.VITE_IM_ASSISTANT_ENABLED !== 'false',
  profileId: import.meta.env.VITE_IM_ASSISTANT_PROFILE?.trim() || 'default',
  applicationsUrl:
    import.meta.env.VITE_APPLICATIONS_URL ||
    (import.meta.env.DEV ? 'http://localhost:8890/' : '/locode2/applications/'),
};
