import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ResourcePanel } from './ResourcePanel';

type HostResource = Record<string, unknown>;

function createResourceExecutor(folders: Record<string, HostResource[]>) {
  return vi.fn(async (command: string, payload?: unknown) => {
    if (command === 'locode.projectFiles.loadLibrary') {
      return { libraryId: 'root', folderId: 'root', libraryName: '测试文件库' };
    }
    if (command === 'locode.projectFiles.listFolder') {
      const { folderId } = payload as { folderId: string };
      return folders[folderId] ?? [];
    }
    if (command === 'locode.projectFiles.detail') {
      const { id } = payload as { id: string };
      const file = Object.values(folders)
        .flat()
        .find((row) => row.fileId === id);
      if (!file) throw new Error(`File not found: ${id}`);
      return file;
    }
    throw new Error(`Unexpected resource command: ${command}`);
  });
}

function folderRow(folderId: string, folderName: string, parentFolder = 'root'): HostResource {
  return { folderId, folderName, parentFolder, libraryId: 'root' };
}

function fileRow(
  fileId: string,
  fileName: string,
  lastUpdateTime: string | number | null,
  folderId = 'root',
  extra: HostResource = {},
): HostResource {
  return {
    fileId,
    fileName,
    lastUpdateTime,
    folderId,
    libraryId: 'root',
    fileSize: 1024,
    ...extra,
  };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('ResourcePanel context menu', () => {
  it.each(['grid', 'list'])('opens actions on right click in %s view', async (view) => {
    const execute = createResourceExecutor({
      root: [fileRow('doc-1', '申请表.docx', '2026-01-01T08:00:00Z')],
    });
    const { container } = render(<ResourcePanel resourceCommandExecutor={execute} />);
    await screen.findByText('申请表.docx');
    if (view === 'list') fireEvent.click(screen.getByRole('button', { name: '列表视图' }));
    fireEvent.contextMenu(screen.getByText('申请表.docx'), { clientX: 1000, clientY: 700 });
    const menu = await screen.findByRole('menu');
    expect(container.contains(menu)).toBe(false);
    expect(screen.getByRole('menuitem', { name: '下载' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('menuitem', { name: '属性' }));
    const properties = within(await screen.findByRole('dialog', { name: '文件属性' }));
    expect(properties.getByLabelText('文件名称')).toHaveValue('申请表.docx');
    await waitFor(() => expect(properties.getByRole('button', { name: '保存' })).toBeEnabled());
    expect(execute).toHaveBeenCalledWith('locode.projectFiles.detail', { id: 'doc-1' });
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
  });
});

describe('ResourcePanel folder browser', () => {
  it('shows folder metadata, separate permissions and a copyable full path in its properties', async () => {
    const execute = createResourceExecutor({
      root: [folderRow('materials', '自定义素材')],
      materials: [
        {
          ...folderRow('icons', '品牌图标', 'materials'),
          readPower: 'A',
          writePower: 'W',
          createTime: '2026-01-01T08:00:00Z',
          lastUpdateTime: '2026-02-01T08:00:00Z',
          creator: 'folder-creator',
        },
      ],
    });
    const writeText = vi.fn(async () => undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText }, userAgent: navigator.userAgent });
    render(<ResourcePanel resourceCommandExecutor={execute} />);
    const main = within(screen.getByRole('main'));
    fireEvent.click(await main.findByText('自定义素材'));
    fireEvent.contextMenu(await main.findByText('品牌图标'));
    fireEvent.click(await screen.findByRole('menuitem', { name: '属性' }));
    const properties = within(await screen.findByRole('dialog', { name: '文件夹属性' }));

    expect(properties.getByText('icons')).toBeInTheDocument();
    expect(properties.getByText('/自定义素材/品牌图标')).toBeInTheDocument();
    expect(properties.getByText('folder-creator')).toBeInTheDocument();
    expect(properties.getByLabelText('文件夹名称')).toHaveValue('品牌图标');
    expect(properties.getByLabelText('读取权限')).toHaveValue('A');
    expect(properties.getByLabelText('写入权限')).toHaveValue('W');
    expect(properties.getByRole('button', { name: '保存' })).toBeEnabled();
    fireEvent.click(properties.getByRole('button', { name: '复制路径' }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith('/自定义素材/品牌图标'));
  });

  it('renders the current server directory with its folders and files', async () => {
    const execute = createResourceExecutor({
      root: [
        folderRow('static-id', 'static'),
        folderRow('attachments-id', 'attachments'),
        folderRow('documents-id', '项目文档'),
        fileRow('root-document', '根目录文件.txt', '2026-01-01T08:00:00Z'),
      ],
      'documents-id': [fileRow('document', '项目说明.txt', '2026-01-01T08:00:00Z', 'documents-id')],
    });
    render(<ResourcePanel resourceCommandExecutor={execute} />);
    const main = within(screen.getByRole('main'));
    await main.findByText('根目录文件.txt');
    for (const name of ['static', 'attachments', '项目文档']) {
      expect(main.getByText(name)).toBeInTheDocument();
    }
    expect(screen.getByRole('navigation', { name: '当前目录路径' })).toHaveTextContent('4 项');
    expect(execute).toHaveBeenCalledWith('locode.projectFiles.listFolder', { folderId: 'root' });

    fireEvent.click(main.getByText('项目文档'));
    expect(await main.findByText('项目说明.txt')).toBeInTheDocument();
    expect(main.queryByText('根目录文件.txt')).toBeNull();
    expect(execute).toHaveBeenCalledWith('locode.projectFiles.listFolder', {
      folderId: 'documents-id',
    });
  });

  it('treats a server folder named 回收站 as an ordinary writable directory', async () => {
    const execute = createResourceExecutor({
      root: [folderRow('holding', '回收站')],
      holding: [fileRow('holding-file', '暂存文件.txt', '2026-01-01T08:00:00Z', 'holding')],
    });
    render(<ResourcePanel resourceCommandExecutor={execute} />);
    const main = within(screen.getByRole('main'));
    fireEvent.click(await main.findByText('回收站'));
    expect(await main.findByText('暂存文件.txt')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '上传文件' })).toBeEnabled();
    expect(screen.getByRole('button', { name: '新建文件夹' })).toBeEnabled();
    expect(execute).toHaveBeenCalledWith('locode.projectFiles.listFolder', { folderId: 'holding' });
  });

  it('shows the current empty root without inserting directories or files', async () => {
    render(<ResourcePanel resourceCommandExecutor={createResourceExecutor({ root: [] })} />);
    const main = within(screen.getByRole('main'));
    expect(await main.findByText(/暂无资源/)).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: '当前目录路径' })).toHaveTextContent('0 项');
    expect(screen.queryByRole('button', { name: '返回根目录' })).toBeNull();
  });

  it('renders all files in list view when the directory contains more than sixteen records', async () => {
    const files = Array.from({ length: 23 }, (_, index) =>
      fileRow(`file-${index + 1}`, `素材-${index + 1}.txt`, '2026-01-01T08:00:00Z'),
    );
    render(<ResourcePanel resourceCommandExecutor={createResourceExecutor({ root: files })} />);
    await within(screen.getByRole('main')).findByText('素材-23.txt');
    fireEvent.click(screen.getByRole('button', { name: '列表视图' }));
    const main = within(screen.getByRole('main'));
    expect(main.getAllByText(/^素材-\d+\.txt$/)).toHaveLength(23);
    expect(main.getByText('素材-1.txt')).toBeInTheDocument();
    expect(main.getByText('素材-23.txt')).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: '当前目录路径' })).toHaveTextContent('23 项');
  });

  it('browses nested folders and returns through directory ancestors and the root path', async () => {
    const execute = createResourceExecutor({
      root: [folderRow('materials', '自定义素材')],
      materials: [folderRow('icons', '品牌图标', 'materials')],
      icons: [fileRow('logo', 'logo.svg', '2026-01-01T08:00:00Z', 'icons')],
    });
    render(<ResourcePanel resourceCommandExecutor={execute} />);
    const main = within(screen.getByRole('main'));
    fireEvent.click(await main.findByText('自定义素材'));
    fireEvent.click(await main.findByText('品牌图标'));
    expect(await main.findByText('logo.svg')).toBeInTheDocument();
    const path = within(screen.getByRole('navigation', { name: '当前目录路径' }));
    expect(path.getByText('品牌图标')).toBeInTheDocument();
    expect(path.getByRole('button', { name: '自定义素材' })).toBeInTheDocument();

    fireEvent.click(path.getByRole('button', { name: '自定义素材' }));
    await waitFor(() => {
      expect(main.queryByText('logo.svg')).toBeNull();
      expect(main.getByText('品牌图标')).toBeInTheDocument();
    });
    expect(execute).toHaveBeenCalledWith('locode.projectFiles.listFolder', {
      folderId: 'materials',
    });
    fireEvent.click(screen.getByRole('button', { name: '返回根目录' }));
    await waitFor(() => {
      expect(main.getByText('自定义素材')).toBeInTheDocument();
      expect(main.queryByText('品牌图标')).toBeNull();
      expect(screen.queryByRole('button', { name: '返回根目录' })).toBeNull();
    });
  });

  it('retains the current directory after a folder access failure and can enter it on retry', async () => {
    let folderRequests = 0;
    const execute = vi.fn(async (command: string, payload?: unknown) => {
      if (command === 'locode.projectFiles.loadLibrary') return { folderId: 'root' };
      const { folderId } = payload as { folderId: string };
      if (folderId === 'root') return [folderRow('documents', '项目文档')];
      folderRequests += 1;
      if (folderRequests === 1) throw new Error('目录读取权限被拒绝');
      return [fileRow('document', '目录文件.txt', '2026-01-01T08:00:00Z', 'documents')];
    });
    render(<ResourcePanel resourceCommandExecutor={execute} />);
    const main = within(screen.getByRole('main'));
    fireEvent.click(await main.findByText('项目文档'));
    expect(await screen.findByText(/目录读取权限被拒绝/)).toBeInTheDocument();
    expect(main.getByText('项目文档')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '返回根目录' })).toBeNull();
    fireEvent.click(main.getByText('项目文档'));
    expect(await main.findByText('目录文件.txt')).toBeInTheDocument();
    expect(folderRequests).toBe(2);
  });

  it('retains current files after a refresh failure and reloads them on retry', async () => {
    let rootRequests = 0;
    const execute = vi.fn(async (command: string) => {
      if (command === 'locode.projectFiles.loadLibrary') return { folderId: 'root' };
      if (command === 'locode.projectFiles.listFolder') {
        rootRequests += 1;
        if (rootRequests === 2) throw new Error('文件服务暂时不可用');
        return [
          fileRow(
            'document',
            rootRequests === 1 ? '已有文件.txt' : '刷新后的文件.txt',
            '2026-01-01T08:00:00Z',
          ),
        ];
      }
      throw new Error(`Unexpected resource command: ${command}`);
    });
    render(<ResourcePanel resourceCommandExecutor={execute} />);
    await within(screen.getByRole('main')).findByText('已有文件.txt');
    fireEvent.click(screen.getByRole('button', { name: '刷新' }));
    expect(await screen.findByText(/文件服务暂时不可用/)).toBeInTheDocument();
    expect(within(screen.getByRole('main')).getByText('已有文件.txt')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '刷新' }));
    expect(
      await within(screen.getByRole('main')).findByText('刷新后的文件.txt'),
    ).toBeInTheDocument();
    expect(within(screen.getByRole('main')).queryByText('已有文件.txt')).toBeNull();
    expect(rootRequests).toBe(3);
  });
});
describe('ResourcePanel file versions', () => {
  it.each(['grid', 'list'])('groups exact filenames into one entry in %s view', async (view) => {
    const execute = createResourceExecutor({
      root: [
        fileRow('report-old', 'report.pdf', '2026-01-01T08:00:00Z'),
        fileRow('report-new', 'report.pdf', '2026-02-01T08:00:00Z'),
        fileRow('different-case', 'Report.pdf', '2026-01-01T08:00:00Z'),
        fileRow('different-extension', 'report.docx', '2026-01-01T08:00:00Z'),
      ],
    });
    render(<ResourcePanel resourceCommandExecutor={execute} />);
    const main = within(screen.getByRole('main'));
    await main.findByText('2 个版本');
    if (view === 'list') fireEvent.click(screen.getByRole('button', { name: '列表视图' }));

    expect(main.getAllByText('report.pdf')).toHaveLength(1);
    expect(main.getByText('Report.pdf')).toBeInTheDocument();
    expect(main.getByText('report.docx')).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: '当前目录路径' })).toHaveTextContent('3 项');
    expect(main.getAllByRole('button', { name: /^查看版本：/ })).toHaveLength(1);
    expect(main.getByRole('button', { name: '查看版本：report.pdf' })).toBeInTheDocument();
  });

  it('orders file versions by update time and ignores file creation metadata', async () => {
    const execute = createResourceExecutor({
      root: [
        fileRow('middle', '版本资料.txt', '2026-02-15T08:00:00Z'),
        fileRow('old', '版本资料.txt', Date.parse('2026-03-01T08:00:00.001Z')),
        fileRow('unknown', '版本资料.txt', null, 'root', {
          createTime: '2099-01-01T08:00:00Z',
        }),
        fileRow('new', '版本资料.txt', '2026-03-01T08:00:00Z'),
      ],
    });
    render(<ResourcePanel resourceCommandExecutor={execute} />);
    fireEvent.click(await screen.findByRole('button', { name: '查看版本：版本资料.txt' }));
    const dialog = within(await screen.findByRole('dialog', { name: '版本资料.txt 的属性' }));

    expect(dialog.getAllByRole('group').map((row) => row.getAttribute('aria-label'))).toEqual([
      '版本 old',
      '版本 new',
      '版本 middle',
      '版本 unknown',
    ]);
  });

  it('downloads the record uploaded again most recently using its original ID', async () => {
    const files = [
      fileRow('old', '同名资料.pdf', Date.parse('2026-03-01T08:00:00.001Z')),
      fileRow('new', '同名资料.pdf', '2026-03-01T08:00:00Z'),
    ];
    const execute = vi.fn(async (command: string, payload?: unknown) => {
      if (command === 'locode.projectFiles.loadLibrary') return { folderId: 'root' };
      if (command === 'locode.projectFiles.listFolder') return files;
      if (command === 'locode.projectFiles.downloadUrl') {
        const { id } = payload as { id: string };
        return `https://files.test/${id}`;
      }
      throw new Error(`Unexpected resource command: ${command}`);
    });
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    render(<ResourcePanel resourceCommandExecutor={execute} />);
    fireEvent.contextMenu(await within(screen.getByRole('main')).findByText('同名资料.pdf'));
    await screen.findByRole('menu');
    expect(screen.getByRole('menuitem', { name: '属性' })).toBeInTheDocument();
    for (const name of ['移动到', '删除']) {
      expect(screen.queryByRole('menuitem', { name, exact: true })).toBeNull();
    }
    fireEvent.click(screen.getByRole('menuitem', { name: '下载最新版本' }));
    await waitFor(() => {
      expect(execute).toHaveBeenCalledWith(
        'locode.projectFiles.downloadUrl',
        expect.objectContaining({ id: 'old' }),
      );
      expect(open).toHaveBeenCalledWith('https://files.test/old', '_blank', 'noopener,noreferrer');
    });
  });

  it('downloads an explicitly selected older version using its original fileId', async () => {
    const files = [
      fileRow('old-version', '同名资料.pdf', '2026-01-01T08:00:00Z'),
      fileRow('new-version', '同名资料.pdf', '2026-03-01T08:00:00Z'),
    ];
    const execute = vi.fn(async (command: string, payload?: unknown) => {
      if (command === 'locode.projectFiles.loadLibrary') return { folderId: 'root' };
      if (command === 'locode.projectFiles.listFolder') return files;
      if (command === 'locode.projectFiles.downloadUrl') {
        const { id } = payload as { id: string };
        return `https://files.test/${id}`;
      }
      throw new Error(`Unexpected resource command: ${command}`);
    });
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    render(<ResourcePanel resourceCommandExecutor={execute} />);
    fireEvent.click(await screen.findByRole('button', { name: '查看版本：同名资料.pdf' }));
    const oldVersion = within(screen.getByRole('group', { name: '版本 old-version' }));
    fireEvent.click(oldVersion.getByRole('button', { name: '下载', exact: true }));

    await waitFor(() => {
      expect(execute).toHaveBeenCalledWith(
        'locode.projectFiles.downloadUrl',
        expect.objectContaining({ id: 'old-version' }),
      );
      expect(open).toHaveBeenCalledWith(
        'https://files.test/old-version',
        '_blank',
        'noopener,noreferrer',
      );
    });
    expect(screen.getByRole('group', { name: '版本 new-version' })).toBeInTheDocument();
  });

  it('opens properties for the selected older record and uses its update metadata', async () => {
    const execute = createResourceExecutor({
      root: [
        fileRow('old-version', '同名资料.pdf', '2026-01-01T08:00:00Z', 'root', {
          lastUpdator: 'old-updater',
          fileSize: 2048,
        }),
        fileRow('new-version', '同名资料.pdf', '2026-03-01T08:00:00Z', 'root', {
          lastUpdator: 'new-updater',
          fileSize: 4096,
        }),
      ],
    });
    render(<ResourcePanel resourceCommandExecutor={execute} />);
    fireEvent.click(await screen.findByRole('button', { name: '查看版本：同名资料.pdf' }));
    const groupProperties = within(
      await screen.findByRole('dialog', { name: '同名资料.pdf 的属性' }),
    );
    fireEvent.click(
      within(groupProperties.getByRole('group', { name: '版本 old-version' })).getByRole('button', {
        name: '属性',
      }),
    );
    const properties = within(await screen.findByRole('dialog', { name: '文件属性' }));
    await waitFor(() => expect(properties.getByRole('button', { name: '保存' })).toBeEnabled());

    expect(execute).toHaveBeenCalledWith('locode.projectFiles.detail', { id: 'old-version' });
    expect(properties.getByText('old-version')).toBeInTheDocument();
    expect(properties.getByText('更新人').nextElementSibling).toHaveTextContent('old-updater');
    expect(properties.getByText('/同名资料.pdf')).toBeInTheDocument();
    expect(properties.getByLabelText('文件名称')).toHaveValue('同名资料.pdf');
    expect(properties.getByText('更新时间').nextElementSibling).toHaveTextContent(
      '2026-01-01T08:00:00Z',
    );
    expect(properties.queryByText('创建人')).toBeNull();
    expect(properties.queryByText('new-version')).toBeNull();
    expect(screen.queryByRole('dialog', { name: '同名资料.pdf 的属性' })).toBeNull();
  });

  it('keeps same-name files from different directory selections in separate version collections', async () => {
    const execute = createResourceExecutor({
      root: [folderRow('folder-a', '目录 A'), folderRow('folder-b', '目录 B')],
      'folder-a': [
        fileRow('a-old', '共享文件.txt', '2026-01-01T08:00:00Z', 'folder-a'),
        fileRow('a-new', '共享文件.txt', '2026-03-01T08:00:00Z', 'folder-a'),
      ],
      'folder-b': [fileRow('b-only', '共享文件.txt', '2026-02-01T08:00:00Z', 'folder-b')],
    });
    render(<ResourcePanel resourceCommandExecutor={execute} />);
    const main = within(screen.getByRole('main'));
    fireEvent.click(await main.findByText('目录 A'));
    await within(screen.getByRole('main')).findByText('2 个版本');
    fireEvent.click(screen.getByRole('button', { name: '返回根目录' }));
    fireEvent.click(await main.findByText('目录 B'));
    await main.findByText('共享文件.txt');
    await waitFor(() => expect(main.queryByText('2 个版本')).toBeNull());
    expect(main.getAllByText('共享文件.txt')).toHaveLength(1);
    expect(main.queryByRole('button', { name: '查看版本：共享文件.txt' })).toBeNull();
    expect(screen.getByRole('navigation', { name: '当前目录路径' })).toHaveTextContent('1 项');
  });
});
