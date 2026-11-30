export const APP_SETTINGS_APPLICATION_COMMAND_IDS = {
  detail: 'locode.admin.application.detail',
  set: 'locode.admin.application.set',
  preview: 'locode.admin.application.preview',
  openIde: 'locode.admin.application.openIde',
  uploadLogo: 'locode.admin.application.uploadLogo',
} as const;

export type AppSettingsApplicationCommandId =
  (typeof APP_SETTINGS_APPLICATION_COMMAND_IDS)[keyof typeof APP_SETTINGS_APPLICATION_COMMAND_IDS];

export const PROJECT_MEMBER_COMMAND_IDS = {
  listMembers: 'locode.projectMembers.list',
  addMember: 'locode.projectMembers.add',
  removeMember: 'locode.projectMembers.remove',
  listUsers: 'locode.admin.user.list',
} as const;

export const APP_SETTINGS_GIT_COMMAND_IDS = {
  readConfig: 'locode.admin.application.git.readConfig',
  saveConfig: 'locode.admin.application.git.saveConfig',
  testConnection: 'locode.admin.application.git.testConnection',
} as const;

/** Notify retained version tabs when the server has saved this project's remote settings. */
export const gitConfigurationChanges = new EventTarget();

export interface ApplicationImSettingsSaved {
  applicationId: string;
  topUnit: string;
  userCode: string;
  appSetUp: Record<string, unknown>;
}

/** Shares the server readback with the IM window after a settings save. */
export const applicationImSettingsChanges = new EventTarget();
