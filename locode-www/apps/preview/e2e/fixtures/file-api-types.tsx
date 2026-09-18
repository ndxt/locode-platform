import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { FileExplorer } from '../../../../packages/editor-plugins/files/src/FileExplorer';
import type { FSTreeNode } from '@shenbi/editor-core';
import '../../../../packages/editor-ui/src/styles/editor-ui.css';

const entries = [
  ['G', '查询库存清单'],
  ['P', '新增出库申请'],
  ['U', '更新入库信息'],
  ['D', '删除草稿记录'],
  ['T', '每日库存盘点'],
  ['S', '库存校验子模块'],
  ['M', '接收库存变更消息'],
  ['', '未识别类型的接口'],
];
const tree: FSTreeNode[] = [
  {
    id: 'apis',
    name: '库存管理接口',
    type: 'directory',
    path: '/apis',
    children: entries.map(([code, name], index) => ({
      id: String(index),
      name: name!,
      type: 'file',
      fileType: 'api',
      apiTaskType: code,
      path: `/apis/${index}.api.json`,
    })),
  },
];
function Fixture() {
  const [active, setActive] = useState('0');
  const noop = () => {};
  return (
    <div
      data-active-file={active}
      style={{
        width: 320,
        height: 310,
        background: 'var(--bg-sidebar)',
        color: 'var(--text-primary)',
        fontFamily: 'Segoe UI, Microsoft YaHei, sans-serif',
      }}
    >
      <div style={{ padding: '12px 16px', fontSize: 12, fontWeight: 600 }}>文件</div>
      <FileExplorer
        tree={tree}
        activeFileId={active}
        initialExpandedIds={['apis']}
        dirtyFileIds={new Set()}
        onOpenFile={setActive}
        onSelectFile={setActive}
        onCreateFile={noop}
        onCreateDirectory={noop}
        onDeleteNode={noop}
        onRenameNode={noop}
        onRefresh={noop}
      />
    </div>
  );
}
createRoot(document.getElementById('root')!).render(<Fixture />);
