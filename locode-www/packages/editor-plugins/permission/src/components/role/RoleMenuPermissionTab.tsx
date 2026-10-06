import { permissionText, usePermissionLocale } from '../../i18n';
import { Button, Checkbox, Input } from 'antd';
import { ChevronDown, ChevronRight, Folder, Menu, Search } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { findPermissionMenu } from '../permission-menu-tree-utils';
import type { PermissionMenuItem, PermissionMenuRoleGrant, PermissionRole } from '../../types';
import { collectMenuIds, getMenuChildrenIds } from './role-utils';

interface RoleMenuPermissionTabProps {
  role: PermissionRole;
  menus: PermissionMenuItem[];
  grants: PermissionMenuRoleGrant[];
  onSave: (menuIds: string[]) => void | Promise<void>;
}

function filterMenuTree(items: PermissionMenuItem[], keyword: string): PermissionMenuItem[] {
  const normalizedKeyword = keyword.trim().toLowerCase();
  return items.flatMap((item) => {
    const children = item.children ? filterMenuTree(item.children, keyword) : [];
    const matched =
      !normalizedKeyword ||
      item.name.toLowerCase().includes(normalizedKeyword) ||
      item.route.toLowerCase().includes(normalizedKeyword) ||
      item.component.toLowerCase().includes(normalizedKeyword) ||
      item.permission.toLowerCase().includes(normalizedKeyword);
    if (!matched && children.length === 0) {
      return [];
    }
    return [{ ...item, ...(children.length > 0 ? { children } : {}) }];
  });
}

function getRoleMenuIds(
  grants: PermissionMenuRoleGrant[],
  roleId: string,
  validMenuIds: Set<string>,
): string[] {
  return grants
    .filter((grant) => validMenuIds.has(grant.menuId) && grant.roleIds.includes(roleId))
    .map((grant) => grant.menuId);
}

function getMenuFileName(component: string): string {
  const normalizedComponent = component.trim();
  if (!normalizedComponent) {
    return '-';
  }
  const segments = normalizedComponent.split(/[\\/]/).filter(Boolean);
  return segments.at(-1) ?? normalizedComponent;
}

function collectExpandableMenuIds(items: PermissionMenuItem[]): string[] {
  return items.flatMap((item) => [
    ...(item.children?.length ? [item.id] : []),
    ...(item.children ? collectExpandableMenuIds(item.children) : []),
  ]);
}

export function RoleMenuPermissionTab({ role, menus, grants, onSave }: RoleMenuPermissionTabProps) {
  const locale = usePermissionLocale();
  const [keyword, setKeyword] = useState('');
  const validMenuIds = useMemo(() => new Set(collectMenuIds(menus)), [menus]);
  const [expandedIds, setExpandedIds] = useState(() => new Set(collectExpandableMenuIds(menus)));
  const [checkedIds, setCheckedIds] = useState<Set<string>>(
    () => new Set(getRoleMenuIds(grants, role.id, validMenuIds)),
  );
  const filteredMenus = useMemo(() => filterMenuTree(menus, keyword), [keyword, menus]);

  useEffect(() => {
    setCheckedIds(new Set(getRoleMenuIds(grants, role.id, validMenuIds)));
  }, [grants, role.id, validMenuIds]);

  useEffect(() => {
    setExpandedIds(new Set(collectExpandableMenuIds(menus)));
  }, [menus]);

  const toggleExpanded = (menuId: string) => {
    setExpandedIds((previous) => {
      const next = new Set(previous);
      if (next.has(menuId)) {
        next.delete(menuId);
      } else {
        next.add(menuId);
      }
      return next;
    });
  };

  const toggleMenu = (item: PermissionMenuItem, checked: boolean) => {
    const sourceItem = findPermissionMenu(menus, item.id) ?? item;
    const affectedIds = [sourceItem.id, ...getMenuChildrenIds(sourceItem)];
    setCheckedIds((previous) => {
      const next = new Set(previous);
      for (const id of affectedIds) {
        if (checked) {
          next.add(id);
        } else {
          next.delete(id);
        }
      }
      return next;
    });
  };

  const renderMenuNode = (item: PermissionMenuItem, depth = 0) => {
    const sourceItem = findPermissionMenu(menus, item.id) ?? item;
    const descendantIds = getMenuChildrenIds(sourceItem);
    const scopedIds = [item.id, ...descendantIds];
    const checkedCount = scopedIds.filter((id) => checkedIds.has(id)).length;
    const checked = checkedCount === scopedIds.length;
    const indeterminate = checkedCount > 0 && !checked;
    const hasChildren = Boolean(item.children?.length);
    const expanded = expandedIds.has(item.id);

    return (
      <div key={item.id}>
        <div className="permission-role-menu-tree__row">
          <span
            className="permission-role-menu-tree__name"
            style={{ paddingLeft: depth * 18 + 10 }}
          >
            <button
              type="button"
              className="permission-menu-table__expand"
              disabled={!hasChildren}
              onClick={() => toggleExpanded(item.id)}
            >
              {hasChildren ? (
                expanded ? (
                  <ChevronDown size={13} />
                ) : (
                  <ChevronRight size={13} />
                )
              ) : null}
            </button>
            {hasChildren ? (
              <Folder size={15} className="permission-menu-table__folder-icon" />
            ) : (
              <Menu size={15} className="permission-menu-table__item-icon" />
            )}
            <Checkbox
              checked={checked}
              indeterminate={indeterminate}
              onChange={(event) => toggleMenu(item, event.target.checked)}
            />
            <span>{item.name}</span>
          </span>
          <span className="permission-role-menu-tree__route">{item.route || '-'}</span>
          <span className="permission-role-menu-tree__permission">{item.permission || '-'}</span>
          <span className="permission-role-menu-tree__file" title={item.component || '-'}>
            {getMenuFileName(item.component)}
          </span>
        </div>
        {hasChildren && expanded
          ? item.children?.map((child) => renderMenuNode(child, depth + 1))
          : null}
      </div>
    );
  };

  return (
    <div className="permission-role-menu-permission">
      <div className="permission-role-tab-toolbar">
        <Input
          allowClear
          prefix={<Search size={14} />}
          placeholder={permissionText('searchMenusRoutesFilesOrPermissionIdentifiers')}
          value={keyword}
          onChange={(event) => setKeyword(event.target.value)}
        />
        <span>{permissionText('selectedMenus', { count: checkedIds.size })}</span>
        <Button type="primary" onClick={() => onSave([...checkedIds])}>
          {permissionText('saveMenuPermissions')}
        </Button>
      </div>
      <div className="permission-role-menu-tree">
        <div className="permission-role-menu-tree__head">
          <span>{permissionText('menuName')}</span>
          <span>{permissionText('route')}</span>
          <span>{permissionText('permissionIdentifier')}</span>
          <span>{permissionText('fileName')}</span>
        </div>
        <div className="permission-role-menu-tree__body">
          {filteredMenus.length > 0 ? (
            filteredMenus.map((item) => renderMenuNode(item))
          ) : (
            <div className="permission-role-empty">{permissionText('noMatchingMenus')}</div>
          )}
        </div>
      </div>
    </div>
  );
}
