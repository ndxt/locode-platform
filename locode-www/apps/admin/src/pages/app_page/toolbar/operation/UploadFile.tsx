import { CloudUploadOutlined } from '@ant-design/icons';
import { Tooltip } from 'antd';
import { useRef, useState } from 'react';
import { type FormRef, Form, Modal } from '@/components';
import { useStore } from '@/store';
import { toolbarItems } from '../../form_items';
import type { UploadFileProps } from '../../types';

export default function UploadFile({ path = [], onOk }: UploadFileProps) {
  const formRef = useRef<FormRef>(null);
  const appInfo = useStore((state) => state.appInfo);
  const [formData, setFormData] = useState<Record<string, unknown>>({});

  const uploadOk = (file: Record<string, unknown>): void => {
    setFormData((prev) => ({ ...prev, fileId: String(file.fileId ?? '') }));
    onOk?.();
  };

  const afterOpen = (read: () => void): void => {
    const parent = path[path.length - 1] ?? {};
    setFormData({
      libraryId: appInfo.applicationId,
      appName: appInfo.appName,
      parentFolder: parent.folderName,
      folderId: parent.folderId,
      path: path.map((item) => item.folderName).join(' / '),
    });
    read();
  };

  const handleClose = (): void => {
    formRef.current?.reset();
  };

  return (
    <Modal
      title="上传文件"
      footer={false}
      after={afterOpen}
      close={handleClose}
    >
      <Tooltip key="trigger" title="上传文件">
        <CloudUploadOutlined className="orange" />
      </Tooltip>
      <Form
        ref={formRef}
        items={toolbarItems.uploadFileItems({
          libraryId: formData.libraryId,
          parentFolder: formData.parentFolder,
          uploadOk,
        })}
        data={formData}
        labelCol={{ span: 4 }}
        onChange={setFormData}
      />
    </Modal>
  );
}
