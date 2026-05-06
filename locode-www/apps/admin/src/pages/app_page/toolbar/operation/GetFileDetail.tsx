import { Descriptions, Tag } from 'antd';
import { useState } from 'react';
import { fileApi } from '@/api';
import { Modal } from '@/components';
import { useStore } from '@/store';
import type { GetFileDetailProps } from '../../types';

const fileState: Record<string, { text: string; color: string }> = {
  C: { text: '正在上传', color: 'orange' },
  N: { text: '正常', color: 'blue' },
  Z: { text: '空文件', color: 'default' },
  F: { text: '上传失败', color: 'red' },
};

export default function GetFileDetail({ row, path = [] }: GetFileDetailProps) {
  const appInfo = useStore((state) => state.appInfo);
  const [info, setInfo] = useState<Record<string, unknown>>({});
  const state = fileState[String(info.fileState ?? 'N')] ?? fileState.N!;

  const afterOpen = async (read: () => void): Promise<void> => {
    const response = await fileApi.get(String(row.fileId ?? ''));
    const payload = response?.data as
      | { code?: number; data?: Record<string, unknown> }
      | undefined;
    if (payload?.code === 0) {
      setInfo({
        ...(payload.data ?? {}),
        path: path.map((item) => item.folderName).join(' / '),
      });
    }
    read();
  };

  return (
    <Modal
      title="文件详情"
      width={750}
      footer={false}
      after={afterOpen}
    >
      <span key="trigger">详情</span>
      <Descriptions
        column={2}
        styles={{ label: { width: 80 } }}
        items={[
          { key: 'appName', label: '应用名称', children: String(appInfo.appName ?? '') },
          { key: 'path', label: '文件路径', children: String(info.path ?? '') },
          { key: 'fileId', label: '文件ID', children: String(info.fileId ?? '') },
          { key: 'fileName', label: '文件名', children: String(info.fileName ?? '') },
          {
            key: 'fileSize',
            label: '文件大小',
            children: `${(Number(info.fileSize ?? 0) / 1024).toFixed(0)}KB`,
          },
          { key: 'fileType', label: '文件类型', children: String(info.fileType ?? '') },
          {
            key: 'fileState',
            label: '文件状态',
            children: (
              <Tag variant="filled" color={state.color}>
                {state.text}
              </Tag>
            ),
          },
          { key: 'createTime', label: '创建时间', children: String(info.createTime ?? '') },
          { key: 'fileMd5', label: 'MD5', children: String(info.fileMd5 ?? '') },
          {
            key: 'downloadTimes',
            label: '下载次数',
            children: String(info.downloadTimes ?? ''),
          },
        ]}
      />
    </Modal>
  );
}
