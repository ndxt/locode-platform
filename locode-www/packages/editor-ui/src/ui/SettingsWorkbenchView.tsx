import React from 'react';
import {
  ChevronRight,
  CloudUpload,
  Code2,
  Copy,
  Download,
  FileText,
  Home,
  LayoutGrid,
  LucideIcon,
  Palette,
  Save,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';

type SettingsTabId = 'basic' | 'resources' | 'dictionary' | 'rules' | 'roles' | 'i18n' | 'versions';

type LogLevel = 'default' | 'ERROR' | 'INFO' | 'DEBUG';

type ActionTone = 'blue' | 'purple' | 'cyan' | 'orange' | 'red';

const SETTINGS_TABS: Array<{ id: SettingsTabId; label: string }> = [
  { id: 'basic', label: '基本信息' },
  { id: 'resources', label: '资源配置' },
  { id: 'dictionary', label: '字典配置' },
  { id: 'rules', label: '规则配置' },
  { id: 'roles', label: '角色配置' },
  { id: 'i18n', label: '国际化' },
  { id: 'versions', label: '版本控制' },
];

const LOG_LEVELS: Array<{ value: LogLevel; label: string; colorClass: string }> = [
  { value: 'default', label: '默认', colorClass: 'text-primary' },
  { value: 'ERROR', label: 'ERROR', colorClass: 'text-text-primary' },
  { value: 'INFO', label: 'INFO', colorClass: 'text-orange-500' },
  { value: 'DEBUG', label: 'DEBUG', colorClass: 'text-red-500' },
];

const ACTION_TONE_CLASS: Record<ActionTone, string> = {
  blue: 'border-primary/75 bg-primary/5 text-primary hover:bg-primary/10',
  purple:
    'border-purple-500/75 bg-purple-500/5 text-purple-600 hover:bg-purple-500/10 dark:text-purple-300',
  cyan: 'border-sky-500/75 bg-sky-500/5 text-sky-600 hover:bg-sky-500/10 dark:text-sky-300',
  orange:
    'border-orange-500/75 bg-orange-500/5 text-orange-500 hover:bg-orange-500/10 dark:text-orange-300',
  red: 'border-red-500/75 bg-red-500/5 text-red-500 hover:bg-red-500/10 dark:text-red-300',
};

const cx = (...classes: Array<string | false | null | undefined>) =>
  classes.filter(Boolean).join(' ');

function ToggleSwitch({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={cx(
        'relative h-[28px] w-[54px] shrink-0 rounded-full border transition-colors',
        checked ? 'border-primary bg-primary' : 'border-border-ide bg-slate-300 dark:bg-slate-600',
      )}
    >
      <span
        className={cx(
          'absolute left-[3px] top-1/2 h-[22px] w-[22px] -translate-y-1/2 rounded-full bg-white shadow-sm transition-transform',
          checked ? 'translate-x-[26px]' : 'translate-x-0',
        )}
      />
    </button>
  );
}

function SettingsCard({
  icon: Icon,
  title,
  children,
}: {
  icon: LucideIcon;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-lg border border-border-ide/80 bg-bg-panel p-6 shadow-[0_8px_28px_rgba(15,23,42,0.06)]">
      <div className="mb-7 flex items-center gap-3">
        <Icon className="h-6 w-6 text-primary" strokeWidth={2.2} />
        <h2 className="text-[12px] font-semibold text-text-primary">{title}</h2>
      </div>
      {children}
    </section>
  );
}

function FormRow({
  label,
  required,
  children,
  align = 'start',
}: {
  label: string;
  required?: boolean;
  children: React.ReactNode;
  align?: 'start' | 'center';
}) {
  return (
    <div
      className={cx(
        'grid grid-cols-[150px_minmax(0,1fr)] gap-5',
        align === 'center' ? 'items-center' : 'items-start',
      )}
    >
      <label className="pt-2 text-[12px] font-medium text-text-primary">
        {label}
        {required ? <span className="ml-1 text-red-500">*</span> : null}
      </label>
      <div>{children}</div>
    </div>
  );
}

function TextInput({
  value,
  onChange,
  placeholder,
  readOnly,
  suffix,
  ariaLabel,
}: {
  value: string;
  onChange?: (value: string) => void;
  placeholder?: string;
  readOnly?: boolean;
  suffix?: React.ReactNode;
  ariaLabel: string;
}) {
  return (
    <div className="flex h-10 items-center rounded-md border border-border-ide bg-bg-panel px-3 shadow-[inset_0_1px_0_rgba(15,23,42,0.03)] focus-within:border-primary/70 focus-within:ring-2 focus-within:ring-primary/15">
      <input
        aria-label={ariaLabel}
        readOnly={readOnly}
        value={value}
        placeholder={placeholder}
        onChange={(event) => onChange?.(event.target.value)}
        className="h-full min-w-0 flex-1 bg-transparent text-[12px] text-text-primary outline-none placeholder:text-text-muted"
      />
      {suffix}
    </div>
  );
}

function UploadDropzone({ title, hint }: { title: string; hint: string }) {
  return (
    <button
      type="button"
      className="flex h-[136px] w-full flex-col items-center justify-center rounded-md border border-dashed border-border-ide bg-bg-panel text-primary transition-colors hover:border-primary/70 hover:bg-primary/5"
    >
      <CloudUpload className="mb-2 h-8 w-8" strokeWidth={2} />
      <span className="text-[12px] font-semibold">{title}</span>
      <span className="mt-2 text-[12px] font-normal text-text-muted">{hint}</span>
    </button>
  );
}

function FxButton({ enabled }: { enabled: boolean }) {
  return (
    <button
      type="button"
      aria-label="编辑脚本表达式"
      disabled={!enabled}
      className={cx(
        'h-8 w-8 rounded-full border text-[12px] italic transition-colors',
        enabled
          ? 'border-primary/40 bg-primary/10 text-primary'
          : 'cursor-not-allowed border-border-ide bg-bg-canvas text-text-muted',
      )}
    >
      fx
    </button>
  );
}

function ActionButton({
  icon: Icon,
  label,
  tone,
}: {
  icon: LucideIcon;
  label: string;
  tone: ActionTone;
}) {
  return (
    <button
      type="button"
      className={cx(
        'flex h-[58px] min-w-[190px] items-center justify-center gap-3 rounded-md border text-[12px] font-semibold transition-colors',
        ACTION_TONE_CLASS[tone],
      )}
    >
      <Icon className="h-6 w-6" strokeWidth={2.1} />
      {label}
    </button>
  );
}

export function SettingsWorkbenchView() {
  const [activeTab, setActiveTab] = React.useState<SettingsTabId>('basic');
  const [applicationId] = React.useState('zP8YUbn5QnWkJrIQDtKYcQ');
  const [appName, setAppName] = React.useState('AIGIS');
  const [externalTag, setExternalTag] = React.useState('');
  const [description, setDescription] = React.useState(
    'AI - 人工智能\nGenerated - 自动生成\nInterface / Instant / Intelligent - 接口 / 即时 / 智能\nSystem / Service / Software - 系统 / 服务 / 软件',
  );
  const [i18nEnabled, setI18nEnabled] = React.useState(true);
  const [needLogin, setNeedLogin] = React.useState(true);
  const [limitLogin, setLimitLogin] = React.useState(true);
  const [disableHeartbeat, setDisableHeartbeat] = React.useState(false);
  const [logLevel, setLogLevel] = React.useState<LogLevel>('default');
  const [styleScriptEnabled, setStyleScriptEnabled] = React.useState(false);
  const [jsScriptEnabled, setJsScriptEnabled] = React.useState(false);
  const [routeScriptEnabled, setRouteScriptEnabled] = React.useState(false);

  const activeTabLabel = SETTINGS_TABS.find((tab) => tab.id === activeTab)?.label ?? '基本信息';

  const handleCopyApplicationId = React.useCallback(() => {
    void navigator.clipboard?.writeText(applicationId);
  }, [applicationId]);

  return (
    <div className="h-full min-h-0 overflow-auto bg-bg-canvas text-[12px] text-text-primary">
      <header className="sticky top-0 z-10 border-b border-border-ide bg-bg-panel/95 backdrop-blur">
        <div className="flex h-[76px] items-center gap-8 px-8">
          <div className="flex items-center gap-4 pr-8">
            <LayoutGrid className="h-9 w-9 text-primary" fill="currentColor" strokeWidth={1.8} />
            <h1 className="text-[12px] font-semibold tracking-normal text-text-primary">
              应用设置
            </h1>
          </div>
          <div className="h-8 w-px bg-border-ide" />
          <nav aria-label="应用设置标签页" className="flex h-full items-center gap-8">
            {SETTINGS_TABS.map((tab) => {
              const selected = tab.id === activeTab;
              return (
                <button
                  key={tab.id}
                  type="button"
                  aria-current={selected ? 'page' : undefined}
                  onClick={() => setActiveTab(tab.id)}
                  className={cx(
                    'relative h-full min-w-[72px] px-1 text-[12px] font-semibold transition-colors',
                    selected ? 'text-primary' : 'text-text-primary hover:text-primary',
                  )}
                >
                  {tab.label}
                  {selected ? (
                    <span className="absolute inset-x-0 bottom-0 h-[3px] rounded-full bg-primary" />
                  ) : null}
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      <main className="px-10 py-7">
        <div className="mb-7 flex items-center justify-between gap-5">
          <div className="flex items-center gap-2 text-[12px] font-medium text-text-muted">
            <Home className="h-5 w-5" />
            <ChevronRight className="h-4 w-4" />
            <span>应用管理</span>
            <ChevronRight className="h-4 w-4" />
            <span>应用设置</span>
            <ChevronRight className="h-4 w-4" />
            <span>{activeTabLabel}</span>
          </div>
          <button
            type="button"
            className="flex h-12 min-w-[128px] items-center justify-center gap-3 rounded-md bg-primary px-6 text-[12px] font-semibold text-white shadow-[0_10px_24px_rgba(37,99,235,0.24)] transition-colors hover:bg-primary/90"
          >
            <Save className="h-5 w-5" strokeWidth={2.1} />
            保存
          </button>
        </div>

        {activeTab === 'basic' ? (
          <div className="space-y-6">
            <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
              <SettingsCard icon={FileText} title="应用基础信息">
                <div className="space-y-4">
                  <FormRow label="应用ID" align="center">
                    <TextInput
                      ariaLabel="应用ID"
                      readOnly
                      value={applicationId}
                      suffix={
                        <button
                          type="button"
                          aria-label="复制应用ID"
                          title="复制应用ID"
                          onClick={handleCopyApplicationId}
                          className="ml-2 rounded p-1 text-primary hover:bg-primary/10"
                        >
                          <Copy className="h-4 w-4" strokeWidth={2} />
                        </button>
                      }
                    />
                  </FormRow>
                  <FormRow label="应用名称" required align="center">
                    <TextInput ariaLabel="应用名称" value={appName} onChange={setAppName} />
                  </FormRow>
                  <FormRow label="国际化" align="center">
                    <div className="flex items-center gap-6">
                      <ToggleSwitch
                        label="国际化"
                        checked={i18nEnabled}
                        onChange={setI18nEnabled}
                      />
                      <span className="text-[12px] font-medium text-text-muted">
                        {i18nEnabled ? '已开启' : '已关闭'}
                      </span>
                    </div>
                  </FormRow>
                  <FormRow label="应用外部标签" align="center">
                    <TextInput
                      ariaLabel="应用外部标签"
                      value={externalTag}
                      onChange={setExternalTag}
                      placeholder="请输入应用外部标签"
                    />
                  </FormRow>
                  <FormRow label="应用描述">
                    <textarea
                      aria-label="应用描述"
                      value={description}
                      onChange={(event) => setDescription(event.target.value)}
                      className="h-[136px] w-full resize-none rounded-md border border-border-ide bg-bg-panel px-3 py-3 text-[12px] leading-5 text-text-primary outline-none placeholder:text-text-muted focus:border-primary/70 focus:ring-2 focus:ring-primary/15"
                    />
                  </FormRow>
                </div>
              </SettingsCard>

              <SettingsCard icon={Palette} title="品牌与外观">
                <div className="space-y-10">
                  <FormRow label="应用Logo">
                    <UploadDropzone title="上传Logo" hint="建议尺寸 192 × 192px" />
                  </FormRow>
                  <FormRow label="应用图标">
                    <UploadDropzone title="上传图标" hint="建议尺寸 64 × 64px" />
                  </FormRow>
                </div>
              </SettingsCard>
            </div>

            <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
              <SettingsCard icon={ShieldCheck} title="访问与安全">
                <div className="space-y-4">
                  <FormRow label="需要登录" align="center">
                    <ToggleSwitch label="需要登录" checked={needLogin} onChange={setNeedLogin} />
                  </FormRow>
                  <FormRow label="限制登录权限" align="center">
                    <div className="flex flex-wrap items-center gap-8">
                      <ToggleSwitch
                        label="限制登录权限"
                        checked={limitLogin}
                        onChange={setLimitLogin}
                      />
                      <span className="text-[12px] text-text-muted">
                        需要显式配置权限的用户才能访问
                      </span>
                    </div>
                  </FormRow>
                  <FormRow label="禁用心跳" align="center">
                    <div className="flex flex-wrap items-center gap-8">
                      <ToggleSwitch
                        label="禁用心跳"
                        checked={disableHeartbeat}
                        onChange={setDisableHeartbeat}
                      />
                      <span className="text-[12px] text-text-muted">需要刷新页面生效</span>
                    </div>
                  </FormRow>
                  <FormRow label="日志级别" align="center">
                    <div className="flex flex-wrap items-center gap-7">
                      {LOG_LEVELS.map((level) => (
                        <label
                          key={level.value}
                          className={cx(
                            'flex cursor-pointer items-center gap-2 text-[12px] font-medium',
                            level.colorClass,
                          )}
                        >
                          <input
                            type="radio"
                            name="settings-log-level"
                            value={level.value}
                            checked={logLevel === level.value}
                            onChange={() => setLogLevel(level.value)}
                            className="h-4 w-4 accent-primary"
                          />
                          {level.label}
                        </label>
                      ))}
                    </div>
                  </FormRow>
                </div>
              </SettingsCard>

              <SettingsCard icon={Code2} title="扩展脚本">
                <div className="space-y-7">
                  {[
                    {
                      label: '启用样式脚本',
                      checked: styleScriptEnabled,
                      onChange: setStyleScriptEnabled,
                    },
                    { label: '启用JS脚本', checked: jsScriptEnabled, onChange: setJsScriptEnabled },
                    {
                      label: '启用路由脚本',
                      checked: routeScriptEnabled,
                      onChange: setRouteScriptEnabled,
                    },
                  ].map((script) => (
                    <FormRow key={script.label} label={script.label} align="center">
                      <div className="flex items-center gap-6">
                        <ToggleSwitch
                          label={script.label}
                          checked={script.checked}
                          onChange={script.onChange}
                        />
                        <FxButton enabled={script.checked} />
                      </div>
                    </FormRow>
                  ))}
                </div>
              </SettingsCard>
            </div>

            <section className="flex flex-wrap items-center justify-between gap-5 rounded-lg border border-border-ide/80 bg-bg-panel px-14 py-6 shadow-[0_8px_28px_rgba(15,23,42,0.06)]">
              <ActionButton icon={Download} label="导出应用" tone="blue" />
              <ActionButton icon={Download} label="按模块导出" tone="purple" />
              <ActionButton icon={Upload} label="导出资源包" tone="cyan" />
              <ActionButton icon={Upload} label="导入应用" tone="orange" />
              <ActionButton icon={Trash2} label="删除应用" tone="red" />
            </section>
          </div>
        ) : (
          <section className="flex min-h-[420px] items-center justify-center rounded-lg border border-border-ide bg-bg-panel shadow-[0_8px_28px_rgba(15,23,42,0.06)]">
            <div className="text-center">
              <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <LayoutGrid className="h-7 w-7" />
              </div>
              <h2 className="text-[12px] font-semibold text-text-primary">
                {activeTabLabel}暂未接入
              </h2>
              <p className="mt-2 text-[12px] text-text-muted">当前版本先完成应用设置基础页还原。</p>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
