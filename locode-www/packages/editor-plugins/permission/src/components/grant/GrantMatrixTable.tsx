import { permissionText, usePermissionLocale } from '../../i18n';
import { useState } from 'react';
import { Checkbox } from 'antd';
import { ChevronDown, ChevronRight, Folder, Menu, PlugZap } from 'lucide-react';
import type { PermissionRole } from '../../types';
import {
  getGrantCellState,
  toggleResourceRoleGrant,
  type GrantMatrixResourceRow,
  type ResourceRoleGrantMap,
} from './grant-matrix-utils';

interface GrantMatrixTableProps {
  rows: GrantMatrixResourceRow[];
  roles: PermissionRole[];
  grantMap: ResourceRoleGrantMap;
  emptyText: string;
  resourceLabel?: string;
  apiGrantMap?: ResourceRoleGrantMap;
  expandedModuleIds?: Set<string>;
  onToggleModule?: (moduleId: string) => void;
  disabled?: boolean;
  disabledRoleIds?: Set<string>;
  onApiChange?: (grantMap: ResourceRoleGrantMap, roleId: string) => void;
  onChange: (grantMap: ResourceRoleGrantMap, roleId: string) => void;
}

function getResourceIcon(row: GrantMatrixResourceRow) {
  if (row.kind === 'api') {
    return <PlugZap size={14} className="permission-menu-table__item-icon" />;
  }
  if (row.targetIds.length > 1) {
    return <Folder size={14} className="permission-menu-table__folder-icon" />;
  }
  return <Menu size={14} className="permission-menu-table__item-icon" />;
}

export function GrantMatrixTable({
  rows,
  roles,
  grantMap,
  emptyText,
  onChange,
  resourceLabel = permissionText('aPI'),
  apiGrantMap,
  expandedModuleIds,
  onToggleModule,
  disabled = false,
  disabledRoleIds,
  onApiChange,
}: GrantMatrixTableProps) {
  const locale = usePermissionLocale();
  const [collapsedDirectories, setCollapsedDirectories] = useState(() => new Set<string>());
  if (rows.length === 0) {
    return <div className="permission-role-empty">{emptyText}</div>;
  }

  return (
    <div className="permission-grant-matrix">
      <div className="permission-grant-matrix__scroller">
        <div
          className="permission-grant-matrix__grid"
          style={{
            gridTemplateColumns: `minmax(340px, 380px) repeat(${Math.max(
              roles.length,
              1,
            )}, minmax(116px, 120px))`,
          }}
        >
          <div className="permission-grant-matrix__cell permission-grant-matrix__cell--header permission-grant-matrix__resource-header">
            {resourceLabel}
          </div>
          {roles.length === 0 ? (
            <div className="permission-grant-matrix__cell permission-grant-matrix__cell--header permission-grant-matrix__role-header">
              {permissionText('noRoles')}
            </div>
          ) : (
            roles.map((role) => (
              <div
                key={role.id}
                className="permission-grant-matrix__cell permission-grant-matrix__cell--header permission-grant-matrix__role-header"
                title={`${role.name} ${role.code}`}
              >
                <strong>{role.name}</strong>
                <span>{role.code}</span>
              </div>
            ))
          )}

          {rows
            .filter((row) => !row.ancestorIds?.some((id) => collapsedDirectories.has(id)))
            .map((row) => (
              <div key={`${row.kind}:${row.id}`} className="permission-grant-matrix__row-contents">
                <div
                  className={`permission-grant-matrix__cell permission-grant-matrix__resource ${
                    row.kind !== 'api' ? 'permission-grant-matrix__resource--group' : ''
                  }`}
                  style={{ paddingLeft: row.depth * 18 + 12 }}
                  title={row.description}
                >
                  {getResourceIcon(row)}
                  {row.method ? (
                    <span className={`permission-api-method permission-api-method--${row.method}`}>
                      {row.method}
                    </span>
                  ) : null}
                  <span className="permission-grant-matrix__name">
                    {row.label}
                    {row.apiCount ? ` (${row.apiCount})` : ''}
                  </span>
                  {(row.kind === 'menu' && Boolean(row.apiCount)) || row.kind === 'api-group' ? (
                    <button
                      type="button"
                      className="permission-menu-table__expand"
                      aria-label={permissionText('toggleApisForModule', {
                        action:
                          row.kind === 'menu'
                            ? expandedModuleIds?.has(row.id)
                              ? permissionText('collapse')
                              : permissionText('expand')
                            : collapsedDirectories.has(row.id)
                              ? permissionText('expand')
                              : permissionText('collapse'),
                        name: row.label,
                      })}
                      aria-expanded={
                        row.kind === 'menu'
                          ? Boolean(expandedModuleIds?.has(row.id))
                          : !collapsedDirectories.has(row.id)
                      }
                      onClick={() => {
                        if (row.kind === 'menu') onToggleModule?.(row.id);
                        else
                          setCollapsedDirectories((previous) => {
                            const next = new Set(previous);
                            if (next.has(row.id)) next.delete(row.id);
                            else next.add(row.id);
                            return next;
                          });
                      }}
                    >
                      {(
                        row.kind === 'menu'
                          ? expandedModuleIds?.has(row.id)
                          : !collapsedDirectories.has(row.id)
                      ) ? (
                        <ChevronDown size={14} />
                      ) : (
                        <ChevronRight size={14} />
                      )}
                    </button>
                  ) : null}
                  <span className="permission-grant-matrix__desc">{row.description}</span>
                </div>
                {roles.length === 0 ? (
                  <div className="permission-grant-matrix__cell permission-grant-matrix__checkbox permission-grant-matrix__empty-cell">
                    {permissionText('selectARoleFirst')}
                  </div>
                ) : (
                  roles.map((role) => {
                    const rowGrantMap = row.kind === 'api' && apiGrantMap ? apiGrantMap : grantMap;
                    const change = row.kind === 'api' && onApiChange ? onApiChange : onChange;
                    const state = getGrantCellState(rowGrantMap, row.targetIds, role.id);
                    return (
                      <label
                        key={`${row.id}:${role.id}`}
                        className="permission-grant-matrix__cell permission-grant-matrix__checkbox"
                        title={`${row.label} / ${role.name}`}
                      >
                        <Checkbox
                          aria-label={`${row.label} / ${role.name}`}
                          disabled={
                            disabled || row.grantDisabled || Boolean(disabledRoleIds?.has(role.id))
                          }
                          checked={state.checked}
                          indeterminate={state.indeterminate}
                          onChange={() =>
                            change(
                              toggleResourceRoleGrant(rowGrantMap, row.targetIds, role.id),
                              role.id,
                            )
                          }
                        />
                      </label>
                    );
                  })
                )}
              </div>
            ))}
        </div>
      </div>
    </div>
  );
}
