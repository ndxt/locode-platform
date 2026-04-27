import { CloudDownloadOutlined, DeleteOutlined, FolderOutlined } from '@ant-design/icons';
import * as Icons from '@ant-design/icons';
import {
  Badge,
  Breadcrumb,
  Checkbox,
  Drawer,
  Dropdown,
  Popconfirm,
  Spin,
  Tooltip,
  message,
  type MenuProps,
} from 'antd';
import { forwardRef, useImperativeHandle, useMemo, useState } from 'react';
import { fileApi, folderApi, libraryApi } from '@/api';
import { Empty } from '@/components';
import { useStore } from '@/store';
import { getFileIcon } from '@/utils';
import type { FileIconProps, FileNode, ToolbarPanelRef } from '../types';
import GetFileDetail from './operation/GetFileDetail';
import SetFolder from './operation/SetFolder';
import UploadFile from './operation/UploadFile';

const stopDropdownClick: NonNullable<MenuProps['onClick']> = ({ domEvent }) => {
  domEvent.stopPropagation();
};

const File = forwardRef<ToolbarPanelRef>(function File(_, ref) {
  const appInfo = useStore((state) => state.appInfo);
  const themeDark = useStore((state) => state.themeDark);
  const [visible, setVisible] = useState(false);
  const [loading, setLoading] = useState(false);
  const [library, setLibrary] = useState<FileNode>({});
  const [paths, setPaths] = useState<FileNode[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [list, setList] = useState<FileNode[]>([]);

  const fileList = useMemo(() => list.filter((item) => item.fileId), [list]);
  const checkedAll = fileList.length > 0 && selected.length === fileList.length;

  const init = async (): Promise<FileNode[]> => {
    setLoading(true);
    const response = await libraryApi.get(String(appInfo.applicationId ?? ''));
    const payload = response?.data as { code?: number; data?: FileNode } | undefined;
    if (payload?.code === 0 && payload.data) {
      const root = {
        ...payload.data,
        folderId: String(payload.data.libraryId ?? ''),
        folderName: String(payload.data.libraryName ?? ''),
      };
      setLibrary(root);
      setPaths([root]);
      setLoading(false);
      return [root];
    }
    setLoading(false);
    return [];
  };

  const reload = async (nextPaths = paths): Promise<void> => {
    if (!nextPaths.length) return;
    const folderId = String(nextPaths[nextPaths.length - 1]?.folderId ?? '');
    setLoading(true);
    setSelected([]);
    const [folderResponse, fileResponse] = await Promise.all([
      folderApi.get(folderId),
      nextPaths.length > 1 ? folderApi.list(folderId) : Promise.resolve(undefined),
    ]);
    const folderPayload = folderResponse?.data as { code?: number; data?: FileNode[] } | undefined;
    const filePayload = fileResponse
      ? (fileResponse?.data as { code?: number; data?: FileNode[] } | undefined)
      : undefined;
    setList([
      ...(folderPayload?.code === 0 ? (folderPayload.data ?? []) : []),
      ...(filePayload?.code === 0 ? (filePayload.data ?? []) : []),
    ]);
    setLoading(false);
  };

  const open = (): void => {
    setVisible(true);
    void init().then((nextPaths) => reload(nextPaths));
  };

  useImperativeHandle(ref, () => ({ open }));

  const toggleAll = (checked: boolean): void => {
    setSelected(checked ? fileList.map((item) => String(item.fileId ?? '')) : []);
  };

  const toggleRow = (fileId: string, checked: boolean): void => {
    setSelected((prev) =>
      checked ? Array.from(new Set([...prev, fileId])) : prev.filter((item) => item !== fileId),
    );
  };

  const to = async (row: FileNode): Promise<void> => {
    if (row.fileId) {
      window.open(fileApi.preview(String(row.fileId ?? '')), '_blank');
      return;
    }
    const nextPaths = [...paths, row];
    setPaths(nextPaths);
    await reload(nextPaths);
  };

  const back = async (row: FileNode): Promise<void> => {
    if (loading) return;
    const index = paths.findIndex((item) => item.folderId === row.folderId);
    const nextPaths = paths.slice(0, index + 1);
    setPaths(nextPaths);
    await reload(nextPaths);
  };

  const downloadZip = (row: FileNode): void => {
    const href = fileApi.downloadFolder({
      folderId: String(row.folderId ?? ''),
      fileName: `${String(library.libraryName ?? '')}_${String(row.folderName ?? '')}_${Date.now()}`,
    });
    if (href) window.open(href, '_blank');
  };

  const downloadSelected = (): void => {
    if (!selected.length) return;
    const href = fileApi.downloadFileBatch({
      fileIds: selected,
      fileName: `${String(library.libraryName ?? '')}_批量文件_${Date.now()}`,
    });
    if (href) window.open(href, '_blank');
  };

  const removeFiles = async (
    fileIds: string[],
  ): Promise<{ successCount: number; failCount: number }> => {
    const results = await Promise.allSettled(fileIds.map((fileId) => fileApi.remove(fileId)));
    const successCount = results.filter((item) => {
      const payload = item.status === 'fulfilled' ? item.value?.data : undefined;
      return payload?.code === 0;
    }).length;
    return { successCount, failCount: fileIds.length - successCount };
  };

  const removeFile = async (row: FileNode): Promise<void> => {
    const { successCount } = await removeFiles([String(row.fileId ?? '')]);
    if (successCount > 0) {
      message.success('删除成功');
      await reload();
    }
  };

  const removeFolder = async (row: FileNode): Promise<void> => {
    const response = await folderApi.remove(String(row.folderId ?? ''));
    const payload = response?.data as { code?: number; message?: string } | undefined;
    if (payload?.code === 0) {
      message.success('删除成功');
      await reload();
    }
  };

  const removeSelected = async (): Promise<void> => {
    if (!selected.length) return;
    const { successCount, failCount } = await removeFiles(selected);
    if (successCount > 0) {
      message.success(`成功删除 ${successCount} 个文件`);
      await reload();
    }
    if (failCount > 0) message.error(`删除失败 ${failCount} 个文件`);
  };

  return (
    <Drawer
      title={String(appInfo.appName ?? '') || '文件库'}
      placement="right"
      size={500}
      closable={false}
      styles={{ mask: { background: 'transparent' } }}
      className={themeDark ? 'app_toolbar_drawer useDark' : 'app_toolbar_drawer'}
      open={visible}
      onClose={() => setVisible(false)}
    >
      <div className="file_panel">
        <Breadcrumb
          items={paths.map((item) => ({
            key: String(item.folderId ?? ''),
            title: <a onClick={() => void back(item)}>{String(item.folderName ?? '')}</a>,
          }))}
        />
        <div className="operate">
          {paths.length > 1 ? (
            <Checkbox checked={checkedAll} onChange={(event) => toggleAll(event.target.checked)}>
              全选
            </Checkbox>
          ) : (
            <span />
          )}
          <div>
            {paths.length > 1 ? <UploadFile path={paths} onOk={() => void reload()} /> : null}
            <SetFolder path={paths} onOk={() => void reload()} />
            {selected.length ? (
              <>
                <Tooltip title="批量下载">
                  <CloudDownloadOutlined className="blue" onClick={downloadSelected} />
                </Tooltip>
                <Popconfirm
                  title={`删除选中的 ${selected.length} 个文件？`}
                  placement="left"
                  onConfirm={() => void removeSelected()}
                >
                  <Tooltip title="批量删除">
                    <DeleteOutlined className="red" />
                  </Tooltip>
                </Popconfirm>
              </>
            ) : null}
          </div>
        </div>
        {loading ? (
          <Spin className="center" />
        ) : list.length ? (
          <ul>
            {list.map((item, index) => (
              <li
                key={`${item.folderId ? 'folder' : 'file'}-${String(item.folderId || item.fileId || index)}-${index}`}
                onClick={() => void to(item)}
                onContextMenu={(event) => event.stopPropagation()}
              >
                <Dropdown
                  trigger={['contextMenu']}
                  menu={{
                    onClick: stopDropdownClick,
                    items: item.fileId
                      ? [
                          {
                            key: 'detail',
                            label: <GetFileDetail row={item} path={paths} />,
                          },
                          {
                            key: 'download',
                            label: (
                              <a
                                download
                                href={fileApi.downloadFile(String(item.fileId ?? ''))}
                                onClick={(event) => event.stopPropagation()}
                              >
                                下载
                              </a>
                            ),
                          },
                          { type: 'divider' },
                          {
                            key: 'delete',
                            danger: true,
                            label: (
                              <Popconfirm
                                title={`删除（${String(item.fileName ?? '')}）？`}
                                onConfirm={() => void removeFile(item)}
                              >
                                <span>删除</span>
                              </Popconfirm>
                            ),
                          },
                        ]
                      : [
                          {
                            key: 'edit',
                            label: <SetFolder row={item} path={paths} onOk={() => void reload()} />,
                          },
                          {
                            key: 'download',
                            label: (
                              <span
                                onClick={(event) => {
                                  event.stopPropagation();
                                  downloadZip(item);
                                }}
                              >
                                打包下载
                              </span>
                            ),
                          },
                          { type: 'divider' },
                          {
                            key: 'delete',
                            danger: true,
                            label: (
                              <Popconfirm
                                title={`删除（${String(item.folderName ?? '')}）？`}
                                onConfirm={() => void removeFolder(item)}
                              >
                                <span>删除</span>
                              </Popconfirm>
                            ),
                          },
                        ],
                  }}
                >
                  <div className="item">
                    {item.fileId ? (
                      <Checkbox
                        checked={selected.includes(String(item.fileId ?? ''))}
                        onClick={(event) => event.stopPropagation()}
                        onChange={(event) =>
                          toggleRow(String(item.fileId ?? ''), event.target.checked)
                        }
                      />
                    ) : null}
                    <FileIcon row={item} />
                    <div>
                      <span className="name">{String(item.folderName || item.fileName || '')}</span>
                      <div className="tip">
                        <span>{String(item.lastUpdator || item.fileOwner || '')}</span>
                        <span>{String(item.lastUpdateTime || item.createTime || '')}</span>
                      </div>
                    </div>
                  </div>
                </Dropdown>
              </li>
            ))}
          </ul>
        ) : (
          <Empty className="center" />
        )}
      </div>
    </Drawer>
  );
});

function FileIcon({ row }: FileIconProps) {
  if (!row.fileId) {
    return (
      <Badge className="icon" count={Number(row.versions ?? 0) > 1 ? Number(row.versions) : 0}>
        <FolderOutlined className="orange" />
      </Badge>
    );
  }

  const type = String(row.fileType ?? '').toLowerCase();
  if (['jpg', 'jpeg', 'png', 'bmp', 'gif'].includes(type)) {
    return (
      <Badge className="icon" count={Number(row.versions ?? 0) > 1 ? Number(row.versions) : 0}>
        <img src={fileApi.preview(String(row.fileId ?? ''))} alt="" />
      </Badge>
    );
  }

  const iconInfo = getFileIcon(type);
  const Icon = (Icons as Record<string, any>)[iconInfo.icon] ?? Icons.FileOutlined;
  return (
    <Badge className="icon" count={Number(row.versions ?? 0) > 1 ? Number(row.versions) : 0}>
      <Icon style={{ color: iconInfo.color }} />
    </Badge>
  );
}

export default File;
