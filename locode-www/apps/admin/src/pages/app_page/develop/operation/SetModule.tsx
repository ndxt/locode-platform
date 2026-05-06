import { EditOutlined, PlusOutlined } from '@ant-design/icons';
import { Tooltip, message } from 'antd';
import { useRef, useState } from 'react';
import { moduleApi } from '@/api';
import { type FormRef, Form, Modal } from '@/components';
import { useStore } from '@/store';
import { developItems } from '../../form_items';
import type { SetModuleProps } from '../../types';

function buildModuleFormData(
  row: Record<string, unknown>,
  applicationId: unknown,
): Record<string, unknown> {
  return {
    applicationId,
    moduleId: row.moduleId,
    preModuleId: row.preModuleId || row.moduleId || applicationId,
    moduleName: row.moduleName,
    orderInd: row.orderInd,
    iconUri: row.iconUri,
    requirementDesc: row.requirementDesc,
    moduleType: row.moduleType,
  };
}

export default function SetModule({ row = {}, onOk }: SetModuleProps) {
  const formRef = useRef<FormRef>(null);
  const appInfo = useStore((state) => state.appInfo);
  const [formData, setFormData] = useState<Record<string, unknown>>({});

  const submit = async (): Promise<boolean> => {
    await formRef.current?.validate();
    const response = row.moduleId ? await moduleApi.set(formData) : await moduleApi.add(formData);
    const payload = response?.data as { code?: number; message?: string } | undefined;
    if (payload?.code === 0) {
      message.success('保存成功');
      onOk?.();
      return true;
    }
    message.error(payload?.message || '保存失败');
    return false;
  };

  const afterOpen = (read: () => void): void => {
    setFormData(buildModuleFormData(row, appInfo.applicationId));
    read();
  };

  const handleClose = (): void => {
    formRef.current?.reset();
  };

  return (
    <Modal
      title={`${row.moduleId ? '修改' : '新增'}模块`}
      width={450}
      after={afterOpen}
      submit={submit}
      close={handleClose}
    >
      {row.moduleId ? (
        <EditOutlined key="trigger" className="blue" />
      ) : (
        <Tooltip key="trigger" title="新建模块">
          <PlusOutlined className="green" />
        </Tooltip>
      )}
      <Form
        ref={formRef}
        items={developItems.setModuleItems({ appInfo, moduleId: formData.moduleId })}
        data={formData}
        labelCol={{ span: 5 }}
        onChange={setFormData}
      />
    </Modal>
  );
}
