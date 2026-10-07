import { applicationsText } from '../../i18n';
import { useCurrentLocale } from '@shenbi/i18n';
import { type ReactNode } from 'react';
import { CheckOutlined, CloseOutlined, LayoutOutlined, MenuFoldOutlined } from '@ant-design/icons';
import { Button, Divider, Drawer, Segmented, Switch, Typography } from 'antd';
import {
  APPLICATION_MENU_BACKGROUNDS,
  APPLICATION_THEME_COLORS,
  DEFAULT_APPLICATION_LAYOUT_SETTINGS,
  type ApplicationLayoutSettings,
  type ApplicationNavigationMode,
  type ApplicationPageStyle,
} from './application-layout-settings';

interface ApplicationSettingsDrawerProps {
  open: boolean;
  onClose: () => void;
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
    get label() {
      return applicationsText('light');
    },
    className: 'application-settings-style-light',
    get ariaLabel() {
      return applicationsText('useLightPageStyle');
    },
  },
  {
    value: 'side-dark',
    get label() {
      return applicationsText('darkSidebar');
    },
    className: 'application-settings-style-side-dark',
    get ariaLabel() {
      return applicationsText('useDarkSidebarPageStyle');
    },
  },
  {
    value: 'dark',
    get label() {
      return applicationsText('dark');
    },
    className: 'application-settings-style-dark',
    get ariaLabel() {
      return applicationsText('useDarkPageStyle');
    },
  },
];

function SettingSection({ title, children }: { title: string; children: ReactNode }) {
  useCurrentLocale();
  return (
    <section className="application-settings-section">
      <Typography.Title level={5}>{title}</Typography.Title>
      {children}
    </section>
  );
}

export function ApplicationSettingsDrawer({
  open,
  onClose,
  settings,
  onChange,
}: ApplicationSettingsDrawerProps) {
  useCurrentLocale();
  const fixedSidebarDisabled = settings.navigationMode === 'top';

  const updateSettings = (patch: Partial<ApplicationLayoutSettings>) => {
    onChange({ ...settings, ...patch });
  };

  return (
    <>
      <Drawer
        className="application-settings-drawer"
        closeIcon={<CloseOutlined />}
        destroyOnHidden
        open={open}
        placement="right"
        size={360}
        title={applicationsText('pageAppearance')}
        onClose={onClose}
      >
        <SettingSection title={applicationsText('pageStyle')}>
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

        <SettingSection title={applicationsText('primaryColor')}>
          <div className="application-settings-color-options">
            {APPLICATION_THEME_COLORS.map((item) => {
              const active = settings.primaryColor === item.color;
              return (
                <button
                  aria-label={applicationsText('usePrimaryColor', { value0: item.label })}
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

        <SettingSection title={applicationsText('menuBackground')}>
          <div className="application-settings-color-options">
            {APPLICATION_MENU_BACKGROUNDS.map((item) => {
              const active = settings.menuBackground === item.value;
              const lightPreview = item.value === '#ffffff';
              return (
                <button
                  aria-label={applicationsText('useMenuBackground', { value0: item.label })}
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

        <SettingSection title={applicationsText('navigationMode')}>
          <Segmented<ApplicationNavigationMode>
            block
            options={[
              { label: applicationsText('sideMenu'), value: 'side', icon: <MenuFoldOutlined /> },
              { label: applicationsText('topNavigation'), value: 'top', icon: <LayoutOutlined /> },
            ]}
            value={settings.navigationMode}
            onChange={(value) => updateSettings({ navigationMode: value })}
          />
        </SettingSection>

        <div className="application-settings-row">
          <span>{applicationsText('contentWidth')}</span>
          <div className="application-settings-button-group">
            <button
              aria-label={applicationsText('useFluidContentWidth')}
              aria-pressed={settings.contentWidth === 'fluid'}
              className={settings.contentWidth === 'fluid' ? 'active' : ''}
              type="button"
              onClick={() => updateSettings({ contentWidth: 'fluid' })}
            >
              {applicationsText('fluid')}
            </button>
            <button
              aria-label={applicationsText('useFixedContentWidth')}
              aria-pressed={settings.contentWidth === 'fixed'}
              className={settings.contentWidth === 'fixed' ? 'active' : ''}
              type="button"
              onClick={() => updateSettings({ contentWidth: 'fixed' })}
            >
              {applicationsText('fixed')}
            </button>
          </div>
        </div>

        <div className="application-settings-row">
          <span>{applicationsText('fixedHeader')}</span>
          <Switch
            aria-label={applicationsText('fixedHeader')}
            checked={settings.fixedHeader}
            onChange={(checked) => updateSettings({ fixedHeader: checked })}
          />
        </div>

        <div className="application-settings-row">
          <span className={fixedSidebarDisabled ? 'application-settings-muted' : undefined}>
            {applicationsText('fixedSidebar')}
          </span>
          <Switch
            aria-label={applicationsText('fixedSidebar')}
            checked={fixedSidebarDisabled ? false : settings.fixedSidebar}
            disabled={fixedSidebarDisabled}
            onChange={(checked) => updateSettings({ fixedSidebar: checked })}
          />
        </div>

        <Divider />

        <div className="application-settings-actions">
          <Button block onClick={() => onChange({ ...DEFAULT_APPLICATION_LAYOUT_SETTINGS })}>
            {applicationsText('resetSettings')}
          </Button>
        </div>
      </Drawer>
    </>
  );
}
