import { DeleteOutlined } from '@ant-design/icons';
import { Button, Drawer, Input, Popconfirm, Spin, Tree, message } from 'antd';
import { forwardRef, useImperativeHandle, useMemo, useState } from 'react';
import { helpApi } from '@/api';
import { Empty } from '@/components';
import { useStore } from '@/store';
import { buildTree, searchTree } from '@/utils';
import type { HelpNode, ToolbarPanelRef } from '../types';
import SetHelp from './operation/SetHelp';

const Help = forwardRef<ToolbarPanelRef>(function Help(_, ref) {
  const appInfo = useStore((state) => state.appInfo);
  const [visible, setVisible] = useState(false);
  const [menuLoading, setMenuLoading] = useState(false);
  const [loadingDoc, setLoadingDoc] = useState(false);
  const [saving, setSaving] = useState(false);
  const [params, setParams] = useState('');
  const [data, setData] = useState<HelpNode[]>([]);
  const [selected, setSelected] = useState<HelpNode>({});
  const [expandKeys, setExpandKeys] = useState<React.Key[]>([]);
  const [docFile, setDocFile] = useState('');

  const tree = useMemo(
    () => searchTree(data, params, { keys: ['docTitle', 'docId'] }) as HelpNode[],
    [data, params],
  );

  const select = async (node: HelpNode): Promise<void> => {
    if (!node.docId) return;
    setLoadingDoc(true);
    const response = await helpApi.get(String(node.docId));
    const payload = response?.data as { code?: number; data?: HelpNode } | undefined;
    if (payload?.code === 0 && payload.data) {
      setSelected(payload.data);
      setDocFile(String(payload.data.docFile ?? ''));
    }
    setLoadingDoc(false);
  };

  const reload = async (): Promise<void> => {
    setMenuLoading(true);
    setData([]);
    setSelected({});
    setExpandKeys([]);
    const response = await helpApi.tree(String(appInfo.applicationId ?? ''));
    const payload = response?.data as { code?: number; data?: HelpNode[] } | undefined;
    if (payload?.code === 0 && payload.data?.length) {
      const nextTree = buildTree(payload.data, { key: 'docId', parentKey: 'parentDocId' });
      setData(nextTree);
      setExpandKeys([String(nextTree[0]?.docId ?? '')]);
      await select(nextTree[0]);
    } else {
      setDocFile('');
    }
    setMenuLoading(false);
  };

  const remove = async (node: HelpNode): Promise<void> => {
    const response = await helpApi.remove(String(node.docId ?? ''));
    const payload = response?.data as { code?: number; message?: string } | undefined;
    if (payload?.code === 0) {
      message.success('删除成功');
      await reload();
    }
  };

  const save = async (): Promise<void> => {
    if (!selected.docId) return;
    setSaving(true);
    const response = await helpApi.setContent({
      docId: selected.docId,
      docFile,
    });
    const payload = response?.data as { code?: number; message?: string } | undefined;
    if (payload?.code === 0) {
      message.success('保存成功');
    }
    setSaving(false);
  };

  const open = (): void => {
    setVisible(true);
    void reload();
  };

  useImperativeHandle(ref, () => ({ open }));

  return (
    <Drawer
      title={String(appInfo.appName ?? '') || '帮助文档'}
      placement="right"
      size={1200}
      closable={false}
      styles={{ mask: { background: 'transparent' } }}
      className="app_toolbar_drawer help_drawer"
      open={visible}
      onClose={() => setVisible(false)}
    >
      <div className="help_panel">
        <div className="left">
          <div className="operate">
            <Input
              allowClear
              placeholder="请输入标题或ID"
              value={params}
              onChange={(event) => setParams(event.target.value)}
            />
            <SetHelp parent={selected} treeData={data} onOk={() => void reload()} />
            <Button type="primary" loading={saving} onClick={() => void save()}>
              保存
            </Button>
          </div>
          {menuLoading ? (
            <Spin className="center" />
          ) : tree.length ? (
            <Tree
              blockNode
              autoExpandParent
              treeData={tree as any[]}
              selectedKeys={selected.docId ? [selected.docId] : []}
              expandedKeys={expandKeys}
              fieldNames={{ key: 'docId', title: 'docTitle' }}
              onExpand={(keys) => setExpandKeys(keys)}
              onSelect={(_, { node }) => void select(node as unknown as HelpNode)}
              titleRender={(node) => (
                <span className="help_tree_title">
                  <span>{String((node as unknown as HelpNode).docTitle ?? '')}</span>
                  <SetHelp
                    row={node as unknown as HelpNode}
                    treeData={data}
                    onOk={() => void reload()}
                  />
                  {Array.isArray((node as unknown as HelpNode).children) &&
                  (node as unknown as HelpNode).children?.length ? null : (
                    <Popconfirm
                      title={`删除（${String((node as unknown as HelpNode).docTitle ?? '')}）？`}
                      placement="right"
                      onConfirm={() => void remove(node as unknown as HelpNode)}
                    >
                      <DeleteOutlined
                        className="red"
                        onClick={(event) => event.stopPropagation()}
                      />
                    </Popconfirm>
                  )}
                </span>
              )}
            />
          ) : (
            <Empty className="center" />
          )}
        </div>
        <div className="right">
          {loadingDoc ? (
            <Spin className="center" />
          ) : (
            <Input.TextArea
              className="editor"
              value={docFile}
              autoSize={false}
              onChange={(event) => setDocFile(event.target.value)}
            />
          )}
        </div>
      </div>
    </Drawer>
  );
});

export default Help;
