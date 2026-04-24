import { EditOutlined } from '@ant-design/icons';
import { Button, TreeSelect, message } from 'antd';
import { useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { helpApi } from '@/api';
import { type FormRef, Form, Modal } from '@/components';
import { resolveUserInfo, useStore } from '@/store';
import { buildTree, disabledSubs, flatTree } from '@/utils';
import { toolbarItems } from '../../form_items';
import type { HelpNode, SetHelpProps } from '../../types';

function cloneTree(treeData: HelpNode[] = []): HelpNode[] {
  return JSON.parse(JSON.stringify(treeData)) as HelpNode[];
}

export default function SetHelp({ row, parent, treeData = [], onOk }: SetHelpProps) {
  const formRef = useRef<FormRef>(null);
  const [searchParams] = useSearchParams();
  const appInfo = useStore((state) => state.appInfo);
  const userInfo = useStore((state) => state.userInfo);
  const [formData, setFormData] = useState<Record<string, unknown>>({});
  const [options, setOptions] = useState<HelpNode[]>([]);

  const submit = async (): Promise<boolean> => {
    await formRef.current?.validate();
    const response = row ? await helpApi.set(formData) : await helpApi.add(formData);
    const payload = response?.data as { code?: number; message?: string } | undefined;
    if (payload?.code === 0) {
      message.success('保存成功');
      onOk?.();
      return true;
    }
    message.error(payload?.message || '保存失败');
    return false;
  };

  return (
    <Modal
      title={`${row ? '修改' : '新建'}文档`}
      width={450}
      after={async (read) => {
        const nextOptions = cloneTree(treeData);
        const nextData: Record<string, unknown> = {
          topUnit: resolveUserInfo(userInfo).topUnit,
          applicationId: appInfo.applicationId,
          appName: appInfo.appName,
          moduleId: searchParams.get('moduleId') || '',
        };

        if (row) {
          const response = await helpApi.get(String(row.docId ?? ''));
          const payload = response?.data as
            | { code?: number; data?: Record<string, unknown> }
            | undefined;
          if (payload?.code === 0 && payload.data) {
            Object.assign(nextData, payload.data);
            const flatOptions = flatTree(nextOptions);
            disabledSubs(flatOptions, {
              pid: [payload.data.docId],
              key: 'docId',
              parentKey: 'parentDocId',
              cb: (node) => {
                if (node.docId === payload.data?.docId) node.disabled = true;
              },
            });
            setOptions(buildTree(flatOptions, { key: 'docId', parentKey: 'parentDocId' }));
          }
        } else {
          Object.assign(nextData, { parentDocId: parent?.docId });
          setOptions(nextOptions);
        }

        setFormData(nextData);
        read();
      }}
      submit={submit}
      close={() => formRef.current?.reset()}
    >
      {row ? (
        <EditOutlined key="trigger" className="blue" />
      ) : (
        <Button key="trigger" className="green">
          新建
        </Button>
      )}
      <Form
        ref={formRef}
        items={toolbarItems.setHelpItems}
        data={formData}
        labelCol={{ span: 5 }}
        onChange={setFormData}
      >
        <TreeSelect
          key="parentDocId"
          allowClear
          showSearch
          treeDefaultExpandAll
          treeData={options}
          fieldNames={{ value: 'docId', label: 'docTitle' }}
          treeNodeFilterProp="docTitle"
        />
      </Form>
    </Modal>
  );
}
