import { FolderAddOutlined } from '@ant-design/icons';
import { Tooltip, message } from 'antd';
import { useRef, useState } from 'react';
import { folderApi } from '@/api';
import { type FormRef, Form, Modal } from '@/components';
import { useStore } from '@/store';
import { toolbarItems } from '../../form_items';
import type { SetFolderProps } from '../../types';

export default function SetFolder({ row, path = [], onOk }: SetFolderProps) {
  const formRef = useRef<FormRef>(null);
  const appInfo = useStore((state) => state.appInfo);
  const [formData, setFormData] = useState<Record<string, unknown>>({});

  const submit = async (): Promise<boolean> => {
    await formRef.current?.validate();
    const response = row ? await folderApi.set(formData) : await folderApi.add(formData);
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
    const parent = path[path.length - 1] ?? {};
    setFormData({
      libraryId: appInfo.applicationId,
      appName: appInfo.appName,
      parentFolder: parent.folderId,
      path: path.map((item) => item.folderName).join(' / '),
      readPower: parent.readPower || 'T',
      writePower: parent.writePower || 'W',
      ...row,
    });
    read();
  };

  const handleClose = (): void => {
    formRef.current?.reset();
  };

  return (
    <Modal
      title={`${row ? '修改' : '新建'}文件夹`}
      after={afterOpen}
      submit={submit}
      close={handleClose}
    >
      {row ? (
        <span key="trigger">修改</span>
      ) : (
        <Tooltip key="trigger" title="新建文件夹">
          <FolderAddOutlined className="green" />
        </Tooltip>
      )}
      <Form
        ref={formRef}
        items={toolbarItems.setFolderItems}
        data={formData}
        labelCol={{ span: 4 }}
        onChange={setFormData}
      />
    </Modal>
  );
}
