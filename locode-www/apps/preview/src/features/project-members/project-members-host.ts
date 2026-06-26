export const LOCODE_PROJECT_MEMBER_COMMAND_IDS = {
  openDrawer: 'locode.projectMembers.openDrawer',
  closeDrawer: 'locode.projectMembers.closeDrawer',
  list: 'locode.projectMembers.list',
  add: 'locode.projectMembers.add',
  remove: 'locode.projectMembers.remove',
  listUserOptions: 'locode.projectMembers.listUserOptions',
} as const;

export interface LocodeProjectMemberRow {
  userCode: string;
  userName?: string | undefined;
  roleCode?: string | undefined;
  authDesc?: string | undefined;
}
