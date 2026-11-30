import { useLayoutEffect, useRef } from 'react';
import { useCurrentLocale } from '@shenbi/i18n';
import { Alert, Avatar, Badge, Button, Empty, Input, Spin, Tooltip } from 'antd';
import { BriefcaseBusiness, Building2, MessageSquareMore, RefreshCw, Search } from 'lucide-react';
import { imText } from '../i18n';
import type { ChatDirectoryProps, ChatWorkspaceProps, DirectoryView } from '../types';
import { Panel } from './Panel';
import './workspace.css';

export function ChatWorkspace({
  view,
  showWorkGroups = false,
  onViewChange,
  directory,
  panelProps,
  panelKey,
  className,
}: ChatWorkspaceProps) {
  useCurrentLocale();
  const tabs = [
    { view: 'messages', label: imText('workspaceMessages'), icon: MessageSquareMore },
    ...(showWorkGroups
      ? [
          {
            view: 'work-groups' as const,
            label: imText('workspaceWorkGroups'),
            icon: BriefcaseBusiness,
          },
        ]
      : []),
    ...(panelProps.topUnit
      ? [
          {
            view: 'organization' as const,
            label: imText('workspaceOrganizations'),
            icon: Building2,
          },
        ]
      : []),
  ] satisfies Array<{ view: DirectoryView; label: string; icon: typeof Building2 }>;

  return (
    <div className={`im-workspace${className ? ` ${className}` : ''}`}>
      <div className="im-workspace__left">
        <nav className="im-workspace__rail" aria-label={imText('workspaceDirectory')}>
          {tabs.map(({ view: nextView, label, icon: Icon }) => (
            <Tooltip key={nextView} title={label} placement="left">
              <Button
                className={`im-workspace__nav${view === nextView ? ' im-workspace__nav--active' : ''}`}
                type="text"
                aria-label={label}
                aria-pressed={view === nextView}
                icon={<Icon size={18} />}
                onClick={() => onViewChange(nextView)}
              />
            </Tooltip>
          ))}
        </nav>
        <div className="im-workspace__directory">{directory}</div>
      </div>
      <section className="im-workspace__right" aria-label={imText('workspaceChatContent')}>
        <Panel key={panelKey} {...panelProps} />
      </section>
    </div>
  );
}

export function ChatDirectory({
  title,
  items,
  loading = false,
  search,
  onSearchChange,
  onRefresh,
  refreshing = false,
  emptyText,
  error,
  activeTarget,
  onSelect,
  actions,
  footer,
}: ChatDirectoryProps) {
  useCurrentLocale();
  const selectedRow = useRef<HTMLButtonElement>(null);
  const activeItem = items.find(
    ({ target }) => target.type === activeTarget?.type && target.id === activeTarget.id,
  );
  const activeKey = activeItem?.key;
  useLayoutEffect(() => {
    selectedRow.current?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }, [activeKey]);

  return (
    <DirectoryLayout
      title={title}
      actions={actions}
      search={search}
      onSearchChange={onSearchChange}
      onRefresh={onRefresh}
      refreshing={refreshing || loading}
      error={error}
    >
      <div className="im-directory__list" aria-busy={loading}>
        {loading && !items.length ? (
          <div className="im-directory__empty">
            <Spin />
          </div>
        ) : !items.length ? (
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            className="im-directory__empty"
            description={emptyText}
          />
        ) : (
          items.map((item) => {
            const active = activeKey === item.key;
            return (
              <div
                key={item.key}
                className={`im-directory__row${active ? ' im-directory__row--active' : ''}`}
              >
                <button
                  type="button"
                  className="im-directory__select"
                  aria-label={imText('workspaceOpenConversation', { value0: item.title })}
                  aria-pressed={active}
                  ref={active ? selectedRow : undefined}
                  onClick={() => onSelect(item.target)}
                >
                  <Badge count={item.unreadCount} overflowCount={99}>
                    {item.avatar ?? (
                      <Avatar size={30}>{item.title.slice(0, 1).toUpperCase()}</Avatar>
                    )}
                  </Badge>
                  <span className="im-directory__info">
                    <strong className="im-directory__name">{item.title}</strong>
                    {item.description ? (
                      <span className="im-directory__description">{item.description}</span>
                    ) : null}
                  </span>
                </button>
              </div>
            );
          })
        )}
        {footer}
      </div>
    </DirectoryLayout>
  );
}

export function DirectoryLayout({
  title,
  actions,
  search,
  onSearchChange,
  onRefresh,
  refreshing,
  error,
  children,
}: Pick<
  ChatDirectoryProps,
  'title' | 'actions' | 'search' | 'onSearchChange' | 'onRefresh' | 'refreshing' | 'error'
> & {
  children: React.ReactNode;
}) {
  const searchLabel = imText('workspaceSearch');
  return (
    <div className="im-directory">
      <div className="im-directory__header">
        <h2 className="im-directory__title">{title}</h2>
        {actions ? <div className="im-directory__actions">{actions}</div> : null}
      </div>
      <div className="im-directory__search">
        <Input
          allowClear
          size="small"
          prefix={<Search size={14} />}
          aria-label={searchLabel}
          placeholder={searchLabel}
          value={search}
          onChange={(event) => onSearchChange(event.target.value)}
        />
        <Tooltip title={imText('workspaceRefresh')}>
          <Button
            type="text"
            size="small"
            icon={<RefreshCw size={14} />}
            aria-label={imText('workspaceRefresh')}
            loading={refreshing ?? false}
            onClick={() => void onRefresh()}
          />
        </Tooltip>
      </div>
      {error ? (
        <Alert className="im-directory__error" type="warning" showIcon title={error} />
      ) : null}
      {children}
    </div>
  );
}
