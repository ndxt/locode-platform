import { Button, Form as AntForm, Input, Select, message } from 'antd';
import { useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { flowEngineApi, flowModuleApi } from '@/api';
import { type FormRef, Form, Modal } from '@/components';
import { developFlowItems } from '../../form_items';
import type {
  AppPageRow,
  FlowInstanceFormData,
  FlowParamListKey,
  FlowParamLists,
  FlowParamSection,
  SetFlowInstanceProps,
} from '../../types';

const EMPTY_LISTS: FlowParamLists = {
  listVariables: [],
  listStages: [],
  listRoles: [],
  listOrganizes: [],
};

const paramApiMap: Record<FlowParamListKey, (params: Record<string, unknown>) => Promise<unknown>> =
  {
    listVariables: flowModuleApi.listVariables,
    listStages: flowModuleApi.listStages,
    listRoles: flowModuleApi.listRoles,
    listOrganizes: flowModuleApi.listOrganizes,
  };

function createFormData(parent: AppPageRow): FlowInstanceFormData {
  return {
    flowCode: parent.flowCode,
    flowName: parent.flowName,
    variables: {},
    stages: {},
    flowRoleUsers: {},
    flowOrganizes: {},
  };
}

function hasRequiredValue(value: unknown): boolean {
  if (Array.isArray(value)) return value.length > 0;
  return value !== undefined && value !== null && String(value).trim() !== '';
}

function readObjList(response: unknown): AppPageRow[] {
  const payload = (response as { data?: { code?: number; data?: { objList?: AppPageRow[] } } })
    ?.data;
  if (payload?.code !== 0) return [];
  return payload.data?.objList ?? [];
}

export default function SetFlowInstance({ parent, userOptions = [], onOk }: SetFlowInstanceProps) {
  const formRef = useRef<FormRef>(null);
  const [searchParams] = useSearchParams();
  const moduleId = searchParams.get('moduleId') || '';
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState<FlowInstanceFormData>(() => createFormData(parent));
  const [listParams, setListParams] = useState<FlowParamLists>(EMPTY_LISTS);
  const [roleErrors, setRoleErrors] = useState<Record<string, string>>({});

  const reloadParams = async (key: FlowParamListKey): Promise<AppPageRow[]> => {
    const response = await paramApiMap[key]({ moduleId, pageSize: -1 });
    return readObjList(response);
  };

  const loadParams = async (): Promise<void> => {
    const [listVariables, listStages, listRoles, listOrganizes] = await Promise.all([
      reloadParams('listVariables'),
      reloadParams('listStages'),
      reloadParams('listRoles'),
      reloadParams('listOrganizes'),
    ]);
    setListParams({ listVariables, listStages, listRoles, listOrganizes });
  };

  const setSectionValue = (section: FlowParamSection, key: unknown, value: unknown): void => {
    const fieldKey = String(key ?? '');
    if (section === 'flowRoleUsers' && hasRequiredValue(value)) {
      setRoleErrors((prev) => {
        if (!prev[fieldKey]) return prev;
        const { [fieldKey]: _removed, ...rest } = prev;
        return rest;
      });
    }
    setFormData((prev) => ({
      ...prev,
      [section]: {
        ...prev[section],
        [fieldKey]: value,
      },
    }));
  };

  const validateRoleUsers = (roleUsers: Record<string, unknown>): boolean => {
    const errors = listParams.listRoles.reduce<Record<string, string>>((nextErrors, row) => {
      const code = String(row.roleCode ?? '');
      if (!code || hasRequiredValue(roleUsers[code])) return nextErrors;
      nextErrors[code] = `${String(row.roleName ?? code)}不能为空`;
      return nextErrors;
    }, {});

    setRoleErrors(errors);
    if (!Object.keys(errors).length) return true;

    message.error('请设置办件角色');
    return false;
  };

  const submit = async (): Promise<boolean> => {
    try {
      setLoading(true);
      const values = (await formRef.current?.validate()) ?? {};
      const nextFormData = { ...formData, ...values };
      if (!validateRoleUsers(nextFormData.flowRoleUsers)) return false;

      const response = await flowEngineApi.createInstance(nextFormData);
      const result = response?.data as { code?: number; message?: string } | undefined;
      if (result?.code === 0) {
        message.success('保存成功');
        onOk();
        return true;
      }
      message.error(result?.message || '保存失败');
      return false;
    } finally {
      setLoading(false);
    }
  };

  const afterOpen = async (read: () => void): Promise<void> => {
    setFormData(createFormData(parent));
    setRoleErrors({});
    await loadParams();
    read();
  };

  const handleClose = (): void => {
    setLoading(false);
    setListParams(EMPTY_LISTS);
    setRoleErrors({});
    formRef.current?.reset();
  };

  return (
    <Modal
      title="创建流程实例"
      width={800}
      after={afterOpen}
      close={handleClose}
      submit={submit}
    >
      <Button key="trigger" className="green">
        新建
      </Button>
      <Form
        ref={formRef}
        className="inline_form"
        items={developFlowItems.setFlowInstanceItems}
        data={formData}
        disabled={loading}
        labelCol={{ span: 6 }}
        onChange={(data) => setFormData((prev) => ({ ...prev, ...data }))}
      />
      <InputSection
        title="设置流程变量"
        rows={listParams.listVariables}
        section="variables"
        codeKey="varName"
        labelKey="varDesc"
        formData={formData}
        disabled={loading}
        onChange={setSectionValue}
      />
      <InputSection
        title="设置流程阶段"
        rows={listParams.listStages}
        section="stages"
        codeKey="stageCode"
        labelKey="stageName"
        formData={formData}
        disabled={loading}
        onChange={setSectionValue}
      />
      <SelectSection
        title="设置办件角色"
        rows={listParams.listRoles}
        section="flowRoleUsers"
        userOptions={userOptions}
        formData={formData}
        disabled={loading}
        required
        errors={roleErrors}
        onChange={setSectionValue}
      />
      <SelectSection
        title="设置组织角色"
        rows={listParams.listOrganizes}
        section="flowOrganizes"
        userOptions={userOptions}
        formData={formData}
        disabled={loading}
        onChange={setSectionValue}
      />
    </Modal>
  );
}

function InputSection({
  title,
  rows,
  section,
  codeKey,
  labelKey,
  formData,
  disabled = false,
  onChange,
}: {
  title: string;
  rows: AppPageRow[];
  section: 'variables' | 'stages';
  codeKey: string;
  labelKey: string;
  formData: FlowInstanceFormData;
  disabled?: boolean;
  onChange: (section: FlowParamSection, key: unknown, value: unknown) => void;
}) {
  if (!rows.length) return null;

  return (
    <>
      <div className="flow_instance_title">{title}</div>
      <AntForm className="flow_instance_params">
        {rows.map((row, index) => {
          const code = row[codeKey];
          return (
            <AntForm.Item
              key={`${String(code ?? '')}-${index}`}
              label={String(row[labelKey] ?? '')}
              labelCol={{ span: 8 }}
            >
              <Input
                size="small"
                placeholder={String(code ?? '')}
                disabled={disabled}
                value={String(formData[section][String(code ?? '')] ?? '')}
                onChange={(event) => onChange(section, code, event.target.value)}
              />
            </AntForm.Item>
          );
        })}
      </AntForm>
    </>
  );
}

function SelectSection({
  title,
  rows,
  section,
  userOptions,
  formData,
  disabled = false,
  required = false,
  errors = {},
  onChange,
}: {
  title: string;
  rows: AppPageRow[];
  section: 'flowRoleUsers' | 'flowOrganizes';
  userOptions: AppPageRow[];
  formData: FlowInstanceFormData;
  disabled?: boolean;
  required?: boolean;
  errors?: Record<string, string>;
  onChange: (section: FlowParamSection, key: unknown, value: unknown) => void;
}) {
  if (!rows.length) return null;

  return (
    <>
      <div className="flow_instance_title">{title}</div>
      <AntForm className="flow_instance_params">
        {rows.map((row, index) => {
          const code = row.roleCode;
          const codeKey = String(code ?? '');
          const error = errors[codeKey];
          return (
            <AntForm.Item
              key={`${codeKey}-${index}`}
              label={String(row.roleName ?? '')}
              labelCol={{ span: 8 }}
              required={required && Boolean(codeKey)}
              validateStatus={error ? 'error' : ''}
              help={error || null}
            >
              <Select
                allowClear
                showSearch
                size="small"
                disabled={disabled}
                options={userOptions}
                optionFilterProp="label"
                popupMatchSelectWidth={false}
                fieldNames={{ value: 'userCode', label: 'label' }}
                value={formData[section][codeKey]}
                onChange={(value) => onChange(section, code, value)}
              />
            </AntForm.Item>
          );
        })}
      </AntForm>
    </>
  );
}
