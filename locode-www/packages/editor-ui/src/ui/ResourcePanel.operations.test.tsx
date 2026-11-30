import React from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ResourcePanel } from './ResourcePanel';
function createFileServer() {
  const rows: Record<string, unknown>[] = [
    { folderId: 'assets', parentFolder: 'root', folderName: 'static' },
    { folderId: 'project', parentFolder: 'root', folderName: '项目文档' },
    { folderId: 'holding', parentFolder: 'root', folderName: '暂存区' },
    { fileId: 'data', folderId: 'root', fileName: '测量结果.csv', fileSize: 1024 },
    { fileId: 'avatar-root', folderId: 'root', fileName: 'avatar.jpg', fileSize: 128 },
    { fileId: 'dashboard', folderId: 'assets', fileName: 'dashboard.png', fileSize: 256 },
    { fileId: 'avatar', folderId: 'assets', fileName: 'avatar.jpg', fileSize: 128 },
  ];
  let nextId = 0;
  const execute = vi.fn(async (command: string, payload?: unknown): Promise<unknown> => {
    const args = (payload ?? {}) as Record<string, unknown>;
    switch (command) {
      case 'locode.projectFiles.loadLibrary':
        return { folderId: 'root', libraryId: 'root', libraryName: '测试文件库' };
      case 'locode.projectFiles.listFolder': {
        const folderId = args.folderId ?? 'root';
        return rows
          .filter((row) => (row.fileId ? row.folderId : row.parentFolder) === folderId)
          .map((row) => ({ ...row }));
      }
      case 'locode.projectFiles.createFolder': {
        const row = {
          folderId: `created-${++nextId}`,
          parentFolder: args.parentFolderId ?? 'root',
          folderName: args.name,
          readPower: args.readPower,
          writePower: args.writePower,
        };
        rows.push(row);
        return row;
      }
      case 'locode.projectFiles.renameFile':
      case 'locode.projectFiles.updateFolder': {
        const row = rows.find((item) => (item.fileId ?? item.folderId) === args.id);
        if (!row) throw new Error('资源不存在');
        row[row.fileId ? 'fileName' : 'folderName'] = args.name;
        if (!row.fileId) {
          row.readPower = args.readPower;
          row.writePower = args.writePower;
        }
        return { ...row };
      }
      case 'locode.projectFiles.moveFile': {
        const row = rows.find((item) => item.fileId === args.id);
        if (!row) throw new Error('文件不存在');
        row.folderId = args.folderId;
        return { ...row };
      }
      case 'locode.projectFiles.removeFile':
      case 'locode.projectFiles.removeFolder': {
        const index = rows.findIndex((row) => (row.fileId ?? row.folderId) === args.id);
        if (index < 0) throw new Error('资源不存在');
        rows.splice(index, 1);
        return undefined;
      }
      case 'locode.projectFiles.upload': {
        const file = args.file as File;
        const row = {
          fileId: `uploaded-${++nextId}`,
          folderId: args.folderId ?? 'root',
          fileName: file.name,
          fileSize: file.size,
        };
        rows.push(row);
        return row;
      }
      case 'locode.projectFiles.downloadUrl':
        return 'https://files.example.test/download/data';
      case 'locode.projectFiles.detail':
        return rows.find((row) => row.fileId === args.id);
      default:
        throw new Error(`Unexpected resource command: ${command}`);
    }
  });
  return { execute, rows };
}

async function renderFileSystem(host = createFileServer()) {
  render(<ResourcePanel resourceCommandExecutor={host.execute} />);
  await resourceContent().findByText('测量结果.csv');
  await waitFor(() => expect(screen.getByRole('button', { name: '新建文件夹' })).toBeEnabled());
  return host;
}
function resourceContent() {
  return within(screen.getByRole('main'));
}

function openResourceMenu(name: string) {
  fireEvent.contextMenu(resourceContent().getByText(name));
}

describe('文件服务器文件系统操作', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });
  it('打包当前目录只请求最新文件并保存 ZIP 文件名', async () => {
    const host = await renderFileSystem();
    fireEvent.click(resourceContent().getByText('static'));
    await resourceContent().findByText('dashboard.png');
    let saved: HTMLAnchorElement | undefined;
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      saved = this;
    });
    fireEvent.click(screen.getByRole('button', { name: '打包下载' }));
    await waitFor(() => expect(saved?.download).toBe('static.zip'));
    expect(host.execute).toHaveBeenCalledWith('locode.projectFiles.downloadUrl', {
      id: 'assets',
      kind: 'folder',
      latestOnly: true,
    });
    expect(saved?.href).toBe('https://files.example.test/download/data');
  });

  it('ZIP 批量上传使用当前目录身份并在完成后刷新', async () => {
    const host = createFileServer();
    const original = host.execute.getMockImplementation()!;
    host.execute.mockImplementation(async (command, payload) => {
      if (command === 'locode.projectFiles.uploadZip') {
        host.rows.push({ fileId: 'zip-entry', folderId: 'assets', fileName: 'imported.txt' });
        return { folderId: 'assets', importedFileCount: 1, createdFolderCount: 0 };
      }
      return original(command, payload);
    });
    await renderFileSystem(host);
    fireEvent.click(resourceContent().getByText('static'));
    await resourceContent().findByText('dashboard.png');
    const file = new File(['zip contents'], 'bundle.zip', { type: 'application/zip' });
    fireEvent.change(screen.getByLabelText('批量上传 ZIP 文件输入'), { target: { files: [file] } });
    expect(await resourceContent().findByText('imported.txt')).toBeInTheDocument();
    expect(host.execute).toHaveBeenCalledWith('locode.projectFiles.uploadZip', {
      file,
      folderId: 'assets',
    });
  });

  it('ZIP 批量上传失败保留当前目录并显示失败原因', async () => {
    const host = createFileServer();
    const original = host.execute.getMockImplementation()!;
    host.execute.mockImplementation(async (command, payload) => {
      if (command === 'locode.projectFiles.uploadZip') throw new Error('没有写入权限');
      return original(command, payload);
    });
    await renderFileSystem(host);
    fireEvent.change(screen.getByLabelText('批量上传 ZIP 文件输入'), {
      target: { files: [new File(['zip'], 'bundle.zip')] },
    });
    expect(await screen.findByText('没有写入权限')).toBeInTheDocument();
    expect(resourceContent().getByText('测量结果.csv')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '批量上传（ZIP）' })).toBeEnabled();
  });
  it('文件系统加载后台资源并支持切换列表', async () => {
    const host = await renderFileSystem();
    expect(screen.getByRole('button', { name: '上传文件' })).toBeInTheDocument();
    expect(host.execute).toHaveBeenCalledWith('locode.projectFiles.loadLibrary');
    expect(host.execute).toHaveBeenCalledWith('locode.projectFiles.listFolder', {
      folderId: 'root',
    });
    fireEvent.click(screen.getByLabelText('列表视图'));
    expect(screen.getByRole('navigation', { name: '当前目录路径' })).toHaveTextContent('根目录');
    expect(screen.getByText('类型')).toBeInTheDocument();
    expect(resourceContent().getByText('测量结果.csv')).toBeInTheDocument();
  });

  it('文件系统支持点击文件夹进入和返回', async () => {
    const host = await renderFileSystem();
    fireEvent.click(resourceContent().getByText('static'));
    expect(await resourceContent().findByText('dashboard.png')).toBeInTheDocument();
    expect(resourceContent().getByText('avatar.jpg')).toBeInTheDocument();
    expect(resourceContent().queryByText('测量结果.csv')).not.toBeInTheDocument();
    expect(host.execute).toHaveBeenCalledWith('locode.projectFiles.listFolder', {
      folderId: 'assets',
    });
    fireEvent.click(screen.getByRole('button', { name: '返回根目录' }));
    expect(await resourceContent().findByText('测量结果.csv')).toBeInTheDocument();
    expect(resourceContent().queryByText('dashboard.png')).not.toBeInTheDocument();
  });

  it('文件系统支持新建文件夹并从后台刷新', async () => {
    const host = await renderFileSystem();
    fireEvent.click(screen.getByRole('button', { name: '新建文件夹' }));
    fireEvent.change(screen.getByLabelText('文件夹名称'), { target: { value: '交付材料' } });
    fireEvent.click(screen.getByRole('button', { name: '确认' }));
    expect(await resourceContent().findByText('交付材料')).toBeInTheDocument();
    expect(host.execute).toHaveBeenCalledWith(
      'locode.projectFiles.createFolder',
      expect.objectContaining({ name: '交付材料' }),
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('文件系统支持在当前文件夹中新建子文件夹', async () => {
    const host = await renderFileSystem();
    fireEvent.click(resourceContent().getByText('static'));
    await resourceContent().findByText('dashboard.png');
    fireEvent.click(screen.getByRole('button', { name: '新建文件夹' }));
    fireEvent.change(screen.getByLabelText('文件夹名称'), { target: { value: '子素材' } });
    fireEvent.click(screen.getByRole('button', { name: '确认' }));
    expect(await resourceContent().findByText('子素材')).toBeInTheDocument();
    expect(host.execute).toHaveBeenCalledWith('locode.projectFiles.createFolder', {
      name: '子素材',
      parentFolderId: 'assets',
      readPower: 'T',
      writePower: 'W',
    });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: '返回根目录' }));
    await resourceContent().findByText('测量结果.csv');
    expect(resourceContent().queryByText('子素材')).not.toBeInTheDocument();
    fireEvent.click(resourceContent().getByText('static'));
    expect(await resourceContent().findByText('子素材')).toBeInTheDocument();
  });

  it('文件系统通过后台上传文件并刷新', async () => {
    const host = await renderFileSystem();
    const file = new File(['hello'], '资料.txt', { type: 'text/plain' });
    fireEvent.change(screen.getByLabelText('上传文件输入'), { target: { files: [file] } });
    expect(await resourceContent().findByText('资料.txt')).toBeInTheDocument();
    expect(host.execute).toHaveBeenCalledWith('locode.projectFiles.upload', {
      file,
      folderId: 'root',
      folderPath: '',
    });
  });

  it('文件系统在普通暂存目录中上传与新建文件夹', async () => {
    const host = await renderFileSystem();
    fireEvent.click(resourceContent().getByText('暂存区'));
    await waitFor(() =>
      expect(host.execute).toHaveBeenCalledWith('locode.projectFiles.listFolder', {
        folderId: 'holding',
      }),
    );
    await waitFor(() => expect(screen.getByRole('button', { name: '新建文件夹' })).toBeEnabled());
    expect(screen.getByRole('button', { name: '上传文件' })).toBeEnabled();
    fireEvent.click(screen.getByRole('button', { name: '新建文件夹' }));
    fireEvent.change(screen.getByLabelText('文件夹名称'), { target: { value: '暂存材料' } });
    fireEvent.click(screen.getByRole('button', { name: '确认' }));
    expect(await resourceContent().findByText('暂存材料')).toBeInTheDocument();
    expect(host.execute).toHaveBeenCalledWith('locode.projectFiles.createFolder', {
      name: '暂存材料',
      parentFolderId: 'holding',
      readPower: 'T',
      writePower: 'W',
    });
  });

  it('文件系统通过右键菜单下载文件', async () => {
    const host = await renderFileSystem();
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    openResourceMenu('测量结果.csv');
    expect(screen.getByRole('menuitem', { name: '下载' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('menuitem', { name: '下载' }));
    await waitFor(() =>
      expect(open).toHaveBeenCalledWith(
        'https://files.example.test/download/data',
        '_blank',
        'noopener,noreferrer',
      ),
    );
    expect(host.execute).toHaveBeenCalledWith(
      'locode.projectFiles.downloadUrl',
      expect.objectContaining({ id: 'data', kind: 'csv' }),
    );
  });

  it('文件系统支持修改文件名称并持久化到后台', async () => {
    const host = await renderFileSystem();
    openResourceMenu('测量结果.csv');
    fireEvent.click(screen.getByRole('menuitem', { name: '属性' }));
    fireEvent.change(screen.getByLabelText('文件名称'), { target: { value: '测量结果归档.csv' } });
    await waitFor(() => expect(screen.getByRole('button', { name: '保存' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: '保存' }));
    expect(await resourceContent().findByText('测量结果归档.csv')).toBeInTheDocument();
    expect(resourceContent().queryByText('测量结果.csv')).not.toBeInTheDocument();
    expect(host.execute).toHaveBeenCalledWith('locode.projectFiles.renameFile', {
      id: 'data',
      name: '测量结果归档.csv',
    });
  });

  it('文件系统支持移动文件到同库其他目录', async () => {
    const host = await renderFileSystem();
    openResourceMenu('测量结果.csv');
    fireEvent.click(screen.getByRole('menuitem', { name: '移动到' }));
    const dialog = await screen.findByRole('dialog', { name: '移动文件' });
    fireEvent.click(await within(dialog).findByRole('button', { name: '项目文档' }));
    await waitFor(() => expect(within(dialog).getByRole('button', { name: '移动' })).toBeEnabled());
    fireEvent.click(within(dialog).getByRole('button', { name: '移动' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(host.execute).toHaveBeenCalledWith('locode.projectFiles.moveFile', {
      id: 'data',
      folderId: 'project',
    });
    expect(resourceContent().queryByText('测量结果.csv')).not.toBeInTheDocument();
    fireEvent.click(resourceContent().getByText('项目文档'));
    expect(await resourceContent().findByText('测量结果.csv')).toBeInTheDocument();
  });

  it('文件系统确认后直接删除文件，不产生回收站记录', async () => {
    const host = await renderFileSystem();
    openResourceMenu('测量结果.csv');
    fireEvent.click(screen.getByRole('menuitem', { name: '删除' }));
    const dialog = screen.getByRole('dialog', { name: '删除资源' });
    expect(within(dialog).getByText(/无法恢复/)).toBeInTheDocument();
    expect(host.execute).not.toHaveBeenCalledWith(
      'locode.projectFiles.removeFile',
      expect.anything(),
    );
    fireEvent.click(within(dialog).getByRole('button', { name: '删除' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(resourceContent().queryByText('测量结果.csv')).not.toBeInTheDocument();
    expect(host.execute).toHaveBeenCalledWith('locode.projectFiles.removeFile', { id: 'data' });
    fireEvent.click(resourceContent().getByText('暂存区'));
    await waitFor(() =>
      expect(host.execute).toHaveBeenCalledWith('locode.projectFiles.listFolder', {
        folderId: 'holding',
      }),
    );
    expect(resourceContent().queryByText('测量结果.csv')).not.toBeInTheDocument();
    expect(host.rows.some((row) => row.fileId === 'data')).toBe(false);
  });

  it('文件系统删除目录前提示包含下级内容，取消不发送删除请求', async () => {
    const host = await renderFileSystem();
    openResourceMenu('static');
    fireEvent.click(screen.getByRole('menuitem', { name: '删除' }));
    const dialog = screen.getByRole('dialog', { name: '删除资源' });
    expect(within(dialog).getByText(/子文件夹和文件/)).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: '取消' }));
    expect(host.execute).not.toHaveBeenCalledWith(
      'locode.projectFiles.removeFolder',
      expect.anything(),
    );
    expect(resourceContent().getByText('static')).toBeInTheDocument();
    openResourceMenu('static');
    expect(screen.queryByRole('menuitem', { name: '移动到' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('menuitem', { name: '删除' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: '删除' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(host.execute).toHaveBeenCalledWith('locode.projectFiles.removeFolder', { id: 'assets' });
    expect(resourceContent().queryByText('static')).not.toBeInTheDocument();
  });

  it('文件系统移入普通暂存目录后可再移回根目录', async () => {
    const host = await renderFileSystem();
    openResourceMenu('测量结果.csv');
    fireEvent.click(screen.getByRole('menuitem', { name: '移动到' }));
    let dialog = await screen.findByRole('dialog', { name: '移动文件' });
    fireEvent.click(await within(dialog).findByRole('button', { name: '暂存区' }));
    await waitFor(() => expect(within(dialog).getByRole('button', { name: '移动' })).toBeEnabled());
    fireEvent.click(within(dialog).getByRole('button', { name: '移动' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    fireEvent.click(resourceContent().getByText('暂存区'));
    await resourceContent().findByText('测量结果.csv');
    openResourceMenu('测量结果.csv');
    fireEvent.click(screen.getByRole('menuitem', { name: '移动到' }));
    dialog = await screen.findByRole('dialog', { name: '移动文件' });
    await waitFor(() => expect(within(dialog).getByRole('button', { name: '移动' })).toBeEnabled());
    fireEvent.click(within(dialog).getByRole('button', { name: '移动' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(host.execute).toHaveBeenCalledWith('locode.projectFiles.moveFile', {
      id: 'data',
      folderId: 'holding',
    });
    expect(host.execute).toHaveBeenCalledWith('locode.projectFiles.moveFile', {
      id: 'data',
      folderId: 'root',
    });
    fireEvent.click(screen.getByRole('button', { name: '返回根目录' }));
    expect(await resourceContent().findByText('测量结果.csv')).toBeInTheDocument();
  });

  it.each([
    ['删除', 'locode.projectFiles.removeFile', 'delete'],
    ['属性', 'locode.projectFiles.renameFile', 'rename'],
    ['移动到', 'locode.projectFiles.moveFile', 'move'],
  ])('文件系统%s失败时保留原文件和对话框', async (action, command, kind) => {
    const host = await renderFileSystem();
    const implementation = host.execute.getMockImplementation()!;
    host.execute.mockImplementation(async (id, payload) => {
      if (id === command) throw new Error('没有写入权限');
      return implementation(id, payload);
    });
    openResourceMenu('测量结果.csv');
    fireEvent.click(screen.getByRole('menuitem', { name: action }));
    const dialog = await screen.findByRole('dialog');
    if (kind === 'rename') {
      fireEvent.change(within(dialog).getByLabelText('文件名称'), {
        target: { value: '改名.csv' },
      });
      await waitFor(() =>
        expect(within(dialog).getByRole('button', { name: '保存' })).toBeEnabled(),
      );
    }
    if (kind === 'move') {
      fireEvent.click(await within(dialog).findByRole('button', { name: '项目文档' }));
      await waitFor(() =>
        expect(within(dialog).getByRole('button', { name: '移动' })).toBeEnabled(),
      );
    }
    fireEvent.click(
      within(dialog).getByRole('button', {
        name: kind === 'delete' ? '删除' : kind === 'move' ? '移动' : '保存',
      }),
    );
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('没有写入权限');
    expect(resourceContent().getByText('测量结果.csv')).toBeInTheDocument();
    expect(host.rows.find((row) => row.fileId === 'data')).toMatchObject({
      folderId: 'root',
      fileName: '测量结果.csv',
    });
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('文件系统新建目录时向后台提交读取与写入权限', async () => {
    const host = await renderFileSystem();
    fireEvent.click(screen.getByRole('button', { name: '新建文件夹' }));
    const dialog = screen.getByRole('dialog', { name: '新建文件夹' });
    expect(within(dialog).getByLabelText('读取权限')).toHaveValue('T');
    expect(within(dialog).getByLabelText('写入权限')).toHaveValue('W');
    expect(
      within(dialog).getByLabelText('读取权限').querySelector('option[value="A"]'),
    ).not.toBeNull();
    expect(within(dialog).getByLabelText('写入权限').querySelector('option[value="A"]')).toBeNull();
    fireEvent.change(within(dialog).getByLabelText('文件夹名称'), {
      target: { value: '公开素材' },
    });
    fireEvent.change(within(dialog).getByLabelText('读取权限'), { target: { value: 'A' } });
    fireEvent.change(within(dialog).getByLabelText('写入权限'), { target: { value: 'W' } });
    fireEvent.click(within(dialog).getByRole('button', { name: '确认' }));
    await resourceContent().findByText('公开素材');
    expect(host.execute).toHaveBeenCalledWith('locode.projectFiles.createFolder', {
      name: '公开素材',
      parentFolderId: 'root',
      readPower: 'A',
      writePower: 'W',
    });
  });

  it('文件系统修改目录权限时保留后台权限码并刷新当前目录', async () => {
    const host = createFileServer();
    Object.assign(host.rows.find((row) => row.folderId === 'assets')!, {
      readPower: 'P',
      writePower: 'T',
    });
    await renderFileSystem(host);
    openResourceMenu('static');
    fireEvent.click(screen.getByRole('menuitem', { name: '属性' }));
    const dialog = screen.getByRole('dialog', { name: '文件夹属性' });
    expect(within(dialog).getByLabelText('读取权限')).toHaveValue('P');
    expect(within(dialog).getByLabelText('写入权限')).toHaveValue('T');
    fireEvent.change(within(dialog).getByLabelText('文件夹名称'), {
      target: { value: '团队素材' },
    });
    fireEvent.change(within(dialog).getByLabelText('读取权限'), { target: { value: 'W' } });
    fireEvent.click(within(dialog).getByRole('button', { name: '保存' }));
    await resourceContent().findByText('团队素材');
    expect(host.execute).toHaveBeenCalledWith('locode.projectFiles.updateFolder', {
      id: 'assets',
      name: '团队素材',
      readPower: 'W',
      writePower: 'T',
    });
    expect(host.rows.find((row) => row.folderId === 'assets')).toMatchObject({
      folderName: '团队素材',
      readPower: 'W',
      writePower: 'T',
    });
  });

  it('子目录属性展示实际基本信息并复制完整目录路径', async () => {
    const host = createFileServer();
    host.rows.push({
      folderId: 'nested',
      parentFolder: 'assets',
      folderName: ' 产品 素材 ',
      createTime: '2026-10-01 08:00:00',
      lastUpdateTime: '2026-10-04 09:00:00',
      creator: 'developer',
      readPower: 'U',
      writePower: 'O',
    });
    const writeText = vi.fn().mockResolvedValue(undefined);
    const testNavigator = Object.create(navigator);
    Object.defineProperty(testNavigator, 'clipboard', { value: { writeText } });
    vi.stubGlobal('navigator', testNavigator);
    await renderFileSystem(host);
    fireEvent.click(resourceContent().getByText('static'));
    await resourceContent().findByText('产品 素材');
    openResourceMenu('产品 素材');
    fireEvent.click(screen.getByRole('menuitem', { name: '属性' }));
    const dialog = screen.getByRole('dialog', { name: '文件夹属性' });
    expect(within(dialog).getByText('nested')).toBeInTheDocument();
    expect(within(dialog).getByText('2026-10-01 08:00:00')).toBeInTheDocument();
    expect(within(dialog).getByText('2026-10-04 09:00:00')).toBeInTheDocument();
    expect(within(dialog).getByText('developer')).toBeInTheDocument();
    expect(within(dialog).getByLabelText('文件夹名称')).toHaveValue(' 产品 素材 ');
    expect(within(dialog).getByLabelText('读取权限')).toHaveValue('U');
    expect(within(dialog).getByLabelText('写入权限')).toHaveValue('O');
    fireEvent.click(within(dialog).getByRole('button', { name: '复制路径' }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith('/static/ 产品 素材 '));
    expect(host.execute).not.toHaveBeenCalledWith('locode.projectFiles.detail', expect.anything());
    fireEvent.change(within(dialog).getByLabelText('写入权限'), { target: { value: 'W' } });
    fireEvent.click(within(dialog).getByRole('button', { name: '保存' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(host.execute).toHaveBeenCalledWith('locode.projectFiles.updateFolder', {
      id: 'nested',
      name: ' 产品 素材 ',
      readPower: 'U',
      writePower: 'W',
    });
  });

  it('文件属性展示路径、真实 ID 和最近更新信息', async () => {
    const host = createFileServer();
    Object.assign(host.rows.find((row) => row.fileId === 'dashboard')!, {
      lastUpdateTime: '2026-10-03 10:00:00',
      lastUpdator: 'developer',
    });
    await renderFileSystem(host);
    fireEvent.click(resourceContent().getByText('static'));
    await resourceContent().findByText('dashboard.png');
    openResourceMenu('dashboard.png');
    fireEvent.click(screen.getByRole('menuitem', { name: '属性' }));
    const dialog = screen.getByRole('dialog', { name: '文件属性' });
    await waitFor(() => expect(within(dialog).getByRole('button', { name: '保存' })).toBeEnabled());
    expect(within(dialog).getByText('/static/dashboard.png')).toBeInTheDocument();
    expect(within(dialog).getByText('dashboard')).toBeInTheDocument();
    expect(within(dialog).getByText('更新时间').nextElementSibling).toHaveTextContent(
      '2026-10-03 10:00:00',
    );
    expect(within(dialog).getByText('更新人').nextElementSibling).toHaveTextContent('developer');
    expect(within(dialog).queryByText('创建人')).toBeNull();
    expect(host.execute).toHaveBeenCalledWith('locode.projectFiles.detail', { id: 'dashboard' });
  });

  it('某个版本在属性中改名只更新其 ID，其他同名版本保留', async () => {
    const host = createFileServer();
    host.rows.push(
      { fileId: 'contract-old', fileName: '合同.pdf', folderId: 'root' },
      {
        fileId: 'contract-new',
        fileName: '合同.pdf',
        folderId: 'root',
        lastUpdateTime: '2026-10-04',
      },
    );
    await renderFileSystem(host);
    openResourceMenu('合同.pdf');
    fireEvent.click(screen.getByRole('menuitem', { name: '属性' }));
    const versions = screen.getByRole('dialog', { name: '合同.pdf 的属性' });
    expect(within(versions).getByText('/合同.pdf')).toBeInTheDocument();
    const oldVersion = within(versions).getByRole('group', { name: '版本 contract-old' });
    expect(within(oldVersion).getByText('更新时间：—')).toBeInTheDocument();
    fireEvent.click(within(oldVersion).getByRole('button', { name: '属性' }));
    const properties = screen.getByRole('dialog', { name: '文件属性' });
    await waitFor(() =>
      expect(within(properties).getByRole('button', { name: '保存' })).toBeEnabled(),
    );
    fireEvent.change(within(properties).getByLabelText('文件名称'), {
      target: { value: '合同草稿.pdf' },
    });
    fireEvent.click(within(properties).getByRole('button', { name: '保存' }));
    await resourceContent().findByText('合同草稿.pdf');
    expect(host.execute).toHaveBeenCalledWith('locode.projectFiles.renameFile', {
      id: 'contract-old',
      name: '合同草稿.pdf',
    });
    expect(host.rows.find((row) => row.fileId === 'contract-new')).toMatchObject({
      fileName: '合同.pdf',
    });
    expect(resourceContent().getByText('合同.pdf')).toBeInTheDocument();
  });

  it('文件系统删除指定版本后保留其余版本并回退到剩余最新版本', async () => {
    const host = createFileServer();
    host.rows.push(
      {
        fileId: 'old',
        fileName: '合同.pdf',
        folderId: 'root',
        lastUpdateTime: '2026-10-01 09:00:00',
      },
      {
        fileId: 'middle',
        fileName: '合同.pdf',
        folderId: 'root',
        lastUpdateTime: '2026-10-02 09:00:00',
      },
      {
        fileId: 'latest',
        fileName: '合同.pdf',
        folderId: 'root',
        lastUpdateTime: '2026-10-03 09:00:00',
      },
    );
    await renderFileSystem(host);
    expect(resourceContent().getAllByText('合同.pdf')).toHaveLength(1);
    fireEvent.click(resourceContent().getByRole('button', { name: '查看版本：合同.pdf' }));
    const versions = await screen.findByRole('dialog', { name: '合同.pdf 的属性' });
    fireEvent.click(
      within(within(versions).getByRole('group', { name: '版本 latest' })).getByRole('button', {
        name: '删除',
      }),
    );
    const deletion = await screen.findByRole('dialog', { name: '删除资源' });
    expect(within(deletion).getByText(/只删除此版本/)).toBeInTheDocument();
    expect(within(deletion).getByText(/latest/)).toBeInTheDocument();
    fireEvent.click(within(deletion).getByRole('button', { name: '删除' }));
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: '删除资源' })).not.toBeInTheDocument(),
    );
    expect(host.execute).toHaveBeenCalledWith('locode.projectFiles.removeFile', { id: 'latest' });
    expect(resourceContent().getByText('2 个版本')).toBeInTheDocument();
    expect(host.rows.filter((row) => row.fileName === '合同.pdf').map((row) => row.fileId)).toEqual(
      ['old', 'middle'],
    );
    vi.spyOn(window, 'open').mockReturnValue(null);
    openResourceMenu('合同.pdf');
    fireEvent.click(screen.getByRole('menuitem', { name: '下载最新版本' }));
    await waitFor(() =>
      expect(host.execute).toHaveBeenCalledWith(
        'locode.projectFiles.downloadUrl',
        expect.objectContaining({ id: 'middle' }),
      ),
    );
  });

  it('文件系统删除请求完成前禁用重复提交', async () => {
    const host = await renderFileSystem();
    const implementation = host.execute.getMockImplementation()!;
    let finishDelete!: () => void;
    const pendingDelete = new Promise<void>((resolve) => {
      finishDelete = resolve;
    });
    host.execute.mockImplementation(async (command, payload) => {
      if (command === 'locode.projectFiles.removeFile') await pendingDelete;
      return implementation(command, payload);
    });
    openResourceMenu('测量结果.csv');
    fireEvent.click(screen.getByRole('menuitem', { name: '删除' }));
    const dialog = screen.getByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: '删除' }));
    expect(within(dialog).getByRole('button', { name: '处理中...' })).toBeDisabled();
    expect(within(dialog).getByRole('button', { name: '取消' })).toBeDisabled();
    fireEvent.click(within(dialog).getByRole('button', { name: '处理中...' }));
    expect(
      host.execute.mock.calls.filter(([id]) => id === 'locode.projectFiles.removeFile'),
    ).toHaveLength(1);
    expect(resourceContent().getByText('测量结果.csv')).toBeInTheDocument();
    await act(async () => {
      finishDelete();
    });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(resourceContent().queryByText('测量结果.csv')).not.toBeInTheDocument();
  });

  it('文件系统目标目录加载失败时禁止提交移动', async () => {
    const host = await renderFileSystem();
    const implementation = host.execute.getMockImplementation()!;
    host.execute.mockImplementation(async (command, payload) => {
      if (command === 'locode.projectFiles.listFolder') throw new Error('目录读取失败');
      return implementation(command, payload);
    });
    openResourceMenu('测量结果.csv');
    fireEvent.click(screen.getByRole('menuitem', { name: '移动到' }));
    const dialog = await screen.findByRole('dialog', { name: '移动文件' });
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('目录读取失败');
    expect(within(dialog).getByRole('button', { name: '移动' })).toBeDisabled();
    expect(host.execute).not.toHaveBeenCalledWith(
      'locode.projectFiles.moveFile',
      expect.anything(),
    );
    expect(resourceContent().getByText('测量结果.csv')).toBeInTheDocument();
  });
});
