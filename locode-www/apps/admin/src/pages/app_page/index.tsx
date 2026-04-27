import {
  DeleteOutlined,
  ExperimentOutlined,
  InstagramOutlined,
  RestOutlined,
  SendOutlined,
  SettingOutlined,
} from '@ant-design/icons';
import * as Icons from '@ant-design/icons';
import { Image, Menu, Popconfirm, message } from 'antd';
import { useEffect, useMemo, useState, type ComponentType } from 'react';
import { Outlet, useLocation, useNavigate, useParams } from 'react-router-dom';
import { fileApi, moduleApi } from '@/api';
import { useStore } from '@/store';
import { buildTree, getImgUrl } from '@/utils';
import SetModule from './develop/operation/SetModule';
import './style.less';
import Toolbar from './toolbar';
import type { AppPageMenuItems, ModuleRow } from './types';

export default function AppPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { applicationId = '' } = useParams();
  const appInfo = useStore((state) => state.appInfo);
  const [modules, setModules] = useState<AppPageMenuItems>([]);

  const selectedKey = useMemo(() => {
    if (location.pathname.endsWith('/design')) return 'design';
    if (location.pathname.endsWith('/setting')) return 'setting';
    if (location.pathname.endsWith('/recycle')) return 'recycle';
    if (location.pathname.endsWith('/develop')) {
      const moduleId = new URLSearchParams(location.search).get('moduleId');
      return moduleId || 'develop';
    }
    return 'design';
  }, [location.pathname, location.search]);

  const selectRoute = (key: string): void => {
    if (['design', 'develop', 'setting', 'recycle'].includes(key)) {
      navigate(`/app/${applicationId}/${key}`);
      return;
    }
    navigate(`/app/${applicationId}/develop?moduleId=${key}`);
  };

  const selectParent = (key: string, event?: { stopPropagation?: () => void }): void => {
    event?.stopPropagation?.();
    selectRoute(key);
  };

  const toMenuItems = (nodes: ModuleRow[]): AppPageMenuItems =>
    nodes.map((node) => ({
      key: String(node.key ?? ''),
      icon: node.icon,
      label: node.label,
      ...(node.onTitleClick ? { onTitleClick: node.onTitleClick } : {}),
      ...(node.children?.length ? { children: toMenuItems(node.children) } : {}),
    })) as AppPageMenuItems;

  const renderNode = (nodes: ModuleRow[] = []): AppPageMenuItems => {
    const sorted = nodes.reduce<ModuleRow[]>((array, item) => {
      if (['A', 'C'].includes(String(item.moduleType ?? ''))) {
        array.unshift(item);
      } else {
        array.push(item);
      }
      return array;
    }, []);

    const parentNodeIds = new Set(sorted.map((item) => item.preModuleId).filter(Boolean));
    const tree = buildTree(sorted, {
      key: 'moduleId',
      parentKey: 'preModuleId',
      cb: (node) => {
        const isLeafNode = !parentNodeIds.has(node.moduleId);
        node.key = String(node.moduleId ?? '');
        if (!isLeafNode) {
          node.onTitleClick = ({
            domEvent,
          }: Parameters<NonNullable<ModuleRow['onTitleClick']>>[0]) =>
            selectParent(String(node.moduleId ?? ''), domEvent);
        }
        if (node.moduleType === 'A' || node.moduleType === 'C') {
          node.icon =
            node.moduleType === 'A' ? (
              <SendOutlined className="orange" />
            ) : (
              <InstagramOutlined className="orange" />
            );
          node.label = (
            <div className="develop_module orange">
              <label>{String(node.moduleName ?? '')}</label>
            </div>
          );
        } else {
          const iconUri = String(node.iconUri ?? '');
          const Icon = iconUri
            ? (Icons as unknown as Record<string, ComponentType<Record<string, unknown>>>)[iconUri]
            : null;
          node.icon = Icon ? <Icon /> : null;
          node.label = (
            <div
              className="develop_module sub_mod"
              onClick={(event) => {
                if (!isLeafNode) selectParent(String(node.moduleId ?? ''), event);
              }}
            >
              <label>{String(node.moduleName ?? '')}</label>
              <SetModule row={node} onOk={() => void reload()} />
              {isLeafNode ? (
                <Popconfirm
                  title={`删除（${String(node.moduleName ?? '')}）？`}
                  placement="right"
                  onConfirm={() => void remove(node)}
                >
                  <DeleteOutlined className="red" onClick={(event) => event.stopPropagation()} />
                </Popconfirm>
              ) : null}
            </div>
          );
        }
      },
    }) as ModuleRow[];

    return toMenuItems(tree);
  };

  const reload = async (): Promise<void> => {
    if (!applicationId) return;
    const response = await moduleApi.list(applicationId);
    const payload = response?.data as
      | { code?: number; data?: ModuleRow[]; message?: string }
      | undefined;
    if (payload?.code === 0) {
      setModules(renderNode(payload.data ?? []));
    } else {
      message.error(payload?.message || '模块加载失败');
    }
  };

  const remove = async (row: ModuleRow): Promise<void> => {
    const response = await moduleApi.remove(String(row.moduleId ?? ''));
    const payload = response?.data as { code?: number; message?: string } | undefined;
    if (payload?.code === 0) {
      message.success('删除成功');
      await reload();
    } else {
      message.error(payload?.message || '删除失败');
    }
  };

  useEffect(() => {
    void reload();
  }, [applicationId]);

  const logoFileId = String(appInfo.logoFileId ?? '');
  const logoSrc = logoFileId ? fileApi.preview(logoFileId) : getImgUrl('centit_icon.png');
  const items: AppPageMenuItems = [
    { key: 'design', icon: <ExperimentOutlined />, label: '应用设计' },
    {
      key: 'develop',
      onTitleClick: ({ domEvent }) => selectParent('develop', domEvent),
      icon: <Image preview={false} src={logoSrc} fallback={getImgUrl('centit_icon.png')} />,
      label: (
        <div className="develop_module" onClick={(event) => selectParent('develop', event)}>
          <label>{String(appInfo.appName ?? '') || '应用开发'}</label>
          <SetModule row={{ preModuleId: applicationId }} onOk={() => void reload()} />
        </div>
      ),
      children: modules,
    },
    { key: 'setting', icon: <SettingOutlined />, label: '应用设置' },
    { key: 'recycle', icon: <RestOutlined />, label: '回收站' },
  ];

  return (
    <div className="app_page">
      <Menu
        items={items}
        mode="inline"
        inlineIndent={10}
        openKeys={['develop']}
        selectedKeys={[selectedKey]}
        onSelect={({ key }) => selectRoute(String(key))}
      />
      <Outlet />
      <Toolbar />
    </div>
  );
}
