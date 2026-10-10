import { permissionText, usePermissionLocale } from '../../i18n';
import { Checkbox, Input } from 'antd';
import { Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { PermissionRole } from '../../types';

interface GrantRoleFilterProps {
  roles: PermissionRole[];
  selectedRoleIds: string[];
  onChange: (roleIds: string[]) => void;
}

export function GrantRoleFilter({ roles, selectedRoleIds, onChange }: GrantRoleFilterProps) {
  const locale = usePermissionLocale();
  const [keyword, setKeyword] = useState('');
  const selectedRoleIdSet = useMemo(() => new Set(selectedRoleIds), [selectedRoleIds]);
  const normalizedKeyword = keyword.trim().toLowerCase();
  const filteredRoles = useMemo(
    () =>
      roles.filter((role) => {
        if (!normalizedKeyword) {
          return true;
        }
        return [role.name, role.code, role.description]
          .join(' ')
          .toLowerCase()
          .includes(normalizedKeyword);
      }),
    [normalizedKeyword, roles],
  );
  const allChecked = roles.length > 0 && selectedRoleIds.length === roles.length;
  const indeterminate = selectedRoleIds.length > 0 && !allChecked;

  const toggleRole = (roleId: string) => {
    const nextRoleIds = selectedRoleIdSet.has(roleId)
      ? selectedRoleIds.filter((id) => id !== roleId)
      : [...selectedRoleIds, roleId];
    onChange(nextRoleIds);
  };

  return (
    <div className="permission-grant-role-filter">
      <div className="permission-grant-role-filter__toolbar">
        <Input
          allowClear
          prefix={<Search size={14} />}
          placeholder={permissionText('searchRoleNameOrCode')}
          value={keyword}
          onChange={(event) => setKeyword(event.target.value)}
        />
        <Checkbox
          checked={allChecked}
          indeterminate={indeterminate}
          onChange={(event) => onChange(event.target.checked ? roles.map((role) => role.id) : [])}
        >
          {permissionText('allRoles')}
        </Checkbox>
        <span>
          {permissionText('rolesShown', { selected: selectedRoleIds.length, total: roles.length })}
        </span>
      </div>
      <div className="permission-grant-role-filter__list">
        {filteredRoles.length === 0 ? (
          <span className="permission-grant-role-filter__empty">
            {permissionText('noMatchingRoles')}
          </span>
        ) : null}
        {filteredRoles.map((role) => (
          <label key={role.id} className="permission-grant-role-filter__item">
            <Checkbox
              checked={selectedRoleIdSet.has(role.id)}
              onChange={() => toggleRole(role.id)}
            />
            {role.code === 'public' || role.code === 'anonymous' ? (
              <strong>{role.name}</strong>
            ) : (
              <span>{role.name}</span>
            )}
            <em>{role.code}</em>
          </label>
        ))}
      </div>
    </div>
  );
}
