export const LOCODE_SETTINGS_WORKBENCH_COMMAND_IDS = {
  listServices: 'locode.admin.application.listServices',
  listDictionaries: 'locode.admin.application.listDictionaries',
  listRules: 'locode.settings.application.listRules',
  listResourceOptions: 'locode.admin.application.listResourceOptions',
  listDictionaryOptions: 'locode.admin.application.listDictionaryOptions',
  listRuleOptions: 'locode.admin.validationRule.list',
  addDispense: 'locode.admin.application.addDispense',
  removeDispense: 'locode.admin.application.removeDispense',
  listRoles: 'locode.settings.application.listRoles',
  createRole: 'locode.admin.authorization.create',
  deleteRole: 'locode.admin.authorization.delete',
  listVersions: 'locode.settings.application.listVersions',
  createDraftVersion: 'locode.settings.application.createDraftVersion',
  createPublishedVersion: 'locode.settings.application.createPublishedVersion',
  createGitVersion: 'locode.settings.application.createGitVersion',
  syncVersions: 'locode.settings.application.syncVersions',
  importDraftVersion: 'locode.settings.application.importDraftVersion',
  importPublishedVersion: 'locode.settings.application.importPublishedVersion',
  downloadVersion: 'locode.settings.application.downloadVersion',
  deleteVersion: 'locode.settings.application.deleteVersion',
} as const;

export type LocodeSettingsWorkbenchCommandId =
  (typeof LOCODE_SETTINGS_WORKBENCH_COMMAND_IDS)[keyof typeof LOCODE_SETTINGS_WORKBENCH_COMMAND_IDS];
