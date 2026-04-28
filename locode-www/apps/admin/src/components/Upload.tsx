import { UploadOutlined } from '@ant-design/icons';
import { Button, Image, Upload as AntUpload, message, type UploadFile } from 'antd';
import { useEffect, useMemo, useRef, useState } from 'react';
import { fileApi } from '@/api';
import { resolveUserInfo, useStore } from '@/store';
import Modal from './Modal';
import type { ModalRef, SmartUploadProps } from './types';

function toValueList(value: string | string[] | undefined): string[] {
  if (!value) return [];
  return Array.isArray(value) ? value.filter(Boolean) : [value];
}

function readFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = reject;
  });
}

export default function Upload({
  value,
  onChange,
  libraryId = '',
  folderPath = '',
  text = '上传',
  ok,
  listType = 'text',
  maxCount = 1,
  onRemove,
  ...props
}: SmartUploadProps) {
  const modalRef = useRef<ModalRef>(null);
  const userInfo = useStore((state) => state.userInfo);
  const config = useStore((state) => state.config);
  const topUnit = String(resolveUserInfo(userInfo).topUnit ?? '');
  const [fileList, setFileList] = useState<UploadFile[]>([]);
  const [viewUrl, setViewUrl] = useState('');
  const [viewTitle, setViewTitle] = useState('');
  const accept = useMemo(
    () => (listType === 'text' ? undefined : config.uploadImageSuffix),
    [config.uploadImageSuffix, listType],
  );
  const valueKey = useMemo(() => toValueList(value).join('\u0001'), [value]);

  const emitValue = (nextList: UploadFile[]): void => {
    const ids = nextList.map((file) => String(file.uid)).filter(Boolean);
    onChange?.(Array.isArray(value) || maxCount !== 1 ? ids : (ids[0] ?? ''));
  };

  useEffect(() => {
    const ids = valueKey ? valueKey.split('\u0001') : [];
    if (!ids.length) {
      setFileList([]);
      return;
    }

    Promise.all(
      ids.map(async (fileId) => {
        const response = await fileApi.get(fileId);
        const payload = response?.data as
          | { code?: number; data?: { fileId?: string; fileName?: string } }
          | undefined;
        if (payload?.code !== 0) return null;

        const id = payload.data?.fileId ?? fileId;
        return {
          uid: id,
          name: payload.data?.fileName ?? id,
          status: 'done',
          url: fileApi.preview(id),
          thumbUrl: fileApi.preview(id),
        } as UploadFile;
      }),
    ).then((items) => {
      setFileList(items.filter(Boolean) as UploadFile[]);
    });
  }, [valueKey]);

  const beforeUpload: NonNullable<SmartUploadProps['beforeUpload']> = (file) => {
    if (!libraryId || !folderPath) {
      message.error('组件参数libraryId或folderPath为空，暂无上传权限');
      return false;
    }

    if (file.size / 1024 / 1024 > config.uploadSize) {
      message.error(`文件大小不能超过${config.uploadSize}MB`);
      return false;
    }

    if (listType !== 'text' && !config.uploadImageType.includes(file.type)) {
      message.error(`必须上传${config.uploadImageSuffix}格式的文件`);
      return false;
    }

    return true;
  };

  return (
    <>
      <AntUpload
        {...(accept ? { accept } : {})}
        {...props}
        listType={listType}
        maxCount={maxCount}
        fileList={fileList}
        beforeUpload={beforeUpload}
        onRemove={async (file) => {
          const result = await onRemove?.(file);
          if (result === false) return false;

          const nextList = fileList.filter((item) => item.uid !== file.uid);
          setFileList(nextList);
          emitValue(nextList);
          return true;
        }}
        onPreview={async (file) => {
          if (listType === 'text') return;

          let nextUrl = file.url ?? file.preview;
          if (!nextUrl && file.originFileObj) {
            nextUrl = await readFile(file.originFileObj as File);
          }
          setViewUrl(String(nextUrl ?? ''));
          setViewTitle(String(file.name ?? ''));
          await modalRef.current?.open();
        }}
        customRequest={async ({ file, onProgress, onSuccess, onError }: any) => {
          try {
            const formData = new FormData();
            formData.append('file', file);
            const response = await fileApi.whole(
              formData,
              {
                topUnit,
                applicationId: libraryId,
                libraryId,
                folderPath,
                fileName: file.name,
              },
              (progress) => onProgress?.(progress),
            );
            const payload = response?.data as
              | { code?: number; data?: Record<string, unknown>; message?: string }
              | undefined;

            if (payload?.code !== 0) {
              message.error(payload?.message || '上传失败');
              onError?.(new Error(payload?.message || '上传失败'));
              return;
            }

            const fileId = String(payload.data?.fileId ?? file.uid);
            const nextFile = {
              uid: fileId,
              name: file.name,
              status: 'done',
              url: fileApi.preview(fileId),
              thumbUrl: fileApi.preview(fileId),
            } as UploadFile;
            const nextList = maxCount === 1 ? [nextFile] : [...fileList, nextFile].slice(-maxCount);

            setFileList(nextList);
            emitValue(nextList);
            ok?.(payload.data ?? {});
            onSuccess?.(payload.data);
            message.success('上传成功');
          } catch (error) {
            message.error('上传失败');
            onError?.(error as Error);
          }
        }}
      >
        {listType === 'text' ? <Button icon={<UploadOutlined />}>{text}</Button> : text}
      </AntUpload>
      {listType !== 'text' ? (
        <Modal ref={modalRef} width="auto" title={viewTitle} footer={null}>
          <Image style={{ maxHeight: '90vh' }} src={viewUrl} preview={false} />
        </Modal>
      ) : null}
    </>
  );
}
