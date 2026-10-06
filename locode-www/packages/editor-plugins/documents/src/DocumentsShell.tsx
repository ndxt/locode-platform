import { useDisplayMessageState } from '@shenbi/i18n';
import { createDisplayError } from '@shenbi/i18n/core';
import { i18n } from './i18n';
import { useCurrentLocale } from '@shenbi/i18n';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  App as AntdApp,
  Alert,
  Avatar,
  Button,
  ConfigProvider,
  Empty,
  Input,
  Layout,
  Popconfirm,
  Space,
  Spin,
  Tooltip,
  Tree,
  Typography,
  theme as antdTheme,
} from 'antd';
import type { DataNode, TreeProps } from 'antd/es/tree';
import { FilePlus2, LogOut, PencilLine, RefreshCw, Trash2 } from 'lucide-react';
import { VditorContent, VditorPreview } from '@shenbi/vditor-tools';
import type { VditorContentHandle } from '@shenbi/vditor-tools';
import { ResizableSplitPane } from '@shenbi/editor-ui';
import logoSrc from './logo.png';
import { createDocumentsApiClient, loadDocumentsAccess } from './api';
import type {
  CreateDraft,
  DocumentNode,
  DocumentsHeaderProps,
  DocumentsShellProps,
  DocumentsTreeNode,
  DocumentsTreeDropInfo,
} from './types';

const { Content, Header } = Layout;

// ─── DocumentsHeader (internal) ────────────────────────────────────────────

function DocumentsHeader({
  status = 'authenticated',
  user,
  onLogin,
  onLogout,
  logoSrc: customLogoSrc,
  applicationId,
  applicationName,
}: DocumentsHeaderProps) {
  useCurrentLocale();
  const [logoutLoading, setLogoutLoading] = useState(false);
  const displayLogo = customLogoSrc ?? logoSrc;
  const brandName = applicationName?.trim();

  const handleLogout = useCallback(async () => {
    if (!onLogout) {
      return;
    }
    setLogoutLoading(true);
    try {
      await onLogout();
    } finally {
      setLogoutLoading(false);
    }
  }, [onLogout]);

  return (
    <Header className="documents-header">
      <div className="documents-header__brand">
        <img alt="logo" className="documents-header__logo" src={displayLogo} />
        {brandName ? (
          <span className="documents-header__brand-name" title={brandName}>
            {brandName}
          </span>
        ) : null}
      </div>
      {status === 'checking' ? (
        <span className="documents-header__checking">
          <Spin size="small" />
          <span>{i18n.t('auth.checking', { ns: 'pluginDocuments' })}</span>
        </span>
      ) : user?.displayName ? (
        <span className="documents-header__user">
          <Avatar size={22} src={user.avatarUrl} style={{ background: '#4b9efa' }}>
            {Array.from(user.displayName.trim() || '?')[0]}
          </Avatar>
          {user.displayName}
          <Tooltip title={i18n.t('auth.logout', { ns: 'pluginDocuments' })}>
            <Button
              aria-label={i18n.t('auth.logout', { ns: 'pluginDocuments' })}
              className="documents-header__icon-button"
              icon={<LogOut size={15} />}
              loading={logoutLoading}
              type="text"
              onClick={() => void handleLogout()}
            />
          </Tooltip>
        </span>
      ) : (
        <button className="documents-header__login" type="button" onClick={onLogin}>
          {i18n.t('auth.notLoggedIn', { ns: 'pluginDocuments' })}
        </button>
      )}
    </Header>
  );
}

// ─── DocumentsContent (internal) ───────────────────────────────────────────

type DocumentsContentProps = Pick<
  DocumentsShellProps,
  'applicationId' | 'applicationName' | 'initialDocumentId' | 'editable' | 'backend'
>;

function cloneTree(nodes: DocumentNode[]): DocumentNode[] {
  return nodes.map((node) => ({
    ...node,
    ...(node.children ? { children: cloneTree(node.children) } : {}),
  }));
}

function findNode(nodes: DocumentNode[], id: string): DocumentNode | undefined {
  for (const node of nodes) {
    if (node.id === id) {
      return node;
    }
    const found = node.children ? findNode(node.children, id) : undefined;
    if (found) {
      return found;
    }
  }
  return undefined;
}

function getSiblingNodes(nodes: DocumentNode[], parentId: string | null): DocumentNode[] {
  if (!parentId) {
    return nodes;
  }
  return findNode(nodes, parentId)?.children ?? [];
}

function getNodeSortOrder(
  nodes: DocumentNode[],
  parentId: string | null,
  id: string,
): number | undefined {
  const siblings = getSiblingNodes(nodes, parentId);
  const index = siblings.findIndex((node) => node.id === id);
  return index >= 0 ? index + 1 : undefined;
}

function removeNode(nodes: DocumentNode[], id: string): DocumentNode[] {
  let changed = false;
  const nextNodes: DocumentNode[] = [];
  for (const node of nodes) {
    if (node.id === id) {
      changed = true;
      continue;
    }
    if (node.children) {
      const nextChildren = removeNode(node.children, id);
      if (nextChildren !== node.children) {
        changed = true;
        nextNodes.push({ ...node, children: nextChildren });
        continue;
      }
    }
    nextNodes.push(node);
  }
  return changed ? nextNodes : nodes;
}

function upsertNode(nodes: DocumentNode[], nextNode: DocumentNode): DocumentNode[] {
  return nodes.map((node) => {
    if (node.id === nextNode.id) {
      return { ...node, ...nextNode };
    }
    if (node.children) {
      const nextChildren = upsertNode(node.children, nextNode);
      if (nextChildren !== node.children) {
        return { ...node, children: nextChildren };
      }
    }
    return node;
  });
}

function insertNode(
  nodes: DocumentNode[],
  parentId: string | null,
  nextNode: DocumentNode,
): DocumentNode[] {
  if (!parentId) {
    return [...nodes, { ...nextNode, parentId: null }];
  }
  return nodes.map((node) => {
    if (node.id === parentId) {
      const children = [...(node.children ?? []), { ...nextNode, parentId }];
      return { ...node, children };
    }
    if (node.children) {
      const nextChildren = insertNode(node.children, parentId, nextNode);
      if (nextChildren !== node.children) {
        return { ...node, children: nextChildren };
      }
    }
    return node;
  });
}

function moveNode(
  nodes: DocumentNode[],
  sourceId: string,
  parentId: string | null,
  beforeId?: string | null,
  afterId?: string | null,
): DocumentNode[] {
  const source = findNode(nodes, sourceId);
  if (!source) {
    return nodes;
  }
  const withoutSource = removeNode(cloneTree(nodes), sourceId);
  const targetNode = {
    ...source,
    parentId,
    children: source.children ? cloneTree(source.children) : undefined,
  };

  const insertIntoSiblings = (siblings: DocumentNode[]) => {
    const nextSiblings = [...siblings];
    const insertIndex = beforeId
      ? nextSiblings.findIndex((node) => node.id === beforeId)
      : afterId
        ? nextSiblings.findIndex((node) => node.id === afterId) + 1
        : nextSiblings.length;
    nextSiblings.splice(insertIndex >= 0 ? insertIndex : nextSiblings.length, 0, targetNode);
    return nextSiblings;
  };

  if (!parentId) {
    return insertIntoSiblings(withoutSource);
  }

  const insertIntoParent = (siblings: DocumentNode[]): DocumentNode[] =>
    siblings.map((node) => {
      if (node.id === parentId) {
        return { ...node, children: insertIntoSiblings(node.children ?? []) };
      }
      if (node.children) {
        return { ...node, children: insertIntoParent(node.children) };
      }
      return node;
    });

  return insertIntoParent(withoutSource);
}

function normalizeTreeData(
  nodes: DocumentNode[],
  parentId: string | null = null,
): DocumentsTreeNode[] {
  return nodes.map((node, index) => {
    const { children, ...nodeData } = node;
    return {
      ...nodeData,
      key: node.id,
      parentId,
      sortOrder: node.sortOrder || (index + 1) * 1000,
      title: node.name,
      ...(children ? { children: normalizeTreeData(children, node.id) } : {}),
    };
  });
}

function getRootApplicationId(applicationId?: string | undefined): string {
  return applicationId?.trim() ?? '';
}

function collectTreeKeys(nodes: DocumentNode[]): string[] {
  const keys: string[] = [];
  const walk = (items: DocumentNode[]) => {
    for (const item of items) {
      keys.push(item.id);
      if (item.children?.length) {
        walk(item.children);
      }
    }
  };
  walk(nodes);
  return keys;
}

function InlineTreeInput({
  initialValue,
  placeholder,
  onCommit,
  onCancel,
  disabled = false,
}: {
  initialValue: string;
  placeholder: string;
  onCommit: (value: string) => Promise<void> | void;
  onCancel: () => void;
  disabled?: boolean;
}) {
  useCurrentLocale();
  const [value, setValue] = useState(initialValue);
  const committingRef = useRef(false);

  useEffect(() => {
    setValue(initialValue);
    committingRef.current = false;
  }, [initialValue]);

  const handleCommit = useCallback(async () => {
    if (committingRef.current) {
      return;
    }
    committingRef.current = true;
    try {
      await onCommit(value.trim());
    } finally {
      committingRef.current = false;
    }
  }, [onCommit, value]);

  return (
    <Input
      autoFocus
      aria-label={placeholder}
      disabled={disabled}
      value={value}
      placeholder={placeholder}
      onChange={(event) => setValue(event.target.value)}
      onFocus={(event) => event.stopPropagation()}
      onBlur={() => void handleCommit()}
      onClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.key === 'Escape') {
          committingRef.current = true;
          onCancel();
        }
      }}
      onPressEnter={(event) => {
        event.preventDefault();
        void handleCommit();
      }}
    />
  );
}

function DocumentsContent({
  applicationId,
  applicationName,
  initialDocumentId,
  editable = false,
  backend,
}: DocumentsContentProps) {
  const locale = useCurrentLocale();
  const { message } = AntdApp.useApp();
  const client = useMemo(
    () =>
      createDocumentsApiClient({
        applicationId: getRootApplicationId(applicationId || backend?.applicationId),
        topUnit: backend?.topUnit,
        request: backend?.request,
      }),
    [applicationId, backend?.applicationId, backend?.request, backend?.topUnit],
  );
  const [tree, setTree] = useState<DocumentNode[]>([]);
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [selectedId, setSelectedId] = useState<string>('');
  const [selectedDoc, setSelectedDoc] = useState<DocumentNode | undefined>();
  const [viewContent, setViewContent] = useState('');
  const [editContent, setEditContent] = useState('');
  const [editContentSnapshot, setEditContentSnapshot] = useState('');
  const [contentEditing, setContentEditing] = useState(false);
  const [createDraft, setCreateDraft] = useState<CreateDraft | null>(null);
  const [editingNodeId, setEditingNodeId] = useState<string | null>(null);
  const [expandedKeys, setExpandedKeys] = useState<string[]>([]);
  const [treeError, setTreeError] = useDisplayMessageState();
  const [detailError, setDetailError] = useDisplayMessageState();
  const contentEditorRef = useRef<VditorContentHandle | null>(null);
  const createdDocumentRef = useRef<DocumentNode | undefined>(undefined);
  const clientRef = useRef(client);
  clientRef.current = client;
  const expandedKeysInitializedRef = useRef(false);
  const loadedApplicationIdRef = useRef('');
  const autoLoadedApplicationIdRef = useRef('');

  const loadDocuments = useCallback(async () => {
    const currentApplicationId = getRootApplicationId(applicationId || backend?.applicationId);
    if (!currentApplicationId) {
      setTree([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setTreeError('');
    try {
      const nextTree = await client.loadTree(currentApplicationId);
      setTree(nextTree);
      setSelectedId((current) =>
        current && findNode(nextTree, current)
          ? current
          : initialDocumentId?.trim() || nextTree[0]?.id || '',
      );
      if (
        !expandedKeysInitializedRef.current ||
        loadedApplicationIdRef.current !== currentApplicationId
      ) {
        setExpandedKeys(collectTreeKeys(nextTree));
        expandedKeysInitializedRef.current = true;
        loadedApplicationIdRef.current = currentApplicationId;
      }
    } catch (error) {
      setTreeError(
        error instanceof Error
          ? error.message
          : i18n.t('errors.treeLoad', { ns: 'pluginDocuments' }),
      );
    } finally {
      setLoading(false);
    }
  }, [applicationId, backend?.applicationId, client, initialDocumentId]);

  // Auto-load the tree once per application. The ref guard prevents duplicate
  // requests when `loadDocuments` is recreated by backend prop identity churn
  // (e.g. auth userCode/topUnit settling) or StrictMode mount-effect replay.
  // Manual refreshes call `loadDocuments` directly and are not affected.
  useEffect(() => {
    const currentApplicationId = getRootApplicationId(applicationId || backend?.applicationId);
    if (!currentApplicationId || autoLoadedApplicationIdRef.current === currentApplicationId) {
      return;
    }
    autoLoadedApplicationIdRef.current = currentApplicationId;
    void loadDocuments();
  }, [applicationId, backend?.applicationId, loadDocuments]);

  useEffect(() => {
    const normalizedDocumentId = initialDocumentId?.trim();
    if (normalizedDocumentId) {
      setSelectedId(normalizedDocumentId);
    }
  }, [initialDocumentId]);

  useEffect(() => {
    if (!selectedId) {
      setSelectedDoc(undefined);
      setViewContent('');
      setEditContent('');
      setEditContentSnapshot('');
      setContentEditing(false);
      setDetailLoading(false);
      setDetailError('');
      return;
    }
    const createdDocument = createdDocumentRef.current;
    if (createdDocument?.id === selectedId) {
      createdDocumentRef.current = undefined;
      setSelectedDoc(createdDocument);
      setViewContent(createdDocument.content ?? '');
      setEditContent(createdDocument.content ?? '');
      setEditContentSnapshot(createdDocument.content ?? '');
      setContentEditing(true);
      setDetailLoading(false);
      setDetailError('');
      return;
    }
    setSelectedDoc((previous) => (previous?.id === selectedId ? previous : undefined));
    setViewContent('');
    setEditContent('');
    setEditContentSnapshot('');
    setContentEditing(false);
    setDetailError('');
    let cancelled = false;
    setDetailLoading(true);
    void clientRef.current
      .loadDocument(selectedId)
      .then((detail) => {
        if (cancelled) {
          return;
        }
        if (!detail) {
          throw createDisplayError(() => i18n.t('errors.notFound', { ns: 'pluginDocuments' }));
        }
        setTree((previous) => upsertNode(previous, detail));
        setSelectedDoc(detail);
        setViewContent(detail.content ?? '');
        setEditContent(detail.content ?? '');
        setEditContentSnapshot(detail.content ?? '');
      })
      .catch((error) => {
        if (!cancelled) {
          setDetailError(
            error instanceof Error
              ? error.message
              : i18n.t('errors.detailLoad', { ns: 'pluginDocuments' }),
          );
        }
      })
      .finally(() => {
        if (!cancelled) {
          setDetailLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [selectedId]);

  useEffect(() => {
    if (!editable) {
      setCreateDraft(null);
      setEditingNodeId(null);
      setContentEditing(false);
    }
  }, [editable]);

  const treeData = useMemo(() => normalizeTreeData(tree), [tree]);
  const selectedTreeDoc = useMemo(
    () => (selectedId ? findNode(tree, selectedId) : undefined),
    [selectedId, tree],
  );

  const beginCreate = useCallback(
    (parentId: string | null) => {
      if (!editable || saving) {
        return;
      }
      if (parentId) {
        setExpandedKeys((current) =>
          current.includes(parentId) ? current : [...current, parentId],
        );
      }
      setCreateDraft({ parentId });
      setEditingNodeId(null);
    },
    [editable, saving],
  );

  const beginRename = useCallback(
    (node: DocumentNode) => {
      if (!editable || saving) {
        return;
      }
      setEditingNodeId(node.id);
      setCreateDraft(null);
    },
    [editable, saving],
  );

  const cancelInline = useCallback(() => {
    setCreateDraft(null);
    setEditingNodeId(null);
  }, []);

  const commitInline = useCallback(
    async (name: string) => {
      if (!editable || saving) {
        return;
      }
      const currentApplicationId = getRootApplicationId(applicationId || backend?.applicationId);
      if (!name || !currentApplicationId) {
        setCreateDraft(null);
        setEditingNodeId(null);
        return;
      }
      setSaving(true);
      try {
        if (editingNodeId) {
          const updated = await client.updateDocument({
            id: editingNodeId,
            name,
            applicationId: currentApplicationId,
          });
          if (updated) {
            setTree((previous) => upsertNode(previous, updated));
            setSelectedDoc((previous) => (previous?.id === updated.id ? updated : previous));
            setSelectedId(updated.id);
          } else {
            throw createDisplayError(() =>
              i18n.t('errors.metadataUpdate', { ns: 'pluginDocuments' }),
            );
          }
        } else {
          const created = await client.createDocument({
            name,
            applicationId: currentApplicationId,
            parentId: createDraft?.parentId ?? null,
          });
          createdDocumentRef.current = created;
          setTree((previous) => insertNode(previous, createDraft?.parentId ?? null, created));
          setSelectedId(created.id);
        }
        setCreateDraft(null);
        setEditingNodeId(null);
      } catch (error) {
        void message.error(
          error instanceof Error ? error.message : i18n.t('errors.save', { ns: 'pluginDocuments' }),
        );
      } finally {
        setSaving(false);
      }
    },
    [
      applicationId,
      backend?.applicationId,
      client,
      createDraft,
      editable,
      editingNodeId,
      message,
      saving,
    ],
  );

  const deleteDocument = useCallback(
    async (docId: string) => {
      if (!editable || saving) {
        return;
      }
      setSaving(true);
      try {
        await client.deleteDocument(docId);
        setTree((previous) => removeNode(previous, docId));
        const deletedDoc = findNode(tree, docId);
        if (
          selectedId === docId ||
          (deletedDoc?.children && findNode(deletedDoc.children, selectedId))
        ) {
          setSelectedId('');
        }
      } catch (error) {
        void message.error(
          error instanceof Error
            ? error.message
            : i18n.t('errors.delete', { ns: 'pluginDocuments' }),
        );
      } finally {
        setSaving(false);
      }
    },
    [client, editable, message, saving, selectedId, tree],
  );

  const saveContent = useCallback(
    async (nextContent?: string) => {
      if (!selectedDoc) {
        return;
      }
      if (!editable || saving) {
        return;
      }
      const content = nextContent ?? contentEditorRef.current?.getValue() ?? editContent;
      setSaving(true);
      try {
        const updated = await client.updateContent({ id: selectedDoc.id, content });
        if (updated) {
          setTree((previous) => upsertNode(previous, { ...selectedDoc, ...updated, content }));
          setSelectedDoc((previous) => (previous ? { ...previous, content } : previous));
          setViewContent(content);
          setContentEditing(false);
          setEditContentSnapshot(content);
        } else {
          throw createDisplayError(() =>
            i18n.t('errors.contentSaveRetry', { ns: 'pluginDocuments' }),
          );
        }
      } catch (error) {
        void message.error(
          error instanceof Error
            ? error.message
            : i18n.t('errors.contentSave', { ns: 'pluginDocuments' }),
        );
      } finally {
        setSaving(false);
      }
    },
    [client, editContent, editable, message, saving, selectedDoc],
  );

  const cancelContentEdit = useCallback(() => {
    setEditContent(editContentSnapshot);
    setContentEditing(false);
  }, [editContentSnapshot]);

  const handleDrop: TreeProps<DataNode>['onDrop'] = useCallback(
    async (info: DocumentsTreeDropInfo) => {
      if (!editable || saving) {
        return;
      }
      const sourceId = String(info.dragNode.key);
      const targetId = String(info.node.key);
      const dropPosition = info.dropPosition - Number(info.node.pos.split('-').at(-1));
      const parentId = info.dropToGap
        ? ((info.node as unknown as DocumentsTreeNode).parentId ?? null)
        : targetId;
      const beforeId = info.dropToGap && dropPosition < 0 ? targetId : undefined;
      const afterId = info.dropToGap && dropPosition > 0 ? targetId : undefined;
      const source = findNode(tree, sourceId);
      if (!source || sourceId === targetId || (parentId && findNode([source], parentId))) {
        return;
      }
      const nextTree = moveNode(tree, sourceId, parentId, beforeId, afterId);
      const sortOrder = getNodeSortOrder(nextTree, parentId, sourceId);
      setTree(nextTree);
      setSaving(true);
      try {
        await client.moveDocument({
          id: sourceId,
          applicationId: getRootApplicationId(applicationId || backend?.applicationId),
          parentId,
          ...(typeof sortOrder === 'number' ? { sortOrder } : {}),
        });
      } catch (error) {
        void message.error(
          error instanceof Error ? error.message : i18n.t('errors.move', { ns: 'pluginDocuments' }),
        );
        void loadDocuments();
      } finally {
        setSaving(false);
      }
    },
    [applicationId, backend?.applicationId, client, editable, loadDocuments, message, saving, tree],
  );

  const renderTitle = useCallback(
    (node: DocumentsTreeNode) => {
      const isSelected = node.id === selectedId;
      const isDraft = Boolean(node.isDraft);
      const isEditing = editingNodeId === node.id;
      const actionButtons = editable ? (
        <Space size={0} className="documents-tree__actions">
          <Tooltip title={i18n.t('actions.addChild', { ns: 'pluginDocuments' })}>
            <Button
              aria-label={i18n.t('actions.addChildTo', { ns: 'pluginDocuments', title: node.name })}
              size="small"
              type="text"
              disabled={saving}
              icon={<FilePlus2 size={14} />}
              onClick={(event) => {
                event.stopPropagation();
                beginCreate(node.id);
              }}
            />
          </Tooltip>
          <Button
            aria-label={i18n.t('actions.renameDocument', {
              ns: 'pluginDocuments',
              title: node.name,
            })}
            size="small"
            type="text"
            disabled={saving}
            icon={<PencilLine size={14} />}
            onClick={(event) => {
              event.stopPropagation();
              beginRename(node);
            }}
          />
          <Popconfirm
            title={i18n.t('actions.confirmDelete', { ns: 'pluginDocuments', title: node.name })}
            onConfirm={(event) => {
              event?.stopPropagation();
              void deleteDocument(node.id);
            }}
          >
            <Button
              aria-label={i18n.t('actions.deleteDocument', {
                ns: 'pluginDocuments',
                title: node.name,
              })}
              size="small"
              type="text"
              disabled={saving}
              danger
              icon={<Trash2 size={14} />}
              onClick={(event) => event.stopPropagation()}
            />
          </Popconfirm>
        </Space>
      ) : null;

      if (isDraft || isEditing) {
        return (
          <InlineTreeInput
            initialValue={isEditing ? node.name : ''}
            placeholder={i18n.t('placeholder.name', { ns: 'pluginDocuments' })}
            onCommit={commitInline}
            onCancel={cancelInline}
            disabled={saving}
          />
        );
      }

      return (
        <div
          className={`documents-tree__row ${isSelected ? 'documents-tree__row--selected' : ''}`}
          onClick={() => {
            if (!saving) {
              setSelectedId(node.id);
            }
          }}
        >
          <span className="documents-tree__label">{node.name}</span>
          {actionButtons}
        </div>
      );
    },
    [
      locale,
      beginCreate,
      beginRename,
      cancelInline,
      commitInline,
      deleteDocument,
      editable,
      editingNodeId,
      saving,
      selectedId,
    ],
  );

  const renderTree = useMemo(() => {
    const buildNodes = (nodes: DocumentsTreeNode[]): DocumentsTreeNode[] =>
      nodes.map((node) => ({
        ...node,
        title: renderTitle(node),
        children: [
          ...(node.children ? buildNodes(node.children) : []),
          ...(createDraft?.parentId === node.id
            ? [
                {
                  id: `${node.id}::draft`,
                  key: `${node.id}::draft`,
                  applicationId: node.applicationId,
                  parentId: node.id,
                  name: '',
                  sortOrder: 0,
                  isDraft: true,
                  title: (
                    <InlineTreeInput
                      initialValue=""
                      placeholder={i18n.t('placeholder.childName', { ns: 'pluginDocuments' })}
                      onCommit={commitInline}
                      onCancel={cancelInline}
                      disabled={saving}
                    />
                  ),
                } as DocumentsTreeNode,
              ]
            : []),
        ],
      }));

    const nodes = buildNodes(treeData);

    if (createDraft?.parentId === null) {
      return [
        {
          id: '__root-draft__',
          key: '__root-draft__',
          applicationId: applicationId || backend?.applicationId || '',
          parentId: null,
          name: '',
          sortOrder: 0,
          isDraft: true,
          title: (
            <InlineTreeInput
              initialValue=""
              placeholder={i18n.t('placeholder.rootName', { ns: 'pluginDocuments' })}
              onCommit={commitInline}
              onCancel={cancelInline}
              disabled={saving}
            />
          ),
        } as DocumentsTreeNode,
        ...nodes,
      ];
    }
    return nodes;
  }, [
    locale,
    applicationId,
    backend?.applicationId,
    cancelInline,
    commitInline,
    createDraft,
    renderTitle,
    saving,
    treeData,
  ]);

  const currentContent = contentEditing ? editContent : viewContent;
  const currentDoc = selectedDoc ?? selectedTreeDoc;
  const treeDraggingEnabled = editable && !saving && !editingNodeId && !createDraft;
  const treeProps: TreeProps<DataNode> = {
    blockNode: true,
    expandedKeys,
    selectedKeys: selectedId ? [selectedId] : [],
    draggable: treeDraggingEnabled,
    treeData: renderTree as unknown as DataNode[],
    titleRender: (node) => (node as unknown as DocumentsTreeNode).title,
    onExpand: (nextExpandedKeys) => setExpandedKeys(nextExpandedKeys.map(String)),
    onSelect: (keys) => {
      const nextId = keys[0] && String(keys[0]);
      if (!saving && nextId && findNode(tree, nextId)) {
        setSelectedId(nextId);
      }
    },
  };
  if (editable) {
    treeProps.onDrop = handleDrop;
  }

  return (
    <div className="documents-page">
      <ResizableSplitPane defaultLeftWidth={350} minLeftWidth={300} minRightWidth={700}>
        <div className="documents-page__sider">
          <div className="documents-page__sidebar-head">
            <Typography.Title level={4} className="documents-page__title">
              {i18n.t('title', { ns: 'pluginDocuments' })}
            </Typography.Title>
            <Space>
              {editable ? (
                <Tooltip title={i18n.t('actions.addDocument', { ns: 'pluginDocuments' })}>
                  <Button
                    aria-label={i18n.t('actions.addDocument', { ns: 'pluginDocuments' })}
                    size="small"
                    disabled={saving || loading}
                    icon={<FilePlus2 size={14} />}
                    onClick={() => beginCreate(null)}
                  />
                </Tooltip>
              ) : null}
              <Tooltip title={i18n.t('refresh', { ns: 'common' })}>
                <Button
                  aria-label={i18n.t('actions.refreshDocuments', { ns: 'pluginDocuments' })}
                  size="small"
                  disabled={saving}
                  icon={<RefreshCw size={14} />}
                  onClick={() => void loadDocuments()}
                />
              </Tooltip>
            </Space>
          </div>

          <div className="documents-page__tree">
            {treeError ? <Alert type="error" showIcon title={treeError} /> : null}
            {loading ? (
              <div className="documents-page__loading">
                <Spin />
              </div>
            ) : treeData.length > 0 || createDraft ? (
              <Tree {...treeProps} />
            ) : (
              <Empty
                description={i18n.t('empty.documents', { ns: 'pluginDocuments' })}
                image={Empty.PRESENTED_IMAGE_SIMPLE}
              />
            )}
          </div>
        </div>

        <div className="documents-page__content">
          {currentDoc ? (
            <div className="documents-page__detail">
              <div className="documents-page__detail-head">
                <div>
                  <Typography.Title level={3} className="documents-page__detail-title">
                    {currentDoc.name}
                  </Typography.Title>
                  <Typography.Text type="secondary">
                    {typeof currentDoc.updatedAt === 'string' ||
                    typeof currentDoc.updatedAt === 'number'
                      ? i18n.t('updatedAt', { ns: 'pluginDocuments', time: currentDoc.updatedAt })
                      : i18n.t('detail.title', { ns: 'pluginDocuments' })}
                  </Typography.Text>
                </div>
                {editable ? (
                  <Space>
                    {contentEditing ? (
                      <>
                        <Button
                          aria-label={i18n.t('actions.cancelEditing', { ns: 'pluginDocuments' })}
                          disabled={saving}
                          onClick={cancelContentEdit}
                        >
                          {i18n.t('cancel', { ns: 'common' })}
                        </Button>
                        <Button
                          aria-label={i18n.t('actions.saveDocument', { ns: 'pluginDocuments' })}
                          type="primary"
                          loading={saving}
                          onClick={() => void saveContent()}
                        >
                          {i18n.t('save', { ns: 'common' })}
                        </Button>
                      </>
                    ) : (
                      <Button
                        aria-label={i18n.t('actions.editDocument', { ns: 'pluginDocuments' })}
                        type="primary"
                        disabled={detailLoading || Boolean(detailError) || saving}
                        onClick={() => {
                          setEditContent(viewContent);
                          setEditContentSnapshot(viewContent);
                          setContentEditing(true);
                        }}
                      >
                        {i18n.t('edit', { ns: 'common' })}
                      </Button>
                    )}
                  </Space>
                ) : null}
              </div>

              {detailError ? (
                <Alert type="error" showIcon title={detailError} />
              ) : detailLoading ? (
                <div className="documents-page__loading">
                  <Spin />
                </div>
              ) : contentEditing && editable ? (
                <div className="documents-page__editor">
                  <VditorContent
                    ref={contentEditorRef}
                    value={editContent}
                    onChange={setEditContent}
                    height="100%"
                    theme="classic"
                    upload={{
                      backend,
                      applicationId: applicationId || backend?.applicationId,
                    }}
                  />
                </div>
              ) : (
                <div className="documents-page__preview">
                  <VditorPreview value={currentContent} theme="classic" />
                </div>
              )}
            </div>
          ) : detailError ? (
            <Alert type="error" showIcon title={detailError} />
          ) : (
            <Empty
              description={i18n.t('empty.selectDocument', { ns: 'pluginDocuments' })}
              image={Empty.PRESENTED_IMAGE_SIMPLE}
            />
          )}
        </div>
      </ResizableSplitPane>
    </div>
  );
}

// ─── DocumentsShell (public) ───────────────────────────────────────────────

function readOptionalSearchParam(name: string): string | undefined {
  if (typeof window === 'undefined') {
    return undefined;
  }
  const value = new URLSearchParams(window.location.search).get(name)?.trim();
  return value || undefined;
}

export function DocumentsShell({
  className,
  status,
  user,
  onLogin,
  onLogout,
  logoSrc,
  applicationId,
  applicationName,
  initialDocumentId: explicitInitialDocId,
  editable: explicitEditable,
  backend: explicitBackend,
  clientAdapter,
  topUnit,
  userCode,
}: DocumentsShellProps) {
  const locale = useCurrentLocale();
  const initialDocumentId = explicitInitialDocId ?? readOptionalSearchParam('docId');
  const normalizedApplicationId = applicationId?.trim() || undefined;
  const normalizedApplicationName = applicationName?.trim() || undefined;

  const resolvedBackend = useMemo(
    () =>
      explicitBackend ??
      (clientAdapter
        ? {
            applicationId: normalizedApplicationId,
            topUnit,
            userCode,
            request: (path: string, options?: unknown) =>
              clientAdapter.request(path, options as any) as any,
          }
        : undefined),
    [clientAdapter, explicitBackend, normalizedApplicationId, topUnit, userCode],
  );
  const [access, setAccess] = useState<
    | (Awaited<ReturnType<typeof loadDocumentsAccess>> & {
        applicationId: string;
        userCode: string | undefined;
      })
    | undefined
  >(undefined);
  const [accessError, setAccessError] = useDisplayMessageState();

  useEffect(() => {
    let cancelled = false;
    if (status === 'checking' || !normalizedApplicationId || !resolvedBackend?.request) {
      return undefined;
    }
    setAccess(undefined);
    setAccessError('');
    void loadDocumentsAccess(
      resolvedBackend.request,
      normalizedApplicationId,
      status === 'authenticated',
    )
      .then((nextAccess) => {
        if (!cancelled) {
          setAccess({
            ...nextAccess,
            applicationId: normalizedApplicationId,
            userCode: resolvedBackend.userCode,
          });
        }
      })
      .catch((error) => {
        if (!cancelled) {
          setAccessError(
            error instanceof Error
              ? error.message
              : i18n.t('errors.permissionLoad', { ns: 'pluginDocuments' }),
          );
        }
      });
    return () => {
      cancelled = true;
    };
  }, [normalizedApplicationId, resolvedBackend?.request, resolvedBackend?.userCode, status]);

  const currentAccess =
    access?.applicationId === normalizedApplicationId &&
    access?.userCode === resolvedBackend?.userCode
      ? access
      : undefined;
  const resolvedApplicationName = normalizedApplicationName || currentAccess?.applicationName;
  const derivedEditable =
    status === 'authenticated' && explicitEditable !== false && currentAccess?.editable === true;
  const scopedBackend = useMemo(
    () =>
      resolvedBackend && currentAccess
        ? { ...resolvedBackend, topUnit: currentAccess.topUnit }
        : resolvedBackend,
    [currentAccess, resolvedBackend],
  );

  useEffect(() => {
    document.title = resolvedApplicationName
      ? i18n.t('pageTitle', { ns: 'pluginDocuments', application: resolvedApplicationName })
      : i18n.t('title', { ns: 'pluginDocuments' });
  }, [locale, resolvedApplicationName]);

  const pageProps = {
    applicationId: normalizedApplicationId,
    applicationName: resolvedApplicationName,
    initialDocumentId,
    editable: derivedEditable,
    backend: scopedBackend,
  };

  return (
    <ConfigProvider
      theme={{
        algorithm: antdTheme.defaultAlgorithm,
        token: {
          colorBgBase: '#ffffff',
          colorBgContainer: '#ffffff',
          colorBgElevated: '#ffffff',
          colorBgLayout: '#f5f7fb',
          colorBorder: '#e2e8f0',
          colorText: '#0f172a',
          colorTextSecondary: '#64748b',
          colorTextTertiary: '#94a3b8',
          colorPrimary: '#2563eb',
          borderRadius: 8,
        },
      }}
    >
      <AntdApp>
        <Layout className={['documents-shell', className].filter(Boolean).join(' ')}>
          <DocumentsHeader
            status={status}
            user={user}
            onLogin={onLogin}
            onLogout={onLogout}
            logoSrc={logoSrc}
            applicationId={normalizedApplicationId}
            applicationName={resolvedApplicationName}
          />
          <Content className="documents-shell-content">
            {status === 'checking' ? (
              <div className="documents-page__loading">
                <Spin />
              </div>
            ) : (
              <>
                {accessError ? (
                  <Alert
                    type="warning"
                    showIcon
                    title={i18n.t('permission.readOnly', { ns: 'pluginDocuments' })}
                    description={accessError}
                  />
                ) : null}
                <DocumentsContent key={normalizedApplicationId} {...pageProps} />
              </>
            )}
          </Content>
        </Layout>
      </AntdApp>
    </ConfigProvider>
  );
}
