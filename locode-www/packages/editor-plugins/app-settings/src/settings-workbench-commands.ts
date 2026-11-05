export const APP_SETTINGS_APPLICATION_COMMAND_IDS = {
  detail: 'locode.admin.application.detail',
  set: 'locode.admin.application.set',
  preview: 'locode.admin.application.preview',
  openIde: 'locode.admin.application.openIde',
  uploadLogo: 'locode.admin.application.uploadLogo',
} as const;

export type AppSettingsApplicationCommandId =
  (typeof APP_SETTINGS_APPLICATION_COMMAND_IDS)[keyof typeof APP_SETTINGS_APPLICATION_COMMAND_IDS];

export const APP_SETTINGS_GIT_COMMAND_IDS = {
  readConfig: 'locode.admin.application.git.readConfig',
  saveConfig: 'locode.admin.application.git.saveConfig',
  testConnection: 'locode.admin.application.git.testConnection',
} as const;

/** Notify retained version tabs when the server has saved this project's remote settings. */
export const gitConfigurationChanges = new EventTarget();
