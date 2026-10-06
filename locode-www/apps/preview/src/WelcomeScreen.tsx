import { previewText, usePreviewLocale } from './frontend-i18n';
/**
 * WelcomeScreen — shown on first launch when no project exists.
 * Uses semantic CSS variables for full Dark/Light/Cursor/WebStorm theme support.
 */

import React, { useCallback, useEffect, useState } from 'react';
import { FilePlus2, FolderOpen, FolderGit2, Clock, ArrowRight, ArrowLeft, X } from 'lucide-react';
import { useTranslation } from '@shenbi/i18n';
import type { ActiveProjectConfig } from './constants';
import { createLocalProjectConfig } from './constants';
import { loadProjectList, upsertProjectInList } from './project-registry';
import { toRuntimeProjectListItem } from './project-catalog';
import type { RuntimeProjectListItem, RuntimeProjectSyncStatus } from './project-catalog';
import type { LocodeTenantOption } from '../../locode-shell/src/locode/application';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface WelcomeScreenProps {
  projects?: RuntimeProjectListItem[] | undefined;
  tenantApplications?: RuntimeProjectListItem[] | undefined;
  tenantOptions?: LocodeTenantOption[] | undefined;
  selectedTopUnit?: string | undefined;
  tenantApplicationsLoading?: boolean | undefined;
  onSelectTenant?: ((topUnit: string) => Promise<void> | void) | undefined;
  onSelectProject: (config: ActiveProjectConfig) => void;
  allowCreateProject?: boolean | undefined;
  /** Initial local project picker mode. */
  initialMode?: Mode | undefined;
  /** Called when user dismisses the overlay (only for non-first-launch usage) */
  onClose?: (() => void) | undefined;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function timeAgo(ts: number, t: any): string {
  const diff = (Date.now() - ts) / 1000;
  if (diff < 60) return t('welcome.timeAgo.justNow');
  if (diff < 3600) return t('welcome.timeAgo.minutesAgo', { count: Math.floor(diff / 60) });
  if (diff < 86400) return t('welcome.timeAgo.hoursAgo', { count: Math.floor(diff / 3600) });
  return t('welcome.timeAgo.daysAgo', { count: Math.floor(diff / 86400) });
}

function getProjectStatusMeta(
  status: RuntimeProjectSyncStatus,
  t: any,
): {
  label: string;
  color: string;
  background: string;
} {
  if (status === 'deleted') {
    return {
      label: t('welcome.status.deleted'),
      color: 'var(--color-text-muted)',
      background: 'rgba(148, 163, 184, 0.14)',
    };
  }
  if (status === 'cloud') {
    return {
      label: t('welcome.status.cloud'),
      color: 'var(--color-primary)',
      background: 'rgba(75, 158, 250, 0.14)',
    };
  }
  return {
    label: t('welcome.status.normal'),
    color: '#6ee7b7',
    background: 'rgba(16, 185, 129, 0.14)',
  };
}

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------

function ActionCard({
  icon,
  title,
  disabled,
  disabledReason,
  active,
  onClick,
}: {
  icon: React.ReactNode;
  title: string;
  disabled?: boolean;
  disabledReason?: string;
  active?: boolean;
  onClick: () => void;
}) {
  usePreviewLocale();
  const [hovered, setHovered] = useState(false);

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        paddingTop: 24, // Fixed top spacing for icon alignment
        paddingLeft: 12,
        paddingRight: 12,
        width: 132,
        height: 114, // Fixed height to accommodate 2-line wraps perfectly
        borderRadius: 16,
        opacity: disabled ? 0.4 : 1,
        cursor: disabled ? 'not-allowed' : 'pointer',

        // Ultra-minimalist styling
        background:
          active || (hovered && !disabled)
            ? 'var(--color-primary-bg)' // Faint transparent light blue background
            : 'transparent',
        transition: 'background 0.2s ease',
      }}
      onClick={disabled ? undefined : onClick}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      title={disabled ? disabledReason : undefined}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          height: 32, // Fixed height forces horizontal alignment across all cards
          color:
            active || (hovered && !disabled)
              ? 'var(--color-primary)'
              : 'var(--color-text-secondary)',
          transition: 'color 0.2s ease',
        }}
      >
        {icon}
      </div>
      <div
        style={{
          marginTop: 14, // Fixed gap from icon bottom
          fontSize: 13,
          lineHeight: 1.3,
          textAlign: 'center',
          maxHeight: 36, // Sufficient for 2 lines
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          color:
            active || (hovered && !disabled) ? 'var(--color-primary)' : 'var(--color-text-primary)',
          fontWeight: 500, // Never change weight on hover (prevents "getting bigger" feel)
          transition: 'color 0.2s ease',
        }}
      >
        {title}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Main Component
// ---------------------------------------------------------------------------

export type Mode = 'idle' | 'new' | 'open';
type CreateStep = 'template' | 'name';

export function resolveWelcomeInitialMode(initialMode?: Mode | undefined): Mode {
  return initialMode ?? 'open';
}

// ---------------------------------------------------------------------------
// Custom Cover Components for Mockup Precision
// ---------------------------------------------------------------------------

const CoverBlank = () => (
  <div
    style={{ width: 68, height: 68, border: '2px dashed #6b7fa3', borderRadius: 8, opacity: 0.8 }}
  />
);

const CoverAdmin = () => (
  <svg width="100" height="68" viewBox="0 0 100 68" fill="none" xmlns="http://www.w3.org/2000/svg">
    <rect width="100" height="68" rx="6" fill="#F8FAFC" />
    <rect width="24" height="68" fill="#1E293B" />
    <rect x="6" y="8" width="12" height="2" rx="1" fill="#475569" />
    <rect x="6" y="14" width="8" height="2" rx="1" fill="#475569" />
    <rect x="6" y="20" width="10" height="2" rx="1" fill="#475569" />
    {/* header */}
    <rect x="28" y="6" width="60" height="4" rx="2" fill="#E2E8F0" />
    {/* content boxes */}
    <rect x="28" y="16" width="32" height="20" rx="2" fill="#FFFFFF" stroke="#E2E8F0" />
    <rect x="64" y="16" width="28" height="20" rx="2" fill="#FFFFFF" stroke="#E2E8F0" />
    <rect x="28" y="40" width="64" height="22" rx="2" fill="#FFFFFF" stroke="#E2E8F0" />
    {/* fake charts */}
    <circle cx="44" cy="26" r="6" stroke="#3B82F6" strokeWidth="2" />
    <circle cx="78" cy="26" r="6" fill="#10B981" />
    <path
      d="M32 54 L 40 46 L 50 50 L 60 44 L 70 48 L 86 42"
      stroke="#F59E0B"
      strokeWidth="1.5"
      strokeLinejoin="round"
      fill="none"
    />
    {/* fake user profile */}
    <circle cx="78" cy="52" r="4" fill="#64748B" />
    <path d="M74 58 Q 78 52 82 58" stroke="#64748B" strokeWidth="1.5" fill="none" />
  </svg>
);

const CoverPortal = () => (
  <svg width="100" height="68" viewBox="0 0 100 68" fill="none" xmlns="http://www.w3.org/2000/svg">
    {/* Desktop Browser Window Frame (Light) */}
    <rect width="100" height="68" rx="6" fill="#F8FAFC" />
    {/* Header Navbar */}
    <rect x="0" y="0" width="100" height="8" fill="#FFFFFF" rx="3" />
    <rect x="0" y="4" width="100" height="4" fill="#FFFFFF" />
    <rect x="0" y="8" width="100" height="0.5" fill="#E2E8F0" />
    <rect x="6" y="3" width="10" height="2" rx="1" fill="#3B82F6" />
    <rect x="74" y="3.5" width="4" height="1" rx="0.5" fill="#94A3B8" />
    <rect x="80" y="3.5" width="4" height="1" rx="0.5" fill="#94A3B8" />
    <rect x="86" y="3.5" width="4" height="1" rx="0.5" fill="#94A3B8" />
    <rect x="92" y="3" width="4" height="2" rx="0.5" fill="#3B82F6" />

    {/* Hero Section */}
    <rect x="0" y="8" width="100" height="24" fill="#EFF6FF" />
    {/* Hero Text */}
    <rect x="10" y="14" width="24" height="4" rx="1" fill="#1E293B" />
    <rect x="10" y="20" width="30" height="2" rx="1" fill="#475569" />
    <rect x="10" y="24" width="18" height="2" rx="1" fill="#475569" />
    <rect x="10" y="28" width="12" height="3" rx="1.5" fill="#3B82F6" />
    {/* Hero Image */}
    <rect x="60" y="12" width="30" height="16" rx="2" fill="#DBEAFE" />
    <circle cx="75" cy="20" r="4" fill="#BFDBFE" />

    {/* Features Section (3 columns) */}
    <rect
      x="10"
      y="38"
      width="22"
      height="22"
      rx="2"
      fill="#FFFFFF"
      stroke="#E2E8F0"
      strokeWidth="0.5"
    />
    <circle cx="21" cy="45" r="3" fill="#10B981" />
    <rect x="14" y="51" width="14" height="1.5" rx="0.5" fill="#94A3B8" />
    <rect x="14" y="54" width="10" height="1.5" rx="0.5" fill="#94A3B8" />

    <rect
      x="39"
      y="38"
      width="22"
      height="22"
      rx="2"
      fill="#FFFFFF"
      stroke="#E2E8F0"
      strokeWidth="0.5"
    />
    <circle cx="50" cy="45" r="3" fill="#F59E0B" />
    <rect x="43" y="51" width="14" height="1.5" rx="0.5" fill="#94A3B8" />
    <rect x="43" y="54" width="10" height="1.5" rx="0.5" fill="#94A3B8" />

    <rect
      x="68"
      y="38"
      width="22"
      height="22"
      rx="2"
      fill="#FFFFFF"
      stroke="#E2E8F0"
      strokeWidth="0.5"
    />
    <circle cx="79" cy="45" r="3" fill="#8B5CF6" />
    <rect x="72" y="51" width="14" height="1.5" rx="0.5" fill="#94A3B8" />
    <rect x="72" y="54" width="10" height="1.5" rx="0.5" fill="#94A3B8" />
  </svg>
);

const CoverDashboard = () => (
  <svg width="100" height="68" viewBox="0 0 100 68" fill="none" xmlns="http://www.w3.org/2000/svg">
    <rect width="100" height="68" rx="6" fill="#0F172A" />
    <rect width="100" height="12" fill="#1E293B" />
    <rect x="8" y="4" width="20" height="3" rx="1.5" fill="#3B82F6" />
    <rect x="32" y="4" width="10" height="3" rx="1.5" fill="#64748B" />
    <rect x="46" y="4" width="12" height="3" rx="1.5" fill="#64748B" />
    {/* Main chart */}
    <rect x="6" y="16" width="56" height="30" rx="2" fill="#1E293B" />
    <path
      d="M10 38 L 22 24 L 30 30 L 42 20 L 56 28"
      stroke="#3B82F6"
      strokeWidth="1.5"
      strokeLinejoin="round"
      fill="none"
    />
    <path
      d="M10 42 L 20 34 L 32 38 L 44 28 L 56 36"
      stroke="#10B981"
      strokeWidth="1.5"
      strokeLinejoin="round"
      fill="none"
    />
    {/* side charts */}
    <rect x="66" y="16" width="28" height="13" rx="2" fill="#1E293B" />
    <circle cx="80" cy="22.5" r="4" stroke="#F59E0B" strokeWidth="1.5" />
    <circle cx="80" cy="22.5" r="1.5" fill="#F59E0B" />
    <rect x="66" y="33" width="28" height="13" rx="2" fill="#1E293B" />
    <rect x="70" y="38" width="4" height="6" rx="1" fill="#3B82F6" />
    <rect x="76" y="36" width="4" height="8" rx="1" fill="#10B981" />
    <rect x="82" y="39" width="4" height="5" rx="1" fill="#F59E0B" />
    <rect x="88" y="35" width="4" height="9" rx="1" fill="#8B5CF6" />
    {/* bottom panels */}
    <rect x="6" y="50" width="26" height="14" rx="2" fill="#1E293B" />
    <circle cx="19" cy="57" r="4" stroke="#8B5CF6" strokeWidth="1.5" />
    <rect x="36" y="50" width="58" height="14" rx="2" fill="#1E293B" />
    {/* fake map dots */}
    <circle cx="50" cy="55" r="1.5" fill="#475569" />
    <circle cx="54" cy="58" r="2" fill="#64748B" />
    <circle cx="58" cy="54" r="1" fill="#475569" />
    <circle cx="68" cy="56" r="2.5" fill="#64748B" />
    <circle cx="76" cy="53" r="1.5" fill="#475569" />
    <circle cx="82" cy="57" r="1" fill="#475569" />
  </svg>
);

// ---------------------------------------------------------------------------
// Mobile Cover Components (Android Studio Style Precision)
// ---------------------------------------------------------------------------

const CoverMobileBasic = () => (
  <svg width="100" height="68" viewBox="0 0 100 68" fill="none" xmlns="http://www.w3.org/2000/svg">
    <rect x="33" y="0" width="34" height="68" rx="6" fill="#1E293B" />
    <rect x="35" y="2" width="30" height="64" rx="4" fill="#F8FAFC" />
    <rect x="35" y="2" width="30" height="10" rx="4" fill="#3B82F6" />
    <path d="M 39 7 L 43 7" stroke="white" strokeWidth="1.5" strokeLinecap="round" />

    <rect
      x="39"
      y="16"
      width="22"
      height="12"
      rx="2"
      fill="#FFFFFF"
      stroke="#E2E8F0"
      strokeWidth="0.5"
    />
    <rect x="42" y="19" width="10" height="2" rx="1" fill="#94A3B8" />
    <rect x="42" y="23" width="14" height="2" rx="1" fill="#E2E8F0" />

    <rect
      x="39"
      y="32"
      width="22"
      height="12"
      rx="2"
      fill="#FFFFFF"
      stroke="#E2E8F0"
      strokeWidth="0.5"
    />
    <rect x="42" y="35" width="16" height="2" rx="1" fill="#94A3B8" />
    <rect x="42" y="39" width="8" height="2" rx="1" fill="#E2E8F0" />

    <rect
      x="39"
      y="48"
      width="22"
      height="12"
      rx="2"
      fill="#FFFFFF"
      stroke="#E2E8F0"
      strokeWidth="0.5"
    />
    <rect x="42" y="51" width="12" height="2" rx="1" fill="#94A3B8" />
    <rect x="42" y="55" width="10" height="2" rx="1" fill="#E2E8F0" />

    <circle cx="59" cy="58" r="5" fill="#10B981" />
    <path
      d="M 59 55 L 59 61 M 56 58 L 62 58"
      stroke="#FFFFFF"
      strokeWidth="1.5"
      strokeLinecap="round"
    />
  </svg>
);

const CoverMobileBottomNav = () => (
  <svg width="100" height="68" viewBox="0 0 100 68" fill="none" xmlns="http://www.w3.org/2000/svg">
    <rect x="33" y="0" width="34" height="68" rx="6" fill="#1E293B" />
    <rect x="35" y="2" width="30" height="64" rx="4" fill="#F8FAFC" />
    <rect x="35" y="2" width="30" height="10" rx="4" fill="#3B82F6" />

    <rect
      x="39"
      y="16"
      width="22"
      height="32"
      rx="2"
      fill="#FFFFFF"
      stroke="#E2E8F0"
      strokeWidth="0.5"
    />
    <circle cx="50" cy="24" r="5" fill="#E2E8F0" />
    <rect x="44" y="34" width="12" height="2" rx="1" fill="#94A3B8" />
    <rect x="42" y="40" width="16" height="2" rx="1" fill="#CBD5E1" />

    <rect
      x="35"
      y="54"
      width="30"
      height="12"
      rx="4"
      fill="#FFFFFF"
      stroke="#E2E8F0"
      strokeWidth="0.5"
    />
    <circle cx="41" cy="60" r="2.5" fill="#3B82F6" />
    <circle cx="50" cy="60" r="2" fill="#94A3B8" />
    <circle cx="59" cy="60" r="2" fill="#94A3B8" />
  </svg>
);

// ---------------------------------------------------------------------------
// Built-in project templates
// ---------------------------------------------------------------------------

interface ProjectTemplate {
  id: string;
  name: string;
  cover?: React.ReactNode;
}

interface ProjectTypeCategory {
  id: string;
  name: string;
  templates: ProjectTemplate[];
}

// ---------------------------------------------------------------------------
// WelcomeScreen Component
// ---------------------------------------------------------------------------

export function WelcomeScreen({
  projects,
  tenantApplications = [],
  tenantOptions = [],
  selectedTopUnit,
  tenantApplicationsLoading = false,
  onSelectTenant,
  onSelectProject,
  allowCreateProject = true,
  initialMode,
  onClose,
}: WelcomeScreenProps) {
  usePreviewLocale();
  const { t } = useTranslation('preview');

  const PROJECT_CATEGORIES: ProjectTypeCategory[] = [
    {
      id: 'web',
      name: t('welcome.categories.web'),
      templates: [
        { id: 'blank', name: t('welcome.templates.blank'), cover: <CoverBlank /> },
        { id: 'admin', name: t('welcome.templates.admin'), cover: <CoverAdmin /> },
        { id: 'portal', name: t('welcome.templates.portal'), cover: <CoverPortal /> },
        { id: 'dashboard', name: t('welcome.templates.dashboard'), cover: <CoverDashboard /> },
      ],
    },
    {
      id: 'mobile',
      name: t('welcome.categories.mobile'),
      templates: [
        { id: 'mobile-blank', name: t('welcome.templates.mobileBlank'), cover: <CoverBlank /> },
        { id: 'mobile-basic', name: t('welcome.templates.basic'), cover: <CoverMobileBasic /> },
        {
          id: 'mobile-bottom-nav',
          name: t('welcome.templates.bottomNav'),
          cover: <CoverMobileBottomNav />,
        },
      ],
    },
  ];

  const [mode, setMode] = useState<Mode>(() =>
    allowCreateProject ? resolveWelcomeInitialMode(initialMode) : 'open',
  );
  const [newName, setNewName] = useState('');
  const [recentProjects, setRecentProjects] = useState<RuntimeProjectListItem[]>(projects ?? []);
  // Template wizard state
  const [createStep, setCreateStep] = useState<CreateStep>('template');
  const [activeCategoryId, setActiveCategoryId] = useState(PROJECT_CATEGORIES[0]?.id || 'web');
  const [selectedTemplateId, setSelectedTemplateId] = useState<string | null>(null);
  const activeCategory = (PROJECT_CATEGORIES.find((c) => c.id === activeCategoryId) ||
    PROJECT_CATEGORIES[0]) as ProjectTypeCategory;

  const [creatingProject, setCreatingProject] = useState(false);
  const [tenantApplicationPage, setTenantApplicationPage] = useState(0);

  // Load recent projects
  useEffect(() => {
    if (projects) {
      setRecentProjects(projects);
      return;
    }
    void loadProjectList().then((list) => {
      setRecentProjects(
        list
          .sort((a, b) => b.lastOpenedAt - a.lastOpenedAt)
          .map((project) => toRuntimeProjectListItem(project)),
      );
    });
  }, [projects]);

  useEffect(() => {
    setTenantApplicationPage(0);
  }, [selectedTopUnit, tenantApplications.length]);

  const handleCreate = useCallback(async () => {
    if (creatingProject) {
      return;
    }
    const name = newName.trim() || t('welcome.create.blankProject');
    setCreatingProject(true);
    try {
      const nextConfig = createLocalProjectConfig(name);
      await upsertProjectInList(nextConfig);
      onSelectProject(nextConfig);
    } finally {
      setCreatingProject(false);
    }
  }, [creatingProject, newName, onSelectProject, t]);

  const handleOpenProject = useCallback(
    (config: ActiveProjectConfig) => {
      const openedProject = { ...config, lastOpenedAt: Date.now() };
      void upsertProjectInList(openedProject);
      onSelectProject(openedProject);
    },
    [onSelectProject],
  );

  const tenantApplicationPageSize = 6;
  const tenantApplicationPageCount = Math.max(
    1,
    Math.ceil(tenantApplications.length / tenantApplicationPageSize),
  );
  const tenantApplicationPageIndex = Math.min(
    tenantApplicationPage,
    tenantApplicationPageCount - 1,
  );
  const visibleTenantApplications = tenantApplications.slice(
    tenantApplicationPageIndex * tenantApplicationPageSize,
    tenantApplicationPageIndex * tenantApplicationPageSize + tenantApplicationPageSize,
  );
  const visibleRecentProjects = recentProjects.slice(0, 3);
  const canPageTenantApplications = tenantApplicationPageCount > 1;

  const renderOpenProjectTile = (
    project: RuntimeProjectListItem,
    options: { recent: boolean; compact?: boolean },
  ) => {
    const key = project.id ?? project.vfsProjectId;
    const statusMeta = getProjectStatusMeta(project.syncStatus, t);
    const tenantLabel = project.tenantName ?? project.topUnit;
    const metaItems: React.ReactNode[] = [];
    if (options.recent) {
      metaItems.push(
        <span key="time" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
          <Clock size={10} />
          {timeAgo(project.lastOpenedAt, t)}
        </span>,
      );
    } else if (tenantLabel) {
      metaItems.push(<span key="tenant">{tenantLabel}</span>);
    }
    return (
      <button
        key={`${options.recent ? 'recent' : 'tenant'}-${key}`}
        type="button"
        onClick={() => handleOpenProject(project)}
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          width: '100%',
          minHeight: options.compact ? 58 : 64,
          padding: options.compact ? '10px 12px' : '12px 14px',
          background: 'transparent',
          border: '1px solid transparent',
          borderRadius: 8,
          cursor: 'pointer',
          textAlign: 'left',
          color:
            project.syncStatus === 'deleted'
              ? 'var(--color-text-secondary)'
              : 'var(--color-text-primary)',
          opacity: project.syncStatus === 'deleted' ? 0.82 : 1,
          transition: 'background 0.15s',
        }}
        onMouseEnter={(event) => {
          event.currentTarget.style.background = 'var(--color-primary-bg)';
          event.currentTarget.style.borderColor = 'rgba(75, 158, 250, 0.18)';
        }}
        onMouseLeave={(event) => {
          event.currentTarget.style.background = 'transparent';
          event.currentTarget.style.borderColor = 'transparent';
        }}
      >
        <FolderGit2
          size={16}
          style={{
            color: 'var(--color-text-muted)',
            flexShrink: 0,
          }}
        />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div
            style={{
              fontSize: 12,
              fontWeight: 500,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            {project.projectName}
          </div>
          <div
            style={{
              fontSize: 11,
              color: 'var(--color-text-muted)',
              display: 'flex',
              alignItems: 'center',
              gap: 4,
              flexWrap: 'wrap',
            }}
          >
            {metaItems.map((item) => item)}
            <span
              style={{
                padding: '1px 6px',
                borderRadius: 999,
                background: statusMeta.background,
                color: statusMeta.color,
                fontSize: 10,
                fontWeight: 600,
              }}
            >
              {!options.recent && project.hasLocalRecord
                ? t('welcome.status.opened')
                : statusMeta.label}
            </span>
          </div>
        </div>
      </button>
    );
  };

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget && onClose) onClose();
      }}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1000,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'rgba(0, 0, 0, 0.55)',
        backdropFilter: 'blur(4px)',
        padding: 40,
        gap: 40,
        fontFamily: "'Inter', -apple-system, sans-serif",
      }}
    >
      {/* Dialog Wrapper */}
      <div
        style={{
          maxWidth: mode === 'open' ? 800 : mode === 'new' ? 720 : 680,
          minWidth: mode === 'open' ? 680 : 560,
          background: 'var(--color-bg-editor)',
          borderRadius: 12,
          boxShadow: '0 12px 40px rgba(0,0,0,0.5)',
          border: '1px solid var(--color-border-ide)',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          transition: 'max-width 0.25s ease',
        }}
      >
        {/* Dialog Header */}
        <div
          style={{
            padding: '12px 16px',
            display: 'grid',
            gridTemplateColumns: '28px 1fr 28px',
            alignItems: 'center',
            borderBottom: '1px solid var(--color-border-ide)',
            background: 'var(--color-bg-panel)',
          }}
        >
          <div
            style={{
              gridColumn: 2,
              textAlign: 'center',
              fontSize: 13,
              color: 'var(--color-text-secondary)',
              fontWeight: 600,
            }}
          >
            {!allowCreateProject
              ? t('welcome.selectApplication')
              : mode === 'new'
                ? t('welcome.newProject')
                : t('welcome.title')}
          </div>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label={t('welcome.close')}
              title={t('welcome.close')}
              style={{
                gridColumn: 3,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                width: 28,
                height: 28,
                padding: 0,
                border: 'none',
                borderRadius: 4,
                background: 'transparent',
                color: 'var(--color-text-secondary)',
                cursor: 'pointer',
              }}
            >
              <X size={18} />
            </button>
          )}
        </div>

        {/* Dynamic Content */}
        {allowCreateProject && mode === 'new' ? (
          /* =========================================================
             NEW PROJECT WIZARD
             ========================================================= */
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              height: 480,
              background: 'var(--color-bg-editor)',
            }}
          >
            <style>{`
              .category-item:hover {
                background: rgba(75,158,250,0.15) !important;
                color: var(--color-primary) !important;
              }
              .template-card {
                transition: all 0.2s ease, transform 0.2s ease;
              }
              .template-card:hover {
                border-color: var(--color-primary) !important;
                transform: translateY(-2px);
                box-shadow: 0 4px 12px rgba(0,0,0,0.2);
              }
            `}</style>
            {createStep === 'template' ? (
              /* ── Step 1: Template selection ── */
              <div style={{ display: 'flex', flex: 1, minHeight: 0 }}>
                {/* Category sidebar (mockup style) */}
                <div
                  style={{
                    width: 140,
                    borderRight: '1px solid var(--color-border-ide)',
                    padding: '16px 0',
                    flexShrink: 0,
                    background: 'var(--color-bg-panel)',
                  }}
                >
                  {PROJECT_CATEGORIES.map((cat) => {
                    const isActive = cat.id === activeCategoryId;
                    return (
                      <div
                        key={cat.id}
                        className="category-item"
                        onClick={() => {
                          setActiveCategoryId(cat.id);
                          setSelectedTemplateId(null);
                        }}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          padding: '8px 16px',
                          cursor: 'pointer',
                          fontSize: 13,
                          transition: 'background 0.15s, color 0.15s',
                          background: isActive ? 'rgba(75,158,250,0.15)' : 'transparent',
                          color: isActive ? 'var(--color-primary)' : 'var(--color-text-primary)',
                          fontWeight: isActive ? 500 : 400,
                          borderLeft: isActive
                            ? '3px solid var(--color-primary)'
                            : '3px solid transparent',
                        }}
                      >
                        {cat.name}
                      </div>
                    );
                  })}
                </div>
                {/* Template grid (mockup style) */}
                <div
                  style={{
                    flex: 1,
                    padding: '24px 32px',
                    overflowY: 'auto',
                    background: 'var(--color-bg-canvas)',
                  }}
                >
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 16 }}>
                    {activeCategory.templates.map((tpl) => {
                      const isSelected = selectedTemplateId === tpl.id;
                      return (
                        <div
                          key={tpl.id}
                          className="template-card"
                          onClick={() => setSelectedTemplateId(tpl.id)}
                          style={{
                            display: 'flex',
                            flexDirection: 'column',
                            borderRadius: 8,
                            cursor: 'pointer',
                            border: isSelected
                              ? '1px solid var(--color-primary)'
                              : '1px solid var(--color-border-ide)',
                            background: 'var(--color-bg-panel)',
                            overflow: 'hidden',
                            height: 140,
                            boxShadow: isSelected ? '0 0 0 1px var(--color-primary)' : 'none',
                          }}
                        >
                          <div
                            style={{
                              flex: 1,
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              background: 'var(--color-bg-activity-bar)',
                              borderBottom: '1px solid var(--color-border-ide)',
                            }}
                          >
                            {tpl.cover}
                          </div>
                          <div
                            style={{
                              height: 36,
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              fontSize: 13,
                              color: 'var(--color-text-primary)',
                              fontWeight: 400,
                            }}
                          >
                            {tpl.name}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            ) : (
              /* ── Step 2: Name input ── */
              <div style={{ flex: 1, padding: 40, display: 'flex', flexDirection: 'column' }}>
                <div
                  style={{
                    fontSize: 18,
                    fontWeight: 600,
                    color: 'var(--color-text-primary)',
                    marginBottom: 8,
                  }}
                >
                  {t('welcome.create.title')}
                </div>
                <div
                  style={{ fontSize: 13, color: 'var(--color-text-secondary)', marginBottom: 32 }}
                >
                  {t('welcome.create.selectTemplate')}:{' '}
                  <span style={{ fontWeight: 600, color: 'var(--color-primary)' }}>
                    {activeCategory.templates.find((t) => t.id === selectedTemplateId)?.name}
                  </span>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxWidth: 400 }}>
                  <label
                    style={{ fontSize: 13, fontWeight: 500, color: 'var(--color-text-primary)' }}
                  >
                    {t('welcome.create.projectName')}
                  </label>
                  <input
                    autoFocus
                    type="text"
                    placeholder={t('welcome.templates.blank')}
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !creatingProject) handleCreate();
                      if (e.key === 'Escape' && !creatingProject) setCreateStep('template');
                    }}
                    style={{
                      padding: '10px 14px',
                      borderRadius: 6,
                      border: '1px solid var(--color-border-ide)',
                      background: 'var(--color-bg-canvas)',
                      color: 'var(--color-text-primary)',
                      fontSize: 14,
                      outline: 'none',
                    }}
                    onFocus={(e) => {
                      e.target.style.borderColor = 'var(--color-primary)';
                    }}
                    onBlur={(e) => {
                      e.target.style.borderColor = 'var(--color-border-ide)';
                    }}
                  />
                  <div style={{ fontSize: 12, color: 'var(--color-text-muted)' }}>
                    {t('welcome.create.localHint')}
                  </div>
                </div>
              </div>
            )}

            {/* Wizard Footer */}
            <div
              style={{
                display: 'flex',
                justifyContent: 'flex-end',
                gap: 12,
                padding: '16px 24px',
                borderTop: '1px solid var(--color-border-ide)',
                background: 'var(--color-bg-panel)',
              }}
            >
              {createStep === 'template' ? (
                <>
                  <button
                    type="button"
                    onClick={() => (onClose ? onClose() : setMode('idle'))}
                    style={{
                      padding: '6px 20px',
                      borderRadius: 4,
                      border: '1px solid var(--color-border-ide)',
                      background: 'var(--color-bg-activity-bar)',
                      color: 'var(--color-text-primary)',
                      fontSize: 13,
                      cursor: 'pointer',
                    }}
                  >
                    {t('welcome.create.cancel')}
                  </button>
                  <button
                    type="button"
                    disabled={!selectedTemplateId}
                    onClick={() => setCreateStep('name')}
                    style={{
                      padding: '6px 20px',
                      borderRadius: 4,
                      border: 'none',
                      background: 'var(--color-primary)',
                      color: 'var(--color-text-inverse)',
                      fontSize: 13,
                      cursor: selectedTemplateId ? 'pointer' : 'not-allowed',
                      opacity: selectedTemplateId ? 1 : 0.4,
                    }}
                  >
                    {t('welcome.create.next')}
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => setCreateStep('template')}
                    disabled={creatingProject}
                    style={{
                      padding: '8px 20px',
                      borderRadius: 6,
                      border: '1px solid var(--color-border-ide)',
                      background: 'transparent',
                      color: 'var(--color-text-secondary)',
                      fontSize: 13,
                      fontWeight: 500,
                      cursor: 'pointer',
                      opacity: creatingProject ? 0.5 : 1,
                    }}
                  >
                    {t('welcome.create.back')}
                  </button>
                  <button
                    type="button"
                    onClick={handleCreate}
                    disabled={!newName.trim() || creatingProject}
                    style={{
                      padding: '8px 24px',
                      borderRadius: 6,
                      border: 'none',
                      background: 'var(--color-primary)',
                      color: 'var(--color-text-inverse)',
                      fontSize: 13,
                      fontWeight: 600,
                      cursor: newName.trim() && !creatingProject ? 'pointer' : 'not-allowed',
                      opacity: newName.trim() && !creatingProject ? 1 : 0.4,
                    }}
                  >
                    {creatingProject ? t('welcome.create.creating') : t('welcome.create.finish')}
                  </button>
                </>
              )}
            </div>
          </div>
        ) : (
          /* =========================================================
             WELCOME SCREEN IDLE / OPEN
             ========================================================= */
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: mode === 'open' ? 24 : 40,
              width: '100%',
              padding: mode === 'open' ? '34px 40px 40px' : '40px 40px 48px',
              color: 'var(--color-text-primary)',
            }}
          >
            {allowCreateProject && (
              <div style={{ textAlign: 'center' }}>
                <div
                  style={{
                    fontSize: 32,
                    fontWeight: 700,
                    letterSpacing: '-0.5px',
                    marginBottom: 12,
                    color: 'var(--color-text-primary)',
                  }}
                >
                  {t('welcome.title')}
                </div>
                <div
                  style={{
                    fontSize: 15,
                    color: 'var(--color-text-secondary)',
                    lineHeight: 1.6,
                    whiteSpace: 'pre-line',
                  }}
                >
                  {t('welcome.subtitle')}
                </div>
              </div>
            )}

            {/* Local development project actions */}
            {allowCreateProject && (
              <div
                style={{
                  display: 'flex',
                  gap: 24,
                  justifyContent: 'center',
                  width: '100%',
                  marginTop: 8,
                }}
              >
                <ActionCard
                  icon={<FilePlus2 size={28} strokeWidth={1.5} />}
                  title={t('welcome.newProject')}
                  active={false}
                  onClick={() => {
                    setMode('new');
                    setCreateStep('template');
                    setSelectedTemplateId(null);
                  }}
                />
                <ActionCard
                  icon={<FolderOpen size={28} strokeWidth={1.5} />}
                  title={t('welcome.open')}
                  disabled={
                    recentProjects.length === 0 &&
                    tenantApplications.length === 0 &&
                    !tenantApplicationsLoading &&
                    tenantOptions.length === 0
                  }
                  disabledReason={t('welcome.noProjects')}
                  active={mode === 'open'}
                  onClick={() => setMode(mode === 'open' ? 'idle' : 'open')}
                />
              </div>
            )}

            {/* Inline: Open Project List */}
            {mode === 'open' && (
              <div
                style={{
                  width: '100%',
                  maxWidth: 680,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                  marginTop: 8,
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 12,
                  }}
                >
                  <div
                    style={{ fontSize: 13, fontWeight: 500, color: 'var(--color-text-secondary)' }}
                  >
                    {t('welcome.tenantApplications')}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    {canPageTenantApplications ? (
                      <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                        <button
                          type="button"
                          aria-label={t('welcome.previousPage')}
                          disabled={tenantApplicationPageIndex === 0}
                          onClick={() => setTenantApplicationPage((page) => Math.max(0, page - 1))}
                          style={{
                            width: 24,
                            height: 24,
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            borderRadius: 6,
                            border: '1px solid var(--color-border-ide)',
                            background: 'var(--color-bg-panel)',
                            color: 'var(--color-text-secondary)',
                            cursor: tenantApplicationPageIndex === 0 ? 'not-allowed' : 'pointer',
                            opacity: tenantApplicationPageIndex === 0 ? 0.4 : 1,
                          }}
                        >
                          <ArrowLeft size={13} />
                        </button>
                        <button
                          type="button"
                          aria-label={t('welcome.nextPage')}
                          disabled={tenantApplicationPageIndex >= tenantApplicationPageCount - 1}
                          onClick={() =>
                            setTenantApplicationPage((page) =>
                              Math.min(tenantApplicationPageCount - 1, page + 1),
                            )
                          }
                          style={{
                            width: 24,
                            height: 24,
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            borderRadius: 6,
                            border: '1px solid var(--color-border-ide)',
                            background: 'var(--color-bg-panel)',
                            color: 'var(--color-text-secondary)',
                            cursor:
                              tenantApplicationPageIndex >= tenantApplicationPageCount - 1
                                ? 'not-allowed'
                                : 'pointer',
                            opacity:
                              tenantApplicationPageIndex >= tenantApplicationPageCount - 1
                                ? 0.4
                                : 1,
                          }}
                        >
                          <ArrowRight size={13} />
                        </button>
                      </div>
                    ) : null}
                    {tenantOptions.length > 1 && onSelectTenant ? (
                      <select
                        value={selectedTopUnit ?? ''}
                        onChange={(event) => void onSelectTenant(event.target.value)}
                        style={{
                          height: 30,
                          minWidth: 180,
                          borderRadius: 6,
                          border: '1px solid var(--color-border-ide)',
                          background: 'var(--color-bg-panel)',
                          color: 'var(--color-text-primary)',
                          fontSize: 12,
                          outline: 'none',
                        }}
                      >
                        {tenantOptions.map((tenant) => (
                          <option key={tenant.topUnit} value={tenant.topUnit}>
                            {tenant.tenantName ?? tenant.topUnit}
                          </option>
                        ))}
                      </select>
                    ) : null}
                  </div>
                </div>
                {tenantApplicationsLoading ? (
                  <div
                    style={{ padding: '18px 16px', color: 'var(--color-text-muted)', fontSize: 13 }}
                  >
                    {t('welcome.tenantApplicationsLoading')}
                  </div>
                ) : tenantApplications.length > 0 ? (
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                      gap: 8,
                    }}
                  >
                    {visibleTenantApplications.map((p) =>
                      renderOpenProjectTile(p, { recent: false, compact: true }),
                    )}
                  </div>
                ) : (
                  <div
                    style={{ padding: '18px 16px', color: 'var(--color-text-muted)', fontSize: 13 }}
                  >
                    {t('welcome.noTenantApplications')}
                  </div>
                )}

                <div
                  style={{
                    fontSize: 13,
                    fontWeight: 500,
                    color: 'var(--color-text-secondary)',
                    marginTop: 12,
                  }}
                >
                  {t('welcome.recentProjects')}
                </div>
                {recentProjects.length > 0 ? (
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                      gap: 8,
                    }}
                  >
                    {visibleRecentProjects.map((p) =>
                      renderOpenProjectTile(p, { recent: true, compact: true }),
                    )}
                  </div>
                ) : (
                  <div
                    style={{ padding: '18px 16px', color: 'var(--color-text-muted)', fontSize: 13 }}
                  >
                    {t('welcome.noRecentProjects')}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
