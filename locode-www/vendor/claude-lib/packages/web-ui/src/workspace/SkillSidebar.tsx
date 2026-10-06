import { useCurrentLocale } from '@shenbi/i18n';
import { i18n } from '@shenbi/i18n/core';
import { type ReactNode, useMemo } from 'react';
import {
  VscCloudUpload,
  VscError,
  VscEyeClosed,
  VscFileCode,
  VscRefresh,
  VscSearch,
  VscSymbolMethod,
  VscTrash,
} from 'react-icons/vsc';
import type { WebUiEventBus } from '../protocol.js';

export interface SkillSidebarItem {
  name: string;
  description: string;
  whenToUse?: string;
  relativePath: string;
  skillFilePath: string;
  deletePath: string;
  deleteIsDirectory: boolean;
  hidden?: boolean;
  userInvocable?: boolean;
  disableModelInvocation?: boolean;
  paths?: string[];
  frontmatterErrors?: string[];
  skillToolErrors?: string[];
}

export interface SkillSidebarSnapshot {
  skills: SkillSidebarItem[];
  filter: string;
  loading: boolean;
  importing: boolean;
  error?: string;
  selectedPath?: string;
}

export function SkillSidebar({
  snapshot,
  bus,
}: {
  snapshot: SkillSidebarSnapshot;
  bus: WebUiEventBus;
}) {
  useCurrentLocale();
  return (
    <SkillSidebarView
      {...snapshot}
      onFilterChange={(value) => bus.publish({ type: 'skills.filter.change', value })}
      onRefresh={() => bus.publish({ type: 'skills.refresh' })}
      onImportZip={() => bus.publish({ type: 'skills.importZip' })}
      onOpenSkill={(path) => bus.publish({ type: 'skills.open', path })}
      onDeleteSkill={(path, isDirectory, name) =>
        bus.publish({
          type: 'skills.delete',
          path,
          isDirectory,
          name,
        })
      }
    />
  );
}

export function SkillSidebarView({
  skills,
  filter,
  loading,
  importing,
  error,
  selectedPath,
  onFilterChange,
  onRefresh,
  onImportZip,
  onOpenSkill,
  onDeleteSkill,
}: SkillSidebarSnapshot & {
  onFilterChange(value: string): void;
  onRefresh(): void;
  onImportZip(): void;
  onOpenSkill(path: string): void;
  onDeleteSkill(path: string, isDirectory: boolean, name: string): void;
}) {
  useCurrentLocale();
  const visibleSkills = useMemo(() => {
    const needle = filter.trim().toLowerCase();
    if (!needle) return skills;
    return skills.filter((skill) =>
      [skill.name, skill.description, skill.whenToUse, skill.relativePath].some((value) =>
        value?.toLowerCase().includes(needle),
      ),
    );
  }, [filter, skills]);

  return (
    <aside className="sidebar skill-sidebar">
      <div className="file-sidebar-header">
        <strong>{i18n.t('workspace.skills', { ns: 'agentChat' })}</strong>
        <div className="header-actions compact-actions">
          <button
            className="icon-button"
            disabled={loading}
            onClick={onRefresh}
            title={i18n.t('workspace.refreshSkills', { ns: 'agentChat' })}
            type="button"
          >
            <VscRefresh />
          </button>
          <button
            className="icon-button"
            disabled={importing}
            onClick={onImportZip}
            title={i18n.t('workspace.importSkill', { ns: 'agentChat' })}
            type="button"
          >
            <VscCloudUpload />
          </button>
        </div>
      </div>
      <label className="search-box file-search">
        <VscSearch className="search-icon" />
        <input
          value={filter}
          onChange={(event) => onFilterChange(event.target.value)}
          placeholder={i18n.t('workspace.filterSkills', { ns: 'agentChat' })}
        />
      </label>
      {error ? <div className="skill-sidebar-error">{error}</div> : null}
      <div className="skill-list">
        {loading ? (
          <div className="muted">{i18n.t('workspace.loading', { ns: 'agentChat' })}</div>
        ) : null}
        {!loading && visibleSkills.length === 0 ? (
          <div className="skill-empty">
            {skills.length === 0
              ? i18n.t('workspace.noSkills', { ns: 'agentChat' })
              : i18n.t('workspace.noMatchingSkills', { ns: 'agentChat' })}
          </div>
        ) : null}
        {!loading &&
          visibleSkills.map((skill) => (
            <SkillRow
              key={skill.skillFilePath}
              selected={selectedPath === skill.skillFilePath}
              skill={skill}
              onOpen={onOpenSkill}
              onDelete={onDeleteSkill}
            />
          ))}
      </div>
    </aside>
  );
}

function SkillRow({
  skill,
  selected,
  onOpen,
  onDelete,
}: {
  skill: SkillSidebarItem;
  selected: boolean;
  onOpen(path: string): void;
  onDelete(path: string, isDirectory: boolean, name: string): void;
}) {
  useCurrentLocale();
  const badges = skillBadges(skill);
  return (
    <div className={selected ? 'skill-row selected' : 'skill-row'}>
      <button className="skill-row-main" onClick={() => onOpen(skill.skillFilePath)} type="button">
        <VscFileCode className="skill-row-icon" aria-hidden="true" />
        <span className="skill-row-content">
          <span className="skill-row-title">
            <span className="skill-name">{skill.name}</span>
            {badges.length > 0 ? (
              <span className="skill-badges">
                {badges.map((badge) => (
                  <span
                    className={`skill-badge ${badge.className}`}
                    key={badge.label}
                    title={badge.title}
                  >
                    {badge.icon}
                    {badge.label}
                  </span>
                ))}
              </span>
            ) : null}
          </span>
          <span className="skill-description">{skill.description}</span>
          <span className="skill-path">{skill.relativePath}</span>
        </span>
      </button>
      <button
        className="tree-row-action"
        onClick={(event) => {
          event.stopPropagation();
          onDelete(skill.deletePath, skill.deleteIsDirectory, skill.name);
        }}
        title={i18n.t('workspace.deleteSkill', { ns: 'agentChat', name: skill.name })}
        type="button"
      >
        <VscTrash />
      </button>
    </div>
  );
}

function skillBadges(skill: SkillSidebarItem): Array<{
  label: string;
  title: string;
  className: string;
  icon: ReactNode;
}> {
  const badges: Array<{ label: string; title: string; className: string; icon: ReactNode }> = [];
  if (skill.hidden) {
    badges.push({
      get label() {
        return i18n.t('workspace.skillBadges.hidden', { ns: 'agentChat' });
      },
      get title() {
        return i18n.t('workspace.skillBadges.hiddenHint', { ns: 'agentChat' });
      },
      className: 'skill-badge-muted',
      icon: <VscEyeClosed aria-hidden="true" />,
    });
  }
  if (skill.userInvocable === false) {
    badges.push({
      get label() {
        return i18n.t('workspace.skillBadges.modelOnly', { ns: 'agentChat' });
      },
      get title() {
        return i18n.t('workspace.skillBadges.modelOnlyHint', { ns: 'agentChat' });
      },
      className: 'skill-badge-info',
      icon: <VscSymbolMethod aria-hidden="true" />,
    });
  }
  if (skill.paths?.length) {
    badges.push({
      get label() {
        return i18n.t('workspace.skillBadges.pathTriggered', { ns: 'agentChat' });
      },
      title: skill.paths.join(', '),
      className: 'skill-badge-info',
      icon: <VscSymbolMethod aria-hidden="true" />,
    });
  }
  if (skill.frontmatterErrors?.length) {
    badges.push({
      get label() {
        return i18n.t('workspace.skillBadges.frontmatterError', { ns: 'agentChat' });
      },
      title: skill.frontmatterErrors.join('\n'),
      className: 'skill-badge-error',
      icon: <VscError aria-hidden="true" />,
    });
  }
  if (skill.skillToolErrors?.length) {
    badges.push({
      get label() {
        return i18n.t('workspace.skillBadges.toolError', { ns: 'agentChat' });
      },
      title: skill.skillToolErrors.join('\n'),
      className: 'skill-badge-error',
      icon: <VscError aria-hidden="true" />,
    });
  }
  return badges;
}
