import { useState, type ReactNode } from 'react';
import {
  CheckOutlined,
  CloseOutlined,
  LayoutOutlined,
  MenuFoldOutlined,
  SettingOutlined,
} from '@ant-design/icons';
import { Button, Divider, Drawer, Segmented, Switch, Tooltip, Typography } from 'antd';
import {
  APPLICATION_MENU_BACKGROUNDS,
  APPLICATION_THEME_COLORS,
  DEFAULT_APPLICATION_LAYOUT_SETTINGS,
  type ApplicationLayoutSettings,
  type ApplicationNavigationMode,
  type ApplicationPageStyle,
} from './application-layout-settings';

interface ApplicationSettingsDrawerProps {
  settings: ApplicationLayoutSettings;
  onChange: (settings: ApplicationLayoutSettings) => void;
}

const PAGE_STYLE_OPTIONS: Array<{
  value: ApplicationPageStyle;
  label: string;
  className: string;
  ariaLabel: string;
}> = [
  {
    value: 'light',
    label: '亮色',
    className: 'application-settings-style-light',
    ariaLabel: '使用亮色页面风格',
  },
  {
    value: 'side-dark',
    label: '深色侧栏',
    className: 'application-settings-style-side-dark',
    ariaLabel: '使用深色侧边栏页面风格',
  },
  {
    value: 'dark',
    label: '暗色',
    className: 'application-settings-style-dark',
    ariaLabel: '使用暗色页面风格',
  },
];

function SettingSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="application-settings-section">
      <Typography.Title level={5}>{title}</Typography.Title>
      {children}
    </section>
  );
}

export function ApplicationSettingsDrawer({ settings, onChange }: ApplicationSettingsDrawerProps) {
  const [open, setOpen] = useState(false);
  const fixedSidebarDisabled = settings.navigationMode === 'top';

  const updateSettings = (patch: Partial<ApplicationLayoutSettings>) => {
    onChange({ ...settings, ...patch });
  };

  return (
    <>
      <Tooltip title="页面外观设置" placement="left">
        <Button
          aria-label="打开应用外观设置"
          className="application-settings-trigger"
          icon={<SettingOutlined />}
          type="primary"
          onClick={() => setOpen(true)}
        />
      </Tooltip>

      <Drawer
        className="application-settings-drawer"
        closeIcon={<CloseOutlined />}
        destroyOnHidden
        open={open}
        placement="right"
        size={360}
        title="页面风格设置"
        onClose={() => setOpen(false)}
      >
        <SettingSection title="页面风格">
          <div className="application-settings-style-options">
            {PAGE_STYLE_OPTIONS.map((option) => {
              const active = settings.pageStyle === option.value;
              return (
                <button
                  aria-label={option.ariaLabel}
                  aria-pressed={active}
                  className={[
                    'application-settings-style-option',
                    option.className,
                    active ? 'application-settings-option-active' : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  key={option.value}
                  type="button"
                  onClick={() => updateSettings({ pageStyle: option.value })}
                >
                  <span className="application-settings-style-preview" />
                  {active ? <CheckOutlined /> : null}
                  <span>{option.label}</span>
                </button>
              );
            })}
          </div>
        </SettingSection>

        <SettingSection title="主题色">
          <div className="application-settings-color-options">
            {APPLICATION_THEME_COLORS.map((item) => {
              const active = settings.primaryColor === item.color;
              return (
                <button
                  aria-label={`使用${item.label}主题色`}
                  aria-pressed={active}
                  className="application-settings-color-option"
                  key={item.key}
                  style={{ backgroundColor: item.color }}
                  title={item.label}
                  type="button"
                  onClick={() => updateSettings({ primaryColor: item.color })}
                >
                  {active ? <CheckOutlined /> : null}
                </button>
              );
            })}
          </div>
        </SettingSection>

        <SettingSection title="菜单背景色">
          <div className="application-settings-color-options">
            {APPLICATION_MENU_BACKGROUNDS.map((item) => {
              const active = settings.menuBackground === item.value;
              const lightPreview = item.value === '#ffffff';
              return (
                <button
                  aria-label={`使用${item.label}菜单背景`}
                  aria-pressed={active}
                  className={[
                    'application-settings-color-option',
                    'application-settings-menu-background-option',
                    lightPreview ? 'application-settings-color-option-light' : '',
                    item.value === 'auto' ? 'application-settings-color-option-auto' : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  key={item.key}
                  style={{ background: item.preview }}
                  title={item.label}
                  type="button"
                  onClick={() => updateSettings({ menuBackground: item.value })}
                >
                  {active ? <CheckOutlined /> : null}
                </button>
              );
            })}
          </div>
        </SettingSection>

        <Divider />

        <SettingSection title="导航模式">
          <Segmented<ApplicationNavigationMode>
            block
            options={[
              { label: '侧边菜单', value: 'side', icon: <MenuFoldOutlined /> },
              { label: '顶部导航', value: 'top', icon: <LayoutOutlined /> },
            ]}
            value={settings.navigationMode}
            onChange={(value) => updateSettings({ navigationMode: value })}
          />
        </SettingSection>

        <div className="application-settings-row">
          <span>内容宽度</span>
          <div className="application-settings-button-group">
            <button
              aria-label="使用流式内容宽度"
              aria-pressed={settings.contentWidth === 'fluid'}
              className={settings.contentWidth === 'fluid' ? 'active' : ''}
              type="button"
              onClick={() => updateSettings({ contentWidth: 'fluid' })}
            >
              流式
            </button>
            <button
              aria-label="使用固定内容宽度"
              aria-pressed={settings.contentWidth === 'fixed'}
              className={settings.contentWidth === 'fixed' ? 'active' : ''}
              type="button"
              onClick={() => updateSettings({ contentWidth: 'fixed' })}
            >
              固定
            </button>
          </div>
        </div>

        <div className="application-settings-row">
          <span>固定页头</span>
          <Switch
            aria-label="固定页头"
            checked={settings.fixedHeader}
            onChange={(checked) => updateSettings({ fixedHeader: checked })}
          />
        </div>

        <div className="application-settings-row">
          <span className={fixedSidebarDisabled ? 'application-settings-muted' : undefined}>
            固定侧边栏
          </span>
          <Switch
            aria-label="固定侧边栏"
            checked={fixedSidebarDisabled ? false : settings.fixedSidebar}
            disabled={fixedSidebarDisabled}
            onChange={(checked) => updateSettings({ fixedSidebar: checked })}
          />
        </div>

        <Divider />

        <div className="application-settings-actions">
          <Button block onClick={() => onChange({ ...DEFAULT_APPLICATION_LAYOUT_SETTINGS })}>
            重置设置
          </Button>
        </div>
      </Drawer>
    </>
  );
}
