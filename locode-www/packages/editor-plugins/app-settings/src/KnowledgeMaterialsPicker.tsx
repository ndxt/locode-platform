import { Alert, Empty, Modal, Spin, Tree, type TreeDataNode } from 'antd';
import { Folder, FolderOpen } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { PluginFSTreeNode, PluginFileSystemService } from '@shenbi/editor-plugin-api';
import { getFileColor, getFileIcon } from '@shenbi/editor-plugin-files';
import { i18n } from './i18n';
import { submissionText as t } from './specialty-submission';

const materialTypes = new Set(['requirement', 'ontology', 'tableDesign']);

export function projectMaterialTree(nodes: PluginFSTreeNode[]): TreeDataNode[] {
  return nodes.flatMap((node): TreeDataNode[] => {
    if (node.type === 'directory') {
      const children = projectMaterialTree(node.children ?? []);
      return children.length ? [{ key: node.id, title: node.name, children }] : [];
    }
    if (!materialTypes.has(node.docType ?? '')) return [];
    const Icon = getFileIcon(node.docType);
    const typeLabel = i18n.t(`kinds.${node.docType}`, { ns: 'pluginAppSettings' });
    const icon = (
      <Icon size={16} color={getFileColor(node.docType)} role="img" aria-label={typeLabel}>
        <title>{typeLabel}</title>
      </Icon>
    );
    return [{ key: node.path, title: node.name, isLeaf: true, icon }];
  });
}

export function KnowledgeMaterialsPicker({
  filesystem,
  onAdd,
  onClose,
}: {
  filesystem: PluginFileSystemService | undefined;
  onAdd: (paths: string[]) => Promise<void>;
  onClose: () => void;
}) {
  const [tree, setTree] = useState<TreeDataNode[]>();
  const [paths, setPaths] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    let open = true;
    const load = async () => {
      if (!filesystem?.listTree) throw new Error(t('materialLoadFailed'));
      const nodes = await filesystem.listTree();
      if (open) setTree(projectMaterialTree(nodes));
    };
    void load().catch((err: unknown) => {
      if (open) setError(err instanceof Error ? err.message : t('materialLoadFailed'));
    });
    return () => {
      open = false;
    };
  }, [filesystem]);

  const add = async () => {
    setSaving(true);
    setError('');
    try {
      await onAdd(paths);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('agentUnavailable'));
    } finally {
      setSaving(false);
    }
  };
  return (
    <Modal
      open
      title={t('addMaterials')}
      okText={t('addFiles')}
      cancelText={t('cancel')}
      okButtonProps={{ disabled: paths.length === 0 }}
      confirmLoading={saving}
      onOk={add}
      onCancel={onClose}
    >
      {error && <Alert title={error} type="error" showIcon />}
      {!tree && !error && <Spin />}
      {tree?.length === 0 && <Empty description={t('noMaterials')} />}
      {!!tree?.length && (
        <div className="pk-picker-tree">
          <Tree<TreeDataNode>
            checkable
            showIcon
            icon={({ expanded }) => {
              const Icon = expanded ? FolderOpen : Folder;
              return <Icon size={16} color={expanded ? '#dcb67a' : '#e8c17a'} aria-hidden />;
            }}
            defaultExpandAll
            selectable={false}
            treeData={[{ key: 'workspace-root', title: 'workspace', children: tree }]}
            onCheck={(_, info) =>
              setPaths(
                info.checkedNodes.filter((node) => node.isLeaf).map((node) => String(node.key)),
              )
            }
          />
        </div>
      )}
    </Modal>
  );
}
