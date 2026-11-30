import { i18n } from './i18n';

export const APPLICATION_TEMPLATE_COMMANDS = {
  list: 'locode.applicationTemplate.list',
  status: 'locode.applicationTemplate.status',
  apply: 'locode.applicationTemplate.apply',
  importSource: 'locode.applicationTemplate.importSource',
  uploadCover: 'locode.projectFiles.upload',
  contact: 'locode.im.projectMembers.openModal',
} as const;

export interface ApplicationTemplateView {
  templateId: string;
  templateName: string;
  templateType: 'T' | 'F';
  templateStatus: 'A' | 'T' | 'F' | 'D';
  templateTags: string[];
  templateMemo?: string;
  pictureFileId?: string;
  lastUpdateTime?: string | number;
  creator?: string;
  creatorName?: string;
  lastUpdator?: string;
  lastUpdatorName?: string;
  reviewer?: string;
  reviewerName?: string;
  reviewComments?: string;
  relApplicationId?: string;
  gitUrl?: string;
  gitInfoBranch?: string;
  hasCredential?: boolean;
  syncedVersionId?: string | null;
  syncedVersionLabel?: string | null;
  latestVersionId?: string | null;
  latestVersionLabel?: string | null;
  latestReleaseTime?: string | number | null;
  hasNewVersion?: boolean;
}

export interface ApplicationTemplateStatus {
  template?: ApplicationTemplateView | null;
  gitUrl?: string;
  applicationName?: string;
  eligible: boolean;
  eligibilityMessage?: string;
  latestVersionId?: string | null;
  latestVersionLabel?: string | null;
  latestReleaseTime?: string | number | null;
}

export function templateText(key: string, params?: Record<string, unknown>) {
  return i18n.t(`template.${key}`, { ns: 'pluginAppSettings', ...params });
}
