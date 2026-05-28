import '@shenbi/formula-dialog';
import { FormulaDialog } from '@shenbi/formula-dialog';
import type { FormulaExpressionValue } from '@shenbi/formula-dialog';
import { EditOutlined } from '@ant-design/icons';
import { Button } from 'antd';
import { useMemo, useState } from 'react';
import { formulaApi } from '@/api';
import { resolveUserInfo, useStore } from '@/store';
import type { SetFormulaProps } from '../types';

function toBackendRow(value: FormulaExpressionValue, topUnit: string): Record<string, unknown> {
  return {
    formulaCode: value.id,
    formulaName: value.name,
    roleFormula: value.expression,
    formulaDesc: value.description,
    topUnit,
  };
}

export default function SetFormula({ row, onOk }: SetFormulaProps) {
  const userInfo = useStore((state) => state.userInfo);
  const topUnit = String(resolveUserInfo(userInfo).topUnit ?? '');
  const isEdit = Boolean(row?.formulaCode);
  const [open, setOpen] = useState(false);

  const formulaValue = useMemo((): FormulaExpressionValue | null => {
    if (!row?.formulaCode) return { id: '', name: '', expression: '', description: '', topUnit };
    return {
      id: String(row.formulaCode),
      name: String(row.formulaName ?? ''),
      expression: String(row.roleFormula ?? ''),
      description: String(row.formulaDesc ?? ''),
      topUnit,
    };
  }, [row, topUnit]);

  const handleConfirm = async (value: FormulaExpressionValue) => {
    try {
      if (isEdit) {
        await formulaApi.set(toBackendRow(value, topUnit));
      } else {
        await formulaApi.add(toBackendRow(value, topUnit));
      }
      onOk?.();
      setOpen(false);
    } catch {
      // errors are already handled by http interceptors
    }
  };

  const trigger = isEdit ? (
    <span>
      <EditOutlined className="blue" />
    </span>
  ) : (
    <Button className="green">新建</Button>
  );

  return (
    <>
      <span key="trigger" onClick={() => setOpen(true)}>
        {trigger}
      </span>
      <FormulaDialog
        open={open}
        value={formulaValue}
        topUnit={topUnit}
        onCancel={() => setOpen(false)}
        onConfirm={handleConfirm}
      />
    </>
  );
}
