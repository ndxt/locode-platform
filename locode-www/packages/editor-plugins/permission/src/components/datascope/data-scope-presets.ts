import { permissionText } from '../../i18n';
/**
 * 数据范围快捷预设模板：按"表名 + 字段名"生成 FILTER_CONDITION 草稿，填入表单后仍可手工编辑。
 * 生成的表达式必须与后端 08 规范（data-scope-power/08-data-scope-config-spec.md）3.2/3.3 节语法一致，
 * 且能通过保存时编译校验（DataScopeExpressionValidator）。
 */

export type DataScopePresetId = 'self' | 'unit' | 'unitAndSubUnits' | 'subUnits';

export interface DataScopePreset {
  id: DataScopePresetId;
  label: string;
  description: string;
}

export const DATA_SCOPE_PRESETS: DataScopePreset[] = [
  {
    id: 'self',
    get label() {
      return permissionText('currentUser');
    },
    get description() {
      return permissionText('fieldEqualsTheCurrentUserCode');
    },
  },
  {
    id: 'unit',
    get label() {
      return permissionText('currentOrganizations');
    },
    get description() {
      return permissionText('fieldBelongsToTheUserSAssignedOrganizations');
    },
  },
  {
    id: 'unitAndSubUnits',
    get label() {
      return permissionText('currentOrganizationsAndDescendants');
    },
    get description() {
      return permissionText('currentOrganizationsAndAllTheirDescendants');
    },
  },
  {
    id: 'subUnits',
    get label() {
      return permissionText('descendantsOnly');
    },
    get description() {
      return permissionText('allDescendantOrganizationsExcludingCurrentOrganizations');
    },
  },
];

/**
 * 生成预设表达式草稿；表名或字段名为空时返回空串（调用方提示补全输入）。
 */
export function buildPresetFilterCondition(
  tableName: string,
  fieldName: string,
  presetId: DataScopePresetId,
): string {
  const table = tableName.trim();
  const field = fieldName.trim();
  if (!table || !field) {
    return '';
  }
  switch (presetId) {
    case 'self':
      return `[${table}.${field}] = {currentUser.userCode}`;
    case 'unit':
      return `[${table}.${field}] in ({userUnits})`;
    case 'unitAndSubUnits':
      return `[${table}.${field}] in ({D(userUnits,userUnits++):myUnits})`;
    case 'subUnits':
      return `[${table}.${field}] in ({userUnits++})`;
    default:
      return '';
  }
}
