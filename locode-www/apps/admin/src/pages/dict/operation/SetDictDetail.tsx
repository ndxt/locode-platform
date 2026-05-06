import { EditOutlined, PlusOutlined } from '@ant-design/icons';
import { Button } from 'antd';
import { useRef, useState } from 'react';
import { type FormRef, Form, Modal } from '@/components';
import { setDictDetailItems } from '../form_items';
import type { DictDetailRow, SetDictDetailProps } from '../types';

export default function SetDictDetail({
  row,
  parent,
  dataOrder = 1,
  triggerType = 'button',
  onOk,
}: SetDictDetailProps) {
  const formRef = useRef<FormRef>(null);
  const [formData, setFormData] = useState<DictDetailRow>({ dataStatus: 'T' });

  const beforeOpen = (): boolean => {
    if (triggerType === 'child' && parent?.dataCode) {
      setFormData({
        dataStatus: 'T',
        dataOrder,
        parentCode: parent.dataCode,
      });
    } else if (row) {
      setFormData({ dataStatus: 'T', ...row });
    } else {
      setFormData({ dataStatus: 'T', dataOrder });
    }
    return true;
  };

  const submit = async (): Promise<boolean> => {
    const values = (await formRef.current?.validate()) ?? {};
    onOk?.({ ...formData, ...values });
    return true;
  };

  const trigger =
    triggerType === 'button' ? (
      <Button className="green" key="trigger">
        新建
      </Button>
    ) : (
      <span key="trigger">
        {triggerType === 'child' ? (
          <PlusOutlined className="green" />
        ) : (
          <EditOutlined className="blue" />
        )}
      </span>
    );

  const handleClose = (): void => {
  formRef.current?.reset();
  };

  return (
    <Modal
      title={`${row ? '修改' : '新建'}字典明细`}
      width={600}
      before={beforeOpen}
      submit={submit}
      close={handleClose}
    >
      {trigger}
      <Form
        ref={formRef}
        className="inline_form"
        items={setDictDetailItems}
        data={formData}
        onChange={setFormData}
        labelCol={{ span: 8 }}
      />
    </Modal>
  );
}
