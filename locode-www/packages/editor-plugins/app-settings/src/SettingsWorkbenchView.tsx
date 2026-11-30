import { useLocaleFormErrors } from '@shenbi/i18n';
import { createDisplayError } from '@shenbi/i18n/core';
import { useCurrentLocale } from '@shenbi/i18n';
import { i18n } from './i18n';
import React from 'react';
import {
  DEFAULT_FRAMEWORK_PAGE_REFERENCE,
  DEFAULT_LOGIN_PAGE_REFERENCE,
  getBuiltinApplicationPages,
  readApplicationPageReference,
  readApplicationWorkspaceConfiguration,
  type ApplicationWorkspaceConfiguration,
  type ApplicationPageReference,
  type ApplicationPageRole,
} from '@shenbi/schema';
import { readApplicationImConfig, type ApplicationImPlacement } from '@shenbi/im/config';
import { mergeSettingsConfiguration, type SettingsConfiguration } from './settings-configuration';
import {
  App,
  Avatar,
  Button,
  Empty,
  Form,
  Input,
  Popconfirm,
  Select,
  Space,
  Spin,
  Switch,
  Tag,
  Tooltip,
  Upload,
} from 'antd';
import { getFileOptionRuntimeId, type PluginContext } from '@shenbi/editor-plugin-api';
import {
  getPluginCommandAccess,
  getPluginFeedbackAccess,
  getPluginStorageAccess,
} from '@shenbi/editor-plugin-api';
import { ResizableSplitPane } from '@shenbi/editor-ui';
import { MonacoDialog } from '@shenbi/monaco-tools';
import {
  CloudUpload,
  Code2,
  Copy,
  Info,
  Save,
  Shield,
  SquareFunction,
  UsersRound,
  X,
} from 'lucide-react';
import {
  APP_SETTINGS_APPLICATION_COMMAND_IDS,
  PROJECT_MEMBER_COMMAND_IDS,
  applicationImSettingsChanges,
  type ApplicationImSettingsSaved,
} from './settings-workbench-commands';
import { GitSettingsSection } from './GitSettingsSection';
import { WorkspaceSettingsFields } from './WorkspaceSettingsFields';
import './style.css';
const { TextArea } = Input;
const { Dragger } = Upload;
type SettingsFormValues = {
  workspace: ApplicationWorkspaceConfiguration;
  imEnabled: boolean;
  imPlacement: ApplicationImPlacement;
  unitAsImGroup: boolean;
  applicationId: string;
  logoFileId: string;
  appName: string;
  applicationDesc: string;
  logLevel: '0' | '1' | '3' | '7';
  loginPage: ApplicationPageReference | undefined;
  frameworkPage: ApplicationPageReference | undefined;
  pageCode: string;
  powerLimit: boolean;
  heartbeat: boolean;
  i18n: string;
  useCss: boolean;
  cssCode: string;
  useJs: boolean;
  jsCode: string;
  useRoute: boolean;
  routeCode: string;
};
type SettingsViewState = SettingsFormValues & {
  configuration?: SettingsConfiguration;
  projectRevision: string;
  generation: string;
  topUnit: string;
  logoPreviewUrl: string;
};
type SettingsSection = 'basic' | 'runtime' | 'scripts';
const SETTINGS_SECTION_FIELDS: Record<SettingsSection, Array<keyof SettingsFormValues>> = {
  basic: ['appName', 'applicationDesc', 'logoFileId', 'i18n'],
  runtime: [
    'workspace',
    'loginPage',
    'frameworkPage',
    'pageCode',
    'powerLimit',
    'heartbeat',
    'imEnabled',
    'imPlacement',
    'unitAsImGroup',
    'logLevel',
  ],
  scripts: ['useCss', 'cssCode', 'useJs', 'jsCode', 'useRoute', 'routeCode'],
};
type SettingsScriptItem = {
  enabledField: 'useCss' | 'useJs' | 'useRoute';
  codeField: 'cssCode' | 'jsCode' | 'routeCode';
  label: string;
  codeTitle: string;
  language: 'css' | 'typescript';
};
type ProjectMember = {
  userCode: string;
  userName: string;
  roleCode: string;
  authDesc: string;
};
type ProjectMemberUserOption = {
  label: string;
  value: string;
};
type PageSelectOption = { value: string; label: string; disabled?: boolean };
const DEFAULT_FORM_VALUES: SettingsFormValues = {
  workspace: readApplicationWorkspaceConfiguration(undefined),
  imEnabled: false,
  imPlacement: 'right-bottom',
  unitAsImGroup: false,
  applicationId: '',
  logoFileId: '',
  appName: '',
  applicationDesc: '',
  logLevel: '0',
  loginPage: DEFAULT_LOGIN_PAGE_REFERENCE,
  frameworkPage: DEFAULT_FRAMEWORK_PAGE_REFERENCE,
  pageCode: '',
  powerLimit: false,
  heartbeat: false,
  i18n: 'zh_CN',
  useCss: false,
  cssCode: '',
  useJs: false,
  jsCode: '',
  useRoute: false,
  routeCode: '',
};
const SCRIPT_ITEMS: SettingsScriptItem[] = [
  {
    enabledField: 'useCss',
    codeField: 'cssCode',
    get label() {
      return i18n.t('settings.cssScript', { ns: 'pluginAppSettings' });
    },
    get codeTitle() {
      return i18n.t('settings.editCssScript', { ns: 'pluginAppSettings' });
    },
    language: 'css',
  },
  {
    enabledField: 'useJs',
    codeField: 'jsCode',
    get label() {
      return i18n.t('settings.jsScript', { ns: 'pluginAppSettings' });
    },
    get codeTitle() {
      return i18n.t('settings.editJsScript', { ns: 'pluginAppSettings' });
    },
    language: 'typescript',
  },
  {
    enabledField: 'useRoute',
    codeField: 'routeCode',
    get label() {
      return i18n.t('settings.routeScript', { ns: 'pluginAppSettings' });
    },
    get codeTitle() {
      return i18n.t('settings.editRouteScript', { ns: 'pluginAppSettings' });
    },
    language: 'typescript',
  },
];
const LOG_LEVEL_OPTIONS: Array<{
  value: SettingsFormValues['logLevel'];
  label: string;
}> = [
  {
    value: '0',
    get label() {
      return i18n.t('settings.default', { ns: 'pluginAppSettings' });
    },
  },
  { value: '1', label: 'ERROR' },
  { value: '3', label: 'INFO' },
  { value: '7', label: 'DEBUG' },
];
const I18N_OPTIONS = [
  { value: 'zh_CN', label: '简体中文' },
  { value: 'zh_TW', label: '繁體中文' },
  { value: 'en_US', label: 'English' },
];
function pageReferenceOptionValue(
  reference: ApplicationPageReference | undefined,
): string | undefined {
  return reference ? `${reference.source}:${reference.id}` : undefined;
}

function pageReferenceFromOption(value: string): ApplicationPageReference | undefined {
  const separator = value.indexOf(':');
  return readApplicationPageReference({
    source: value.slice(0, separator),
    id: value.slice(separator + 1),
  });
}
const SETTINGS_DETAIL_CACHE_TTL_MS = 1500;
const settingsDetailInflight = new Map<string, Promise<unknown>>();
const settingsDetailCache = new Map<
  string,
  {
    expiresAt: number;
    value: unknown;
  }
>();
async function loadCachedSettingsDetail(
  applicationId: string,
  loader: () => Promise<unknown>,
  options?: {
    force?: boolean;
  },
): Promise<unknown> {
  const normalizedApplicationId = applicationId.trim();
  if (!normalizedApplicationId) {
    return await loader();
  }
  if (!options?.force) {
    const cached = settingsDetailCache.get(normalizedApplicationId);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.value;
    }
    const inflight = settingsDetailInflight.get(normalizedApplicationId);
    if (inflight) {
      return await inflight;
    }
  }
  const request = loader()
    .then((result) => {
      settingsDetailCache.set(normalizedApplicationId, {
        expiresAt: Date.now() + SETTINGS_DETAIL_CACHE_TTL_MS,
        value: result,
      });
      return result;
    })
    .finally(() => {
      if (settingsDetailInflight.get(normalizedApplicationId) === request) {
        settingsDetailInflight.delete(normalizedApplicationId);
      }
    });
  settingsDetailInflight.set(normalizedApplicationId, request);
  return await request;
}
function invalidateCachedSettingsDetail(applicationId: string): void {
  const normalizedApplicationId = applicationId.trim();
  if (!normalizedApplicationId) {
    return;
  }
  settingsDetailInflight.delete(normalizedApplicationId);
  settingsDetailCache.delete(normalizedApplicationId);
}
function dedupeSelectOptions(
  options: Array<{
    value: string;
    label: string;
    disabled?: boolean;
  }>,
) {
  const seen = new Set<string>();
  return options.filter((option) => {
    if (seen.has(option.value)) {
      return false;
    }
    seen.add(option.value);
    return true;
  });
}
function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}
function pickString(record: Record<string, unknown>, key: string): string {
  const value = record[key];
  return typeof value === 'string' ? value : value == null ? '' : String(value);
}
function extractRows(value: unknown): Record<string, unknown>[] {
  if (Array.isArray(value)) return value.filter(isRecord);
  if (!isRecord(value)) return [];
  for (const candidate of [value.objList, value.rows, value.list, value.data]) {
    if (Array.isArray(candidate)) return candidate.filter(isRecord);
  }
  return [];
}
function parseObjectField(value: unknown): Record<string, unknown> {
  if (typeof value === 'string' && value.trim()) {
    try {
      const parsed = JSON.parse(value);
      return isRecord(parsed) ? parsed : {};
    } catch {
      return {};
    }
  }
  return isRecord(value) ? value : {};
}
function parseBoolean(value: unknown, fallback = false): boolean {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value !== 0;
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase();
    if (!normalized) return fallback;
    if (normalized === 'true' || normalized === '1') return true;
    if (normalized === 'false' || normalized === '0') return false;
  }
  return fallback;
}
function normalizeLogLevel(value: unknown): SettingsFormValues['logLevel'] {
  const rawValue = typeof value === 'string' ? value : value == null ? '' : String(value);
  return rawValue === '1' || rawValue === '3' || rawValue === '7' ? rawValue : '0';
}
function buildLogoPreviewUrl(logoFileId: string): string {
  const normalizedFileId = logoFileId.trim();
  return normalizedFileId
    ? `${resolveLocodeApiPrefix()}/file/download/preview/${encodeURIComponent(normalizedFileId)}`
    : '';
}
function resolveLocodeApiPrefix(): string {
  const env = (
    import.meta as ImportMeta & {
      env?: {
        PROD?: boolean;
        VITE_LOCODE_API_PREFIX?: string;
      };
    }
  ).env;
  return env?.VITE_LOCODE_API_PREFIX?.trim() || (env?.PROD ? '/locode2/api' : '/apis/locode');
}
function normalizeSettingsState(
  source: unknown,
  fallbackApplicationId = '',
  fallbackTopUnit = '',
): SettingsViewState {
  const record = isRecord(source) ? source : {};
  const baseData = parseObjectField(record.appSetUp);
  const setup = baseData;
  const im = readApplicationImConfig(setup);
  const applicationId =
    pickString(record, 'applicationId') ||
    pickString(baseData, 'applicationId') ||
    fallbackApplicationId;
  const logoFileId = pickString(record, 'logoFileId') || pickString(baseData, 'logoFileId');
  return {
    applicationId,
    logoFileId,
    appName: pickString(record, 'appName') || pickString(baseData, 'appName'),
    applicationDesc:
      pickString(record, 'applicationDesc') || pickString(baseData, 'applicationDesc'),
    topUnit: pickString(record, 'topUnit') || pickString(baseData, 'topUnit') || fallbackTopUnit,
    logoPreviewUrl: pickString(record, 'logoPreviewUrl') || buildLogoPreviewUrl(logoFileId),
    imEnabled: im.enabled,
    imPlacement: im.placement,
    unitAsImGroup: im.unitAsImGroup,
    configuration: { appSetUp: baseData },
    projectRevision: typeof record.projectRevision === 'string' ? record.projectRevision : '',
    generation: typeof record.generation === 'string' ? record.generation : '',
    logLevel: normalizeLogLevel(setup.logLevel),
    workspace: readApplicationWorkspaceConfiguration(setup.workspace),
    loginPage:
      setup.loginPage == null || setup.loginPage === ''
        ? DEFAULT_LOGIN_PAGE_REFERENCE
        : readApplicationPageReference(setup.loginPage),
    frameworkPage:
      setup.frameworkPage == null || setup.frameworkPage === ''
        ? DEFAULT_FRAMEWORK_PAGE_REFERENCE
        : readApplicationPageReference(setup.frameworkPage),
    pageCode: pickString(setup, 'pageCode'),
    powerLimit: parseBoolean(setup.powerLimit),
    heartbeat: parseBoolean(setup.heartbeat),
    i18n: pickString(setup, 'i18n') || DEFAULT_FORM_VALUES.i18n,
    useCss: parseBoolean(setup.useCss),
    cssCode: pickString(setup, 'cssCode'),
    useJs: parseBoolean(setup.useJs),
    jsCode: pickString(setup, 'jsCode'),
    useRoute: parseBoolean(setup.useRoute),
    routeCode: pickString(setup, 'routeCode'),
  };
}
function buildSavePayload(
  section: SettingsSection,
  values: SettingsFormValues,
  projectRevision: string,
  generation: string,
  original?: SettingsConfiguration,
): Record<string, unknown> {
  if (!/^\d+$/.test(projectRevision)) {
    throw createDisplayError(() => i18n.t('settings.revisionMissing', { ns: 'pluginAppSettings' }));
  }
  const payload = {
    applicationId: values.applicationId,
    projectRevision,
    generation,
  };
  if (section === 'basic') {
    return {
      ...payload,
      logoFileId: values.logoFileId,
      appName: values.appName,
      applicationDesc: values.applicationDesc,
      appSetUp: { i18n: values.i18n },
    };
  }
  if (section === 'scripts') {
    return {
      ...payload,
      appSetUp: {
        useCss: values.useCss,
        cssCode: values.cssCode,
        useJs: values.useJs,
        jsCode: values.jsCode,
        useRoute: values.useRoute,
        routeCode: values.routeCode,
      },
    };
  }
  return {
    ...payload,
    ...mergeSettingsConfiguration(
      { appSetUp: { im: original?.appSetUp.im } },
      {},
      {
        logLevel: values.logLevel,
        workspace: values.workspace,
        loginPage: values.loginPage,
        frameworkPage: values.frameworkPage,
        pageCode: values.pageCode,
        powerLimit: values.powerLimit,
        heartbeat: values.heartbeat,
      },
      {
        enabled: values.imEnabled,
        placement: values.imPlacement,
        unitAsImGroup: values.unitAsImGroup,
      },
    ),
  };
}
function IconButton({
  label,
  icon: Icon,
  danger,
  disabled,
  onClick,
}: {
  label: string;
  icon: typeof Save;
  danger?: boolean | undefined;
  disabled?: boolean | undefined;
  onClick?: (() => void) | undefined;
}) {
  useCurrentLocale();
  const buttonProps: Partial<{
    danger: boolean;
    disabled: boolean;
    onClick: () => void;
  }> = {};
  if (danger !== undefined) buttonProps.danger = danger;
  if (disabled !== undefined) buttonProps.disabled = disabled;
  if (onClick !== undefined) buttonProps.onClick = onClick;
  return (
    <Tooltip title={label}>
      <Button aria-label={label} className="settings-icon-button" {...buttonProps}>
        <Icon size={14} />
      </Button>
    </Tooltip>
  );
}
function LogoUploadDropzone({
  previewUrl,
  disabled,
  uploading,
  onUpload,
}: {
  previewUrl: string;
  disabled: boolean;
  uploading: boolean;
  onUpload: (file: File) => void;
}) {
  useCurrentLocale();
  return (
    <Dragger
      accept=".jpg,.jpeg,.png,.svg"
      beforeUpload={(file) => {
        onUpload(file as File);
        return Upload.LIST_IGNORE;
      }}
      className="settings-upload"
      disabled={disabled}
      maxCount={1}
      showUploadList={false}
    >
      {previewUrl ? (
        <img
          alt={i18n.t('settings.applicationLogo', { ns: 'pluginAppSettings' })}
          className="settings-upload__preview"
          src={previewUrl}
          onError={(event) => {
            event.currentTarget.style.display = 'none';
          }}
        />
      ) : (
        <CloudUpload size={30} />
      )}
      <div className="settings-upload__title">
        {uploading
          ? i18n.t('settings.uploading', { ns: 'pluginAppSettings' })
          : i18n.t('settings.uploadLogo', { ns: 'pluginAppSettings' })}
      </div>
      <div className="settings-upload__hint">
        {i18n.t('settings.logoSizeHint', { ns: 'pluginAppSettings' })}
      </div>
    </Dragger>
  );
}
export function SettingsWorkbenchView({ pluginContext }: { pluginContext: PluginContext }) {
  useCurrentLocale();
  const { message: messageApi } = App.useApp();
  const [form] = Form.useForm<SettingsFormValues>();
  useLocaleFormErrors(form);
  const [loading, setLoading] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const savingRef = React.useRef(false);
  const [savingSection, setSavingSection] = React.useState<SettingsSection | undefined>();
  const [uploadingLogo, setUploadingLogo] = React.useState(false);
  const [uploadedLogoPreview, setUploadedLogoPreview] = React.useState<{
    fileId: string;
    url: string;
  }>();
  const [settingsState, setSettingsState] = React.useState<SettingsViewState | null>(null);
  const [projectMembersLoading, setProjectMembersLoading] = React.useState(true);
  const [projectMembersSubmitting, setProjectMembersSubmitting] = React.useState(false);
  const [projectMembers, setProjectMembers] = React.useState<ProjectMember[]>([]);
  const [projectMembersScope, setProjectMembersScope] = React.useState('');
  const projectMembersLoadSequence = React.useRef(0);
  const [projectMemberUserOptions, setProjectMemberUserOptions] = React.useState<
    ProjectMemberUserOption[]
  >([]);
  const [selectedProjectMemberUserCode, setSelectedProjectMemberUserCode] = React.useState<
    string | undefined
  >();
  const commandAccess = React.useMemo(() => getPluginCommandAccess(pluginContext), [pluginContext]);
  const storageAccess = React.useMemo(() => getPluginStorageAccess(pluginContext), [pluginContext]);
  const feedbackAccess = React.useMemo(
    () => getPluginFeedbackAccess(pluginContext),
    [pluginContext],
  );
  const formValues = Form.useWatch([], form) ?? DEFAULT_FORM_VALUES;
  const fallbackApplicationId = pluginContext.backend?.applicationId?.trim() ?? '';
  const fallbackTopUnit = pluginContext.backend?.topUnit?.trim() ?? '';
  const applicationId = fallbackApplicationId || settingsState?.applicationId || '';
  const topUnit = fallbackTopUnit || settingsState?.topUnit || '';
  const currentUserCode = pluginContext.backend?.userCode?.trim() ?? '';
  const memberScope = JSON.stringify([applicationId, currentUserCode]);
  const currentProjectRole =
    !projectMembersLoading && projectMembersScope === memberScope
      ? projectMembers.find((member) => member.userCode === currentUserCode)?.roleCode
      : undefined;
  const canInviteProjectMember =
    currentProjectRole === 'manager' || currentProjectRole === 'member';
  const canManageProjectMembers = currentProjectRole === 'manager';
  const settingsLoadSequence = React.useRef(0);
  const activeApplicationId = React.useRef(applicationId);
  activeApplicationId.current = applicationId;
  const logoPreviewUrl =
    uploadedLogoPreview?.fileId === formValues.logoFileId
      ? uploadedLogoPreview.url
      : formValues.logoFileId === settingsState?.logoFileId
        ? settingsState.logoPreviewUrl
        : buildLogoPreviewUrl(formValues.logoFileId);
  const working = loading || saving || uploadingLogo;
  const notifySuccess = React.useCallback(
    (message: string) => {
      if (feedbackAccess.notifications?.success) {
        feedbackAccess.notifications.success(message);
        return;
      }
      void messageApi.success(message);
    },
    [feedbackAccess, messageApi],
  );
  const notifyWarning = React.useCallback(
    (message: string) => {
      if (feedbackAccess.notifications?.warning) {
        feedbackAccess.notifications.warning(message);
        return;
      }
      void messageApi.warning(message);
    },
    [feedbackAccess, messageApi],
  );
  const notifyError = React.useCallback(
    (message: string) => {
      if (feedbackAccess.notifications?.error) {
        feedbackAccess.notifications.error(message);
        return;
      }
      void messageApi.error(message);
    },
    [feedbackAccess, messageApi],
  );
  const executeHostCommand = React.useCallback(
    async <T,>(commandId: string, payload?: Record<string, unknown>): Promise<T> => {
      if (!commandAccess.canExecute()) {
        throw createDisplayError(() =>
          i18n.t('feedback.hostCommandUnavailable', { ns: 'pluginAppSettings' }),
        );
      }
      return (await commandAccess.execute(commandId, payload)) as T;
    },
    [commandAccess],
  );
  const loadProjectMembers = React.useCallback(async () => {
    const sequence = ++projectMembersLoadSequence.current;
    setProjectMembersScope('');
    if (!applicationId) {
      setProjectMembers([]);
      setProjectMembersLoading(false);
      return;
    }
    setProjectMembersLoading(true);
    try {
      const result = await executeHostCommand<unknown>(PROJECT_MEMBER_COMMAND_IDS.listMembers, {
        applicationId,
      });
      if (sequence !== projectMembersLoadSequence.current) return;
      setProjectMembers(
        extractRows(result).map((row) => ({
          userCode: pickString(row, 'userCode'),
          userName: pickString(row, 'userName'),
          roleCode: pickString(row, 'roleCode'),
          authDesc: pickString(row, 'authDesc'),
        })),
      );
      setProjectMembersScope(memberScope);
    } catch (error) {
      if (sequence !== projectMembersLoadSequence.current) return;
      setProjectMembers([]);
      notifyError(
        error instanceof Error
          ? error.message
          : i18n.t('settings.membersLoadFailed', { ns: 'pluginAppSettings' }),
      );
    } finally {
      if (sequence === projectMembersLoadSequence.current) setProjectMembersLoading(false);
    }
  }, [applicationId, executeHostCommand, memberScope, notifyError]);
  React.useEffect(() => {
    void loadProjectMembers();
  }, [loadProjectMembers]);
  React.useEffect(() => {
    const currentTopUnit = pluginContext.backend?.topUnit;
    if (!currentTopUnit || !canInviteProjectMember) {
      setProjectMemberUserOptions([]);
      setSelectedProjectMemberUserCode(undefined);
      return;
    }
    void executeHostCommand<unknown>(PROJECT_MEMBER_COMMAND_IDS.listUsers, {
      topUnit: currentTopUnit,
      pageSize: -1,
    })
      .then((result) => {
        const memberCodes = new Set(projectMembers.map((member) => member.userCode));
        setProjectMemberUserOptions(
          extractRows(result)
            .map((row) => {
              const value = pickString(row, 'userCode') || pickString(row, 'id');
              const name = pickString(row, 'userName') || pickString(row, 'name');
              return value && !memberCodes.has(value)
                ? { value, label: name ? `${name} (${value})` : value }
                : null;
            })
            .filter((item): item is ProjectMemberUserOption => Boolean(item)),
        );
      })
      .catch((error: unknown) =>
        notifyError(
          error instanceof Error
            ? error.message
            : i18n.t('settings.memberOptionsLoadFailed', { ns: 'pluginAppSettings' }),
        ),
      );
  }, [
    canInviteProjectMember,
    executeHostCommand,
    notifyError,
    pluginContext.backend?.topUnit,
    projectMembers,
  ]);
  const handleAddProjectMember = React.useCallback(async () => {
    if (
      !applicationId ||
      !selectedProjectMemberUserCode ||
      !canInviteProjectMember ||
      projectMembersSubmitting
    )
      return;
    setProjectMembersSubmitting(true);
    try {
      await executeHostCommand(PROJECT_MEMBER_COMMAND_IDS.addMember, {
        applicationId,
        userCode: selectedProjectMemberUserCode,
        roleCode: 'member',
      });
      setSelectedProjectMemberUserCode(undefined);
      notifySuccess(i18n.t('feedback.added', { ns: 'pluginAppSettings' }));
      await loadProjectMembers();
    } catch (error) {
      notifyError(
        error instanceof Error
          ? error.message
          : i18n.t('feedback.addFailed', { ns: 'pluginAppSettings' }),
      );
    } finally {
      setProjectMembersSubmitting(false);
    }
  }, [
    applicationId,
    canInviteProjectMember,
    executeHostCommand,
    loadProjectMembers,
    notifyError,
    notifySuccess,
    projectMembersSubmitting,
    selectedProjectMemberUserCode,
  ]);
  const handleRemoveProjectMember = React.useCallback(
    async (userCode: string) => {
      if (!applicationId || !canManageProjectMembers || projectMembersSubmitting) return;
      setProjectMembersSubmitting(true);
      try {
        await executeHostCommand(PROJECT_MEMBER_COMMAND_IDS.removeMember, {
          applicationId,
          userCode,
        });
        notifySuccess(i18n.t('feedback.removed', { ns: 'pluginAppSettings' }));
        await loadProjectMembers();
      } catch (error) {
        notifyError(
          error instanceof Error
            ? error.message
            : i18n.t('feedback.removeFailed', { ns: 'pluginAppSettings' }),
        );
      } finally {
        setProjectMembersSubmitting(false);
      }
    },
    [
      applicationId,
      canManageProjectMembers,
      executeHostCommand,
      loadProjectMembers,
      notifyError,
      notifySuccess,
      projectMembersSubmitting,
    ],
  );
  const loadSettings = React.useCallback(
    async (options?: { force?: boolean; savedSection?: SettingsSection }) => {
      const sequence = ++settingsLoadSequence.current;
      if (!options?.savedSection) {
        setSettingsState(null);
        setUploadedLogoPreview(undefined);
        form.setFieldsValue({ ...DEFAULT_FORM_VALUES, applicationId });
      }
      if (!applicationId) {
        return;
      }
      setLoading(true);
      try {
        const result = await loadCachedSettingsDetail(
          applicationId,
          async () =>
            await executeHostCommand<unknown>(APP_SETTINGS_APPLICATION_COMMAND_IDS.detail, {
              applicationId,
            }),
          options,
        );
        if (sequence !== settingsLoadSequence.current) return;
        const normalized = normalizeSettingsState(result, applicationId, fallbackTopUnit);
        if (normalized.applicationId !== applicationId) {
          throw createDisplayError(() =>
            i18n.t('settings.projectMismatch', { ns: 'pluginAppSettings' }),
          );
        }
        setSettingsState(normalized);
        if (options?.savedSection) {
          form.setFieldsValue(
            Object.fromEntries(
              SETTINGS_SECTION_FIELDS[options.savedSection].map((field) => [
                field,
                normalized[field],
              ]),
            ),
          );
          if (options.savedSection === 'basic') setUploadedLogoPreview(undefined);
          if (options.savedSection === 'runtime' && normalized.configuration) {
            applicationImSettingsChanges.dispatchEvent(
              new CustomEvent<ApplicationImSettingsSaved>('saved', {
                detail: {
                  applicationId,
                  topUnit: normalized.topUnit,
                  userCode: currentUserCode,
                  appSetUp: normalized.configuration.appSetUp,
                },
              }),
            );
          }
        } else form.setFieldsValue(normalized);
      } catch (error) {
        if (sequence === settingsLoadSequence.current) {
          // The write may have succeeded. Keep every draft, but do not reuse its old revision.
          if (options?.savedSection) setSettingsState(null);
          notifyError(
            error instanceof Error
              ? error.message
              : i18n.t('settings.loadFailed', { ns: 'pluginAppSettings' }),
          );
        }
      } finally {
        if (sequence === settingsLoadSequence.current) setLoading(false);
      }
    },
    [applicationId, currentUserCode, executeHostCommand, fallbackTopUnit, form, notifyError],
  );
  React.useEffect(() => {
    void loadSettings();
    return () => {
      settingsLoadSequence.current += 1;
    };
  }, [loadSettings]);
  const [, refreshPageOptions] = React.useState(0);
  const queryPlatformPageOptions = (types: Array<'page' | 'react-page' | 'mobile'>) =>
    dedupeSelectOptions(
      types.flatMap((type) =>
        (storageAccess.filesystem?.queryFileOptions?.(type) ?? [])
          .map((option) => {
            const fileId = getFileOptionRuntimeId(option);
            if (!fileId) {
              return null;
            }
            const label = option.filePath?.trim()
              ? `${option.label} (${option.filePath.trim()})`
              : option.label;
            return {
              value: fileId,
              label,
            };
          })
          .filter(
            (
              option,
            ): option is {
              value: string;
              label: string;
            } => Boolean(option),
          )
          .sort((left, right) => left.label.localeCompare(right.label, 'zh-CN')),
      ),
    );
  const platformPageOptions = queryPlatformPageOptions(['page', 'react-page']);
  const entryPlatformPageOptions = queryPlatformPageOptions(['page', 'react-page', 'mobile']);
  const buildPageOptions = (
    role: ApplicationPageRole,
    current: ApplicationPageReference | undefined,
  ) => {
    const builtinOptions = getBuiltinApplicationPages(role).map((page) => ({
      value: `builtin:${page.id}`,
      label: i18n.t(page.nameKey, { ns: 'pluginAppSettings' }),
    }));
    const platformOptions = platformPageOptions.map((page) => ({
      ...page,
      value: `platform:${page.value}`,
    }));
    const currentValue = pageReferenceOptionValue(current);
    const validValues = new Set(
      [...builtinOptions, ...platformOptions].map((option) => option.value),
    );
    const options: Array<{ label: string; options: PageSelectOption[] }> = [
      {
        label: i18n.t('settings.builtinPages', { ns: 'pluginAppSettings' }),
        options: builtinOptions,
      },
      {
        label: i18n.t('settings.platformPages', { ns: 'pluginAppSettings' }),
        options: platformOptions,
      },
    ];
    if (currentValue && !validValues.has(currentValue)) {
      options.push({
        label: i18n.t('settings.invalidBindings', { ns: 'pluginAppSettings' }),
        options: [
          {
            value: currentValue,
            label: i18n.t('settings.invalidBinding', {
              ns: 'pluginAppSettings',
              name: current?.id,
            }),
            disabled: true,
          },
        ],
      });
    }
    return { options, validValues };
  };
  const loginPageOptions = buildPageOptions('login', formValues.loginPage);
  const frameworkPageOptions = buildPageOptions('framework', formValues.frameworkPage);
  const entryPageOptions: PageSelectOption[] = [
    { value: '', label: i18n.t('settings.autoEntryPage', { ns: 'pluginAppSettings' }) },
    ...entryPlatformPageOptions,
  ];
  const entryPageValid =
    !formValues.pageCode ||
    entryPlatformPageOptions.some((option) => option.value === formValues.pageCode);
  if (!entryPageValid) {
    entryPageOptions.push({
      value: formValues.pageCode,
      label: i18n.t('settings.invalidBinding', {
        ns: 'pluginAppSettings',
        name: formValues.pageCode,
      }),
      disabled: true,
    });
  }
  const copyApplicationId = React.useCallback(async () => {
    const currentApplicationId = form.getFieldValue('applicationId') || applicationId;
    if (!currentApplicationId) {
      notifyWarning(i18n.t('settings.applicationIdEmpty', { ns: 'pluginAppSettings' }));
      return;
    }
    if (!navigator.clipboard?.writeText) {
      notifyWarning(i18n.t('settings.clipboardUnavailable', { ns: 'pluginAppSettings' }));
      return;
    }
    try {
      await navigator.clipboard.writeText(currentApplicationId);
      notifySuccess(i18n.t('settings.idCopied', { ns: 'pluginAppSettings' }));
    } catch {
      notifyError(i18n.t('feedback.copyFailed', { ns: 'pluginAppSettings' }));
    }
  }, [applicationId, form, notifyError, notifySuccess, notifyWarning]);
  const handleSave = React.useCallback(
    async (section: SettingsSection) => {
      if (savingRef.current || loading || uploadingLogo) return;
      savingRef.current = true;
      setSaving(true);
      setSavingSection(section);
      try {
        const values = await form.validateFields(SETTINGS_SECTION_FIELDS[section]);
        const nextValues: SettingsFormValues = {
          ...DEFAULT_FORM_VALUES,
          ...settingsState,
          ...values,
          applicationId,
        };
        if (!nextValues.applicationId) {
          notifyWarning(i18n.t('settings.applicationIdMissing', { ns: 'pluginAppSettings' }));
          return;
        }
        if (settingsState?.applicationId !== applicationId) {
          throw createDisplayError(() =>
            i18n.t('settings.readBeforeSave', { ns: 'pluginAppSettings' }),
          );
        }
        await executeHostCommand(
          APP_SETTINGS_APPLICATION_COMMAND_IDS.set,
          buildSavePayload(
            section,
            nextValues,
            settingsState?.projectRevision ?? '',
            settingsState?.generation ?? '',
            settingsState?.configuration,
          ),
        );
        invalidateCachedSettingsDetail(nextValues.applicationId);
        if (activeApplicationId.current !== applicationId) return;
        notifySuccess(i18n.t('feedback.saved', { ns: 'pluginAppSettings' }));
        await loadSettings({ force: true, savedSection: section });
      } catch (error) {
        if (
          activeApplicationId.current === applicationId &&
          error instanceof Error &&
          error.message
        ) {
          notifyError(error.message);
        }
      } finally {
        setSaving(false);
        setSavingSection(undefined);
        savingRef.current = false;
      }
    },
    [
      applicationId,
      executeHostCommand,
      form,
      loadSettings,
      notifyError,
      notifySuccess,
      notifyWarning,
      settingsState?.configuration,
      settingsState?.applicationId,
      settingsState?.projectRevision,
      loading,
      uploadingLogo,
      settingsState?.generation,
    ],
  );
  const handleLogoUpload = React.useCallback(
    async (file: File) => {
      if (savingRef.current || loading || uploadingLogo) return;
      if (!applicationId) {
        notifyWarning(i18n.t('settings.applicationIdMissing', { ns: 'pluginAppSettings' }));
        return;
      }
      setUploadingLogo(true);
      try {
        const result = await executeHostCommand<unknown>(
          APP_SETTINGS_APPLICATION_COMMAND_IDS.uploadLogo,
          {
            applicationId,
            topUnit,
            file,
            fileName: file.name,
          },
        );
        const payload = isRecord(result) ? result : {};
        if (activeApplicationId.current !== applicationId) return;
        const logoFileId = pickString(payload, 'fileId').trim();
        if (!logoFileId) {
          throw createDisplayError(() =>
            i18n.t('settings.uploadFileIdMissing', { ns: 'pluginAppSettings' }),
          );
        }
        const previewUrl =
          pickString(payload, 'previewUrl').trim() || buildLogoPreviewUrl(logoFileId);
        form.setFieldValue('logoFileId', logoFileId);
        setUploadedLogoPreview({ fileId: logoFileId, url: previewUrl });
        notifySuccess(i18n.t('feedback.uploaded', { ns: 'pluginAppSettings' }));
      } catch (error) {
        notifyError(
          error instanceof Error
            ? error.message
            : i18n.t('feedback.uploadFailed', { ns: 'pluginAppSettings' }),
        );
      } finally {
        setUploadingLogo(false);
      }
    },
    [
      applicationId,
      executeHostCommand,
      form,
      loading,
      notifyError,
      notifySuccess,
      notifyWarning,
      topUnit,
      uploadingLogo,
    ],
  );
  if (!applicationId) {
    return (
      <div className="settings-workbench">
        <Empty description={i18n.t('settings.contextMissing', { ns: 'pluginAppSettings' })} />
      </div>
    );
  }
  return (
    <ResizableSplitPane
      className="settings-workbench"
      defaultLeftWidth={320}
      minLeftWidth={260}
      minRightWidth={560}
      resizerLabel={i18n.t('settings.resizeAreas', { ns: 'pluginAppSettings' })}
    >
      <aside className="settings-members-pane">
        <header className="settings-members-pane__header">
          <h2 className="settings-section-title">
            <UsersRound size={18} color="#1668dc" />
            <span>{i18n.t('settings.projectMembers', { ns: 'pluginAppSettings' })}</span>
          </h2>
        </header>
        <div className="settings-members-pane__toolbar">
          <Select
            allowClear
            showSearch
            placeholder={i18n.t('settings.selectMember', { ns: 'pluginAppSettings' })}
            value={selectedProjectMemberUserCode}
            options={projectMemberUserOptions}
            optionFilterProp="label"
            popupMatchSelectWidth={false}
            disabled={!canInviteProjectMember}
            onChange={setSelectedProjectMemberUserCode}
          />
          <Button
            type="primary"
            loading={projectMembersSubmitting}
            disabled={!selectedProjectMemberUserCode || !canInviteProjectMember}
            onClick={() => void handleAddProjectMember()}
          >
            {i18n.t('settings.add', { ns: 'pluginAppSettings' })}
          </Button>
        </div>
        {projectMembersLoading ? (
          <div className="settings-members-pane__loading">
            <Spin />
          </div>
        ) : projectMembers.length === 0 ? (
          <Empty description={i18n.t('settings.noMembers', { ns: 'pluginAppSettings' })} />
        ) : (
          <div className="settings-members-pane__list">
            {projectMembers.map((member, index) => {
              const name = member.userName.trim() || member.userCode;
              const isManager = member.roleCode.toLowerCase() === 'manager';
              return (
                <div className="settings-members-pane__item" key={member.userCode}>
                  <div className="settings-members-pane__member">
                    <Avatar
                      className={
                        index % 2
                          ? 'settings-members-pane__avatar settings-members-pane__avatar--teal'
                          : 'settings-members-pane__avatar'
                      }
                      size={30}
                    >
                      {name.slice(0, 1)}
                    </Avatar>
                    <div>
                      <div className="settings-members-pane__name">
                        {name} {member.roleCode ? <Tag>{member.roleCode}</Tag> : null}
                      </div>
                      <div className="settings-members-pane__description">
                        {member.authDesc.trim() || member.userCode}
                      </div>
                    </div>
                  </div>
                  {isManager ? (
                    <Tag color="gold">
                      {i18n.t('settings.administrator', { ns: 'pluginAppSettings' })}
                    </Tag>
                  ) : canManageProjectMembers ? (
                    <Tooltip title={i18n.t('settings.removeMember', { ns: 'pluginAppSettings' })}>
                      <Popconfirm
                        title={i18n.t('settings.confirmRemoveMember', {
                          ns: 'pluginAppSettings',
                          name: name,
                        })}
                        okText={i18n.t('settings.remove', { ns: 'pluginAppSettings' })}
                        cancelText={i18n.t('cancel', { ns: 'common' })}
                        okButtonProps={{ danger: true, loading: projectMembersSubmitting }}
                        onConfirm={() => handleRemoveProjectMember(member.userCode)}
                      >
                        <Button
                          type="text"
                          size="small"
                          danger
                          aria-label={i18n.t('settings.removeMember', { ns: 'pluginAppSettings' })}
                          icon={<X size={13} />}
                        />
                      </Popconfirm>
                    </Tooltip>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
      </aside>
      <div className="settings-basic-form">
        <Form
          form={form}
          className="settings-application-form"
          disabled={working}
          initialValues={DEFAULT_FORM_VALUES}
          labelCol={{ span: 6 }}
          wrapperCol={{ flex: 'auto' }}
        >
          <Form.Item name="logoFileId" hidden>
            <Input />
          </Form.Item>
          <Form.Item name="cssCode" hidden>
            <Input />
          </Form.Item>
          <Form.Item name="jsCode" hidden>
            <Input />
          </Form.Item>
          <Form.Item name="routeCode" hidden>
            <Input />
          </Form.Item>

          <div className="settings-basic-grid">
            <section
              className="settings-basic-section"
              data-settings-section="basic"
              aria-label={i18n.t('settings.basicInformation', { ns: 'pluginAppSettings' })}
            >
              <h3 className="settings-section-title">
                <Info size={18} color="#1668dc" />
                <span>{i18n.t('settings.basicInformation', { ns: 'pluginAppSettings' })}</span>
              </h3>
              <div className="settings-basic-fields">
                <Form.Item
                  label={i18n.t('settings.applicationId', { ns: 'pluginAppSettings' })}
                  name="applicationId"
                >
                  <Input
                    readOnly
                    suffix={
                      <IconButton
                        label={i18n.t('settings.copyApplicationId', { ns: 'pluginAppSettings' })}
                        icon={Copy}
                        disabled={working}
                        onClick={() => void copyApplicationId()}
                      />
                    }
                  />
                </Form.Item>
                <Form.Item
                  label={i18n.t('settings.applicationName', { ns: 'pluginAppSettings' })}
                  name="appName"
                  rules={[
                    {
                      required: true,
                      get message() {
                        return i18n.t('settings.enterApplicationName', { ns: 'pluginAppSettings' });
                      },
                    },
                  ]}
                >
                  <Input />
                </Form.Item>
                <Form.Item
                  label={i18n.t('settings.internationalization', { ns: 'pluginAppSettings' })}
                  name="i18n"
                >
                  <Select
                    aria-label={i18n.t('settings.internationalization', {
                      ns: 'pluginAppSettings',
                    })}
                    options={I18N_OPTIONS}
                  />
                </Form.Item>
                <Form.Item label="Logo">
                  <LogoUploadDropzone
                    previewUrl={logoPreviewUrl}
                    disabled={working}
                    uploading={uploadingLogo}
                    onUpload={(file) => {
                      void handleLogoUpload(file);
                    }}
                  />
                </Form.Item>
                <Form.Item
                  label={i18n.t('settings.description', { ns: 'pluginAppSettings' })}
                  name="applicationDesc"
                >
                  <TextArea rows={4} />
                </Form.Item>
              </div>
              <div className="settings-section-actions">
                <Button
                  type="primary"
                  className="settings-save-button"
                  aria-label={i18n.t('settings.saveBasicInformation', { ns: 'pluginAppSettings' })}
                  loading={savingSection === 'basic'}
                  disabled={working || !settingsState}
                  onClick={() => void handleSave('basic')}
                >
                  <Save size={14} />
                  {i18n.t('save', { ns: 'common' })}
                </Button>
              </div>
            </section>

            <section
              className="settings-basic-section"
              data-settings-section="runtime"
              aria-label={i18n.t('settings.accessAndRuntime', { ns: 'pluginAppSettings' })}
            >
              <h3 className="settings-section-title">
                <Shield size={18} color="#1668dc" />
                <span>{i18n.t('settings.accessAndRuntime', { ns: 'pluginAppSettings' })}</span>
              </h3>
              <div className="settings-basic-fields">
                <WorkspaceSettingsFields context={pluginContext} applicationId={applicationId} />
                <Form.Item
                  label={i18n.t('settings.loginPage', { ns: 'pluginAppSettings' })}
                  name="loginPage"
                  extra={i18n.t('settings.loginPageHelp', { ns: 'pluginAppSettings' })}
                  getValueProps={(value: ApplicationPageReference | undefined) => ({
                    value: pageReferenceOptionValue(value),
                  })}
                  getValueFromEvent={pageReferenceFromOption}
                  rules={[
                    {
                      required: true,
                      validator: (_, value) =>
                        value &&
                        loginPageOptions.validValues.has(pageReferenceOptionValue(value) ?? '')
                          ? Promise.resolve()
                          : Promise.reject(
                              createDisplayError(() =>
                                i18n.t('settings.invalidLoginBinding', { ns: 'pluginAppSettings' }),
                              ),
                            ),
                    },
                  ]}
                >
                  <Select
                    showSearch
                    aria-label={i18n.t('settings.loginPage', { ns: 'pluginAppSettings' })}
                    optionFilterProp="label"
                    options={loginPageOptions.options}
                    onOpenChange={(open) => {
                      if (open) refreshPageOptions((value) => value + 1);
                    }}
                    popupMatchSelectWidth={false}
                  />
                </Form.Item>
                <Form.Item
                  label={i18n.t('settings.frameworkPage', { ns: 'pluginAppSettings' })}
                  name="frameworkPage"
                  extra={i18n.t('settings.frameworkPageHelp', { ns: 'pluginAppSettings' })}
                  getValueProps={(value: ApplicationPageReference | undefined) => ({
                    value: pageReferenceOptionValue(value),
                  })}
                  getValueFromEvent={pageReferenceFromOption}
                  rules={[
                    {
                      required: true,
                      validator: (_, value) =>
                        value &&
                        frameworkPageOptions.validValues.has(pageReferenceOptionValue(value) ?? '')
                          ? Promise.resolve()
                          : Promise.reject(
                              createDisplayError(() =>
                                i18n.t('settings.invalidFrameworkBinding', {
                                  ns: 'pluginAppSettings',
                                }),
                              ),
                            ),
                    },
                  ]}
                >
                  <Select
                    showSearch
                    aria-label={i18n.t('settings.frameworkPage', { ns: 'pluginAppSettings' })}
                    optionFilterProp="label"
                    options={frameworkPageOptions.options}
                    onOpenChange={(open) => {
                      if (open) refreshPageOptions((value) => value + 1);
                    }}
                    popupMatchSelectWidth={false}
                  />
                </Form.Item>
                <Form.Item
                  label={i18n.t('settings.entryPage', { ns: 'pluginAppSettings' })}
                  name="pageCode"
                  extra={i18n.t('settings.entryPageHelp', { ns: 'pluginAppSettings' })}
                  rules={[
                    {
                      validator: (_, value) =>
                        !value || entryPlatformPageOptions.some((option) => option.value === value)
                          ? Promise.resolve()
                          : Promise.reject(
                              createDisplayError(() =>
                                i18n.t('settings.invalidEntryBinding', { ns: 'pluginAppSettings' }),
                              ),
                            ),
                    },
                  ]}
                >
                  <Select
                    showSearch
                    aria-label={i18n.t('settings.entryPage', { ns: 'pluginAppSettings' })}
                    optionFilterProp="label"
                    options={entryPageOptions}
                    onOpenChange={(open) => {
                      if (open) refreshPageOptions((value) => value + 1);
                    }}
                    popupMatchSelectWidth={false}
                  />
                </Form.Item>
                <Form.Item
                  label={i18n.t('settings.restrictLogin', { ns: 'pluginAppSettings' })}
                  name="powerLimit"
                  valuePropName="checked"
                  extra={i18n.t('settings.restrictLoginHelp', { ns: 'pluginAppSettings' })}
                >
                  <Switch />
                </Form.Item>
                <Form.Item
                  label={i18n.t('settings.disableHeartbeat', { ns: 'pluginAppSettings' })}
                  name="heartbeat"
                  valuePropName="checked"
                  extra={i18n.t('settings.heartbeatHelp', { ns: 'pluginAppSettings' })}
                >
                  <Switch />
                </Form.Item>
                <Form.Item
                  label={i18n.t('settings.enableIm', { ns: 'pluginAppSettings' })}
                  name="imEnabled"
                  valuePropName="checked"
                  extra={i18n.t('settings.imHelp', { ns: 'pluginAppSettings' })}
                >
                  <Switch aria-label={i18n.t('settings.enableIm', { ns: 'pluginAppSettings' })} />
                </Form.Item>
                <Form.Item
                  label={i18n.t('settings.unitAsImGroup', { ns: 'pluginAppSettings' })}
                  name="unitAsImGroup"
                  valuePropName="checked"
                  hidden={!formValues.imEnabled}
                >
                  <Switch
                    aria-label={i18n.t('settings.unitAsImGroup', { ns: 'pluginAppSettings' })}
                  />
                </Form.Item>
                <Form.Item
                  label={i18n.t('settings.imPlacement', { ns: 'pluginAppSettings' })}
                  name="imPlacement"
                  hidden={!formValues.imEnabled}
                >
                  <Select
                    aria-label={i18n.t('settings.imPlacement', { ns: 'pluginAppSettings' })}
                    options={[
                      {
                        value: 'right-bottom',
                        get label() {
                          return i18n.t('settings.bottomRight', { ns: 'pluginAppSettings' });
                        },
                      },
                      {
                        value: 'left-bottom',
                        get label() {
                          return i18n.t('settings.bottomLeft', { ns: 'pluginAppSettings' });
                        },
                      },
                      {
                        value: 'header',
                        get label() {
                          return i18n.t('settings.header', { ns: 'pluginAppSettings' });
                        },
                      },
                    ]}
                  />
                </Form.Item>
                <Form.Item
                  label={i18n.t('settings.logLevel', { ns: 'pluginAppSettings' })}
                  name="logLevel"
                >
                  <Select
                    aria-label={i18n.t('settings.logLevel', { ns: 'pluginAppSettings' })}
                    options={LOG_LEVEL_OPTIONS.map(({ value, label }) => ({ value, label }))}
                  />
                </Form.Item>
              </div>
              <div className="settings-section-actions">
                <Button
                  type="primary"
                  className="settings-save-button"
                  aria-label={i18n.t('settings.saveAccessAndRuntime', { ns: 'pluginAppSettings' })}
                  loading={savingSection === 'runtime'}
                  disabled={working || !settingsState}
                  onClick={() => void handleSave('runtime')}
                >
                  <Save size={14} />
                  {i18n.t('save', { ns: 'common' })}
                </Button>
              </div>
            </section>

            <section
              className="settings-basic-section"
              data-settings-section="scripts"
              aria-label={i18n.t('settings.extensionScripts', { ns: 'pluginAppSettings' })}
            >
              <h3 className="settings-section-title">
                <Code2 size={18} color="#1668dc" />
                <span>{i18n.t('settings.extensionScripts', { ns: 'pluginAppSettings' })}</span>
              </h3>
              <div className="settings-basic-fields">
                {SCRIPT_ITEMS.map((script) => {
                  const enabled = Boolean(formValues[script.enabledField]);
                  return (
                    <Form.Item key={script.enabledField} label={script.label}>
                      <Space size={10}>
                        <Form.Item name={script.enabledField} valuePropName="checked" noStyle>
                          <Switch />
                        </Form.Item>
                        <MonacoDialog
                          disabled={working || !enabled}
                          height={520}
                          language={script.language}
                          title={script.codeTitle}
                          value={String(formValues[script.codeField] ?? '')}
                          width={1000}
                          onConfirm={(nextValue) => {
                            form.setFieldValue(script.codeField, nextValue);
                          }}
                          trigger={({ disabled, openDialog }) => (
                            <Tooltip
                              title={
                                disabled
                                  ? i18n.t('settings.enableToEdit', { ns: 'pluginAppSettings' })
                                  : script.codeTitle
                              }
                            >
                              <Button
                                aria-label={script.codeTitle}
                                className="settings-icon-button"
                                disabled={disabled}
                                onClick={openDialog}
                              >
                                <SquareFunction size={14} />
                              </Button>
                            </Tooltip>
                          )}
                        />
                      </Space>
                    </Form.Item>
                  );
                })}
              </div>
              <div className="settings-section-actions">
                <Button
                  type="primary"
                  className="settings-save-button"
                  aria-label={i18n.t('settings.saveExtensionScripts', { ns: 'pluginAppSettings' })}
                  loading={savingSection === 'scripts'}
                  disabled={working || !settingsState}
                  onClick={() => void handleSave('scripts')}
                >
                  <Save size={14} />
                  {i18n.t('save', { ns: 'common' })}
                </Button>
              </div>
            </section>
          </div>
        </Form>
        <GitSettingsSection
          key={applicationId}
          applicationId={applicationId}
          pluginContext={pluginContext}
        />
      </div>
    </ResizableSplitPane>
  );
}
