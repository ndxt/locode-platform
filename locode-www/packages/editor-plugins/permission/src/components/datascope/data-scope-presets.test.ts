import { describe, expect, it } from 'vitest';
import { DATA_SCOPE_PRESETS, buildPresetFilterCondition } from './data-scope-presets';

describe('buildPresetFilterCondition', () => {
  it('四个预设生成与 08 规范一致的表名.字段表达式', () => {
    expect(buildPresetFilterCondition('dde_orders', 'create_user', 'self')).toBe(
      '[dde_orders.create_user] = {currentUser.userCode}',
    );
    expect(buildPresetFilterCondition('dde_orders', 'unit_code', 'unit')).toBe(
      '[dde_orders.unit_code] in ({userUnits})',
    );
    expect(buildPresetFilterCondition('dde_orders', 'unit_code', 'unitAndSubUnits')).toBe(
      '[dde_orders.unit_code] in ({D(userUnits,userUnits++):myUnits})',
    );
    expect(buildPresetFilterCondition('dde_orders', 'unit_code', 'subUnits')).toBe(
      '[dde_orders.unit_code] in ({userUnits++})',
    );
  });

  it('表名或字段名缺失（含空白）时返回空串', () => {
    expect(buildPresetFilterCondition('', 'unit_code', 'unit')).toBe('');
    expect(buildPresetFilterCondition('dde_orders', ' ', 'unit')).toBe('');
    expect(buildPresetFilterCondition('   ', '\t', 'self')).toBe('');
  });

  it('输入自动去除首尾空白', () => {
    expect(buildPresetFilterCondition(' dde_orders ', ' unit_code ', 'unit')).toBe(
      '[dde_orders.unit_code] in ({userUnits})',
    );
  });

  it('预设清单覆盖四种语义且 id 唯一', () => {
    expect(DATA_SCOPE_PRESETS.map((preset) => preset.id)).toEqual([
      'self',
      'unit',
      'unitAndSubUnits',
      'subUnits',
    ]);
  });
});
