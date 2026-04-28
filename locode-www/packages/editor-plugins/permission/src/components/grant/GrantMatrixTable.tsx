import { Checkbox } from 'antd';
import { Folder, Menu, PlugZap } from 'lucide-react';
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
  onChange: (grantMap: ResourceRoleGrantMap) => void;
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
}: GrantMatrixTableProps) {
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
            )}, minmax(116px, 140px))`,
          }}
        >
          <div className="permission-grant-matrix__cell permission-grant-matrix__cell--header permission-grant-matrix__resource-header">
            资源
          </div>
          {roles.length === 0 ? (
            <div className="permission-grant-matrix__cell permission-grant-matrix__cell--header permission-grant-matrix__role-header">
              暂无角色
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

          {rows.map((row) => (
            <div key={row.id} className="permission-grant-matrix__row-contents">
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
                <span className="permission-grant-matrix__name">{row.label}</span>
                <span className="permission-grant-matrix__desc">{row.description}</span>
              </div>
              {roles.length === 0 ? (
                <div className="permission-grant-matrix__cell permission-grant-matrix__checkbox permission-grant-matrix__empty-cell">
                  请先选择角色
                </div>
              ) : (
                roles.map((role) => {
                  const state = getGrantCellState(grantMap, row.targetIds, role.id);
                  return (
                    <label
                      key={`${row.id}:${role.id}`}
                      className="permission-grant-matrix__cell permission-grant-matrix__checkbox"
                      title={`${row.label} / ${role.name}`}
                    >
                      <Checkbox
                        checked={state.checked}
                        indeterminate={state.indeterminate}
                        onChange={() =>
                          onChange(toggleResourceRoleGrant(grantMap, row.targetIds, role.id))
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
