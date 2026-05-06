import { EditOutlined } from '@ant-design/icons';
import { Button, message } from 'antd';
import { useRef, useState } from 'react';
import { formulaApi } from '@/api';
import { type FormRef, type TableRef, Form, Modal, Table } from '@/components';
import { resolveUserInfo, useStore } from '@/store';
import { formulaUserColumns } from '../columns';
import { setFormulaItems } from '../form_items';
import type {
  FormulaAppointMap,
  FormulaAppointPayload,
  FormulaAppointType,
  FormulaRow,
  SetFormulaProps,
} from '../types';
import SetAppoint from './SetAppoint';

const defaultAppoint: FormulaAppointMap = {
  U: [],
  D: [],
  RO: [],
  XZ: [],
};

export default function SetFormula({ row, onOk }: SetFormulaProps) {
  const formRef = useRef<FormRef>(null);
  const tableRef = useRef<TableRef>(null);
  const userInfo = useStore((state) => state.userInfo);
  const topUnit = String(resolveUserInfo(userInfo).topUnit ?? '');
  const [loading, setLoading] = useState(false);
  const [loadingView, setLoadingView] = useState(false);
  const [appointMap, setAppointMap] = useState<FormulaAppointMap>(defaultAppoint);
  const [formData, setFormData] = useState<FormulaRow>({ topUnit });

  const afterOpen = async (read: () => void): Promise<void> => {
    setAppointMap(defaultAppoint);
    if (!row?.formulaCode) {
      setFormData({ topUnit });
      read();
      return;
    }

    const response = await formulaApi.get(row.formulaCode);
    const payload = response?.data as { code?: number; data?: FormulaRow } | undefined;
    setFormData(
      payload?.code === 0 && payload.data ? { ...payload.data, topUnit } : { ...row, topUnit },
    );
    read();
  };

  const viewExpress = async (formula = String(formData.roleFormula ?? '')): Promise<void> => {
    if (!formula) return;
    setLoadingView(true);
    await tableRef.current?.reload({ topUnit, formula });
    setLoadingView(false);
  };

  const appoint = async ({ type, value }: FormulaAppointPayload): Promise<void> => {
    const nextAppointMap = { ...appointMap, [type]: value };
    const roleFormula = (Object.keys(nextAppointMap) as FormulaAppointType[])
      .filter((key) => nextAppointMap[key].length)
      .map((key) => `${key}(${nextAppointMap[key].join(',')})`)
      .join('');

    setAppointMap(nextAppointMap);
    setFormData((prev) => ({ ...prev, roleFormula }));
    formRef.current?.form.setFieldsValue({ roleFormula });
    await formRef.current?.form.validateFields(['roleFormula']);
    await viewExpress(roleFormula);
  };

  const submit = async (): Promise<boolean> => {
    try {
      setLoading(true);
      const values = (await formRef.current?.validate()) ?? {};
      const payload = { ...formData, ...values, topUnit };
      const response = row ? await formulaApi.set(payload) : await formulaApi.add(payload);
      const result = response?.data as { code?: number; message?: string } | undefined;
      if (result?.code === 0) {
        message.success('保存成功');
        onOk?.();
        return true;
      }
      message.error(result?.message || '保存失败');
      return false;
    } finally {
      setLoading(false);
    }
  };

  const handleClose = (): void => {
  formRef.current?.reset();
  setFormData({ topUnit });
  setAppointMap(defaultAppoint);
  setLoading(false);
  };

  return (
    <Modal
      title={`${row ? '修改' : '新建'}权限表达式`}
      width={1000}
      after={afterOpen}
      submit={submit}
      close={handleClose}
    >
      {row ? (
        <span key="trigger">
          <EditOutlined className="blue" />
        </span>
      ) : (
        <Button key="trigger" className="green">
          新建
        </Button>
      )}
      <div className="formula_modal">
        <div className="panel_div">
          <div className="left">
            <Form
              ref={formRef}
              items={setFormulaItems}
              data={formData}
              disabled={loading}
              labelCol={{ span: 4 }}
              onChange={setFormData}
            />
            <div className="explain">
              <div className="text">
                <b>系统内置的用户和机构变量</b>
                <br />
                L：表示上一次运行到本节点的用户或者机构
                <br />
                P：表示前面一个节点的用户或者机构
                <br />
                C：表示参数指定的（提交的）人或者机构
                <br />
                F：表示流程的户和机构
                <br />
                N：表示节点机构表达式计算的结果
              </div>
              <div className="appoint">
                {(Object.keys(appointMap) as FormulaAppointType[]).map((type) => (
                  <SetAppoint
                    key={type}
                    type={type}
                    value={appointMap[type]}
                    onOk={(payload) => void appoint(payload)}
                  />
                ))}
              </div>
            </div>
          </div>
          <div className="right">
            <b>
              表达式为 itemExp ([或| itemExp][与& itemExp][非! itemExp]) 的形式，itemExp
              为下列形式：D() P() DT() DL() GW() XZ() R() UT() UL() U() RO()
            </b>
            <span>D 根据机构代码过滤 D(机构表达式)</span>
            <span>DT 根据机构类型过滤 DT("角色代码常量" [,"角色代码常量"])</span>
            <span>DL 根据机构标签过滤 DL("角色代码常量" [,"角色代码常量"])</span>
            <span>GW 根据岗位过滤 GW("角色代码常量" [,"角色代码常量"])</span>
            <span>XZ 根据行政职务过滤 XZ("角色代码常量" [,"角色代码常量"])</span>
            <span>R 根据行政职务等级过滤 R(U) / R(U-) / R(U-1) / R(U--) / R(U-1--)</span>
            <span>U 根据用户代码过滤 U(用户变量|"用户代码常量" [,用户变量|"用户代码常量])</span>
            <span>UT 根据用户类型过滤 UT("用户类型常量" [,"用户类型常量"])</span>
            <span>UL 根据用户标签过滤 UL("用户标记常量" [,"用户标记常量"])</span>
            <span>RO 根据用户角色过滤 RO("系统角色代码常量" [,"系统角色代码常量"])</span>
          </div>
        </div>
        <div className="title">
          <Button
            ghost
            type="primary"
            loading={loadingView}
            disabled={!formData.roleFormula}
            onClick={() => void viewExpress()}
          >
            {loadingView ? '加载中...' : '预览'}
          </Button>
        </div>
        <Table ref={tableRef} query={formulaApi.listUser} columns={formulaUserColumns} />
      </div>
    </Modal>
  );
}
