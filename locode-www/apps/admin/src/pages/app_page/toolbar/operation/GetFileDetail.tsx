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

  return (
    <Modal
      title="文件详情"
      width={750}
      footer={false}
      after={async (read) => {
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
      }}
    >
      <span key="trigger">详情</span>
      <Descriptions column={2} labelStyle={{ width: 80 }}>
        <Descriptions.Item label="应用名称">{String(appInfo.appName ?? '')}</Descriptions.Item>
        <Descriptions.Item label="文件路径">{String(info.path ?? '')}</Descriptions.Item>
        <Descriptions.Item label="文件ID">{String(info.fileId ?? '')}</Descriptions.Item>
        <Descriptions.Item label="文件名">{String(info.fileName ?? '')}</Descriptions.Item>
        <Descriptions.Item label="文件大小">
          {`${(Number(info.fileSize ?? 0) / 1024).toFixed(0)}KB`}
        </Descriptions.Item>
        <Descriptions.Item label="文件类型">{String(info.fileType ?? '')}</Descriptions.Item>
        <Descriptions.Item label="文件状态">
          <Tag variant="filled" color={state.color}>
            {state.text}
          </Tag>
        </Descriptions.Item>
        <Descriptions.Item label="创建时间">{String(info.createTime ?? '')}</Descriptions.Item>
        <Descriptions.Item label="MD5">{String(info.fileMd5 ?? '')}</Descriptions.Item>
        <Descriptions.Item label="下载次数">{String(info.downloadTimes ?? '')}</Descriptions.Item>
      </Descriptions>
    </Modal>
  );
}
