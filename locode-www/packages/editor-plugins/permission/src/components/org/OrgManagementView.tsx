import { useCallback, useEffect, useMemo, useState } from 'react';
import { Tabs, message as antdMessage } from 'antd';
import { getPluginFeedbackAccess, type PluginContext } from '@shenbi/editor-plugin-api';
import { INITIAL_PERMISSION_USERS } from '../../mock-data';
import type { PermissionOrgUnit } from '../../types';
import { usePermissionState } from '../permission-state';
import { PermissionSplitPane } from '../shared/PermissionSplitPane';
import { OrgBasicInfoTab, orgFromForm, orgToForm, type OrgFormValues } from './OrgBasicInfoTab';
import { OrgMembersTab } from './OrgMembersTab';
import { OrgTreePanel } from './OrgTreePanel';
import {
  buildOrgParentOptions,
  containsOrgUnit,
  createDraftOrgUnit,
  findOrgUnit,
  flattenOrgUnits,
  getSiblingCount,
  insertOrgUnit,
  moveOrgUnit,
  ORG_CATEGORY_LABELS,
  ORG_STATUS_LABELS,
  removeOrgUnit,
  saveOrgUnit,
  type OrgDropTarget,
  type OrgTreeRow,
} from './org-utils';

interface OrgManagementViewProps {
  context: PluginContext;
}

type OrgTabKey = 'basic' | 'members';

function getDefaultOrgId(orgUnits: PermissionOrgUnit[]): string {
  return flattenOrgUnits(orgUnits)[0]?.id ?? '';
}

export function OrgManagementView({ context }: OrgManagementViewProps) {
  const feedbackAccess = useMemo(() => getPluginFeedbackAccess(context), [context]);
  const { orgUnits, orgMembers, setOrgUnits, setOrgMembers } = usePermissionState(context);
  const [selectedOrgId, setSelectedOrgId] = useState(() => getDefaultOrgId(orgUnits));
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<OrgTabKey>('basic');
  const selectedOrg = useMemo(
    () => findOrgUnit(orgUnits, selectedOrgId) ?? flattenOrgUnits(orgUnits)[0],
    [orgUnits, selectedOrgId],
  );
  const [draft, setDraft] = useState<OrgFormValues>(() =>
    selectedOrg ? orgToForm(selectedOrg) : orgToForm(createDraftOrgUnit(null, 1)),
  );
  const parentOptions = useMemo(
    () => buildOrgParentOptions(orgUnits, selectedOrg?.id),
    [orgUnits, selectedOrg?.id],
  );
  const selectedParentName = useMemo(() => {
    if (!selectedOrg?.parentId) {
      return '根机构';
    }
    return findOrgUnit(orgUnits, selectedOrg.parentId)?.name ?? '根机构';
  }, [orgUnits, selectedOrg]);
  const selectedOrgMemberCount = useMemo(
    () => (selectedOrg ? orgMembers.filter((member) => member.orgId === selectedOrg.id).length : 0),
    [orgMembers, selectedOrg],
  );

  useEffect(() => {
    if (selectedOrg) {
      setDraft(orgToForm(selectedOrg));
    }
  }, [selectedOrg]);

  useEffect(() => {
    if (selectedOrgId && findOrgUnit(orgUnits, selectedOrgId)) {
      return;
    }
    setSelectedOrgId(getDefaultOrgId(orgUnits));
  }, [orgUnits, selectedOrgId]);

  const notifySuccess = useCallback(
    (message: string) => {
      if (feedbackAccess.notifications?.success) {
        feedbackAccess.notifications.success(message);
        return;
      }
      void antdMessage.success(message);
    },
    [feedbackAccess],
  );

  const notifyWarning = useCallback(
    (message: string) => {
      if (feedbackAccess.notifications?.warning) {
        feedbackAccess.notifications.warning(message);
        return;
      }
      void antdMessage.warning(message);
    },
    [feedbackAccess],
  );

  const updateDraft = useCallback((patch: Partial<OrgFormValues>) => {
    setDraft((previous) => ({ ...previous, ...patch }));
  }, []);

  const createOrg = useCallback(
    (parentId: string | null) => {
      const nextOrg = createDraftOrgUnit(parentId, getSiblingCount(orgUnits, parentId) + 1);
      setOrgUnits((previous) => insertOrgUnit(previous, parentId, nextOrg));
      setSelectedOrgId(nextOrg.id);
      setPendingDeleteId(null);
      setActiveTab('basic');
      notifySuccess('已新增机构。');
    },
    [notifySuccess, orgUnits, setOrgUnits],
  );

  const handleDeleteOrg = useCallback(
    (org: PermissionOrgUnit) => {
      setOrgUnits((previous) => {
        const result = removeOrgUnit(previous, org.id);
        const removedIdSet = new Set(result.removedIds);
        setOrgMembers((members) => members.filter((member) => !removedIdSet.has(member.orgId)));
        setSelectedOrgId(getDefaultOrgId(result.items));
        return result.items;
      });
      setPendingDeleteId(null);
      notifySuccess(`已删除「${org.name}」。`);
    },
    [notifySuccess, setOrgMembers, setOrgUnits],
  );

  const handleMoveOrg = useCallback(
    (draggedId: string, target: OrgDropTarget, rows: OrgTreeRow[]) => {
      if (!draggedId || draggedId === target.targetId) {
        return;
      }
      const draggedItem = findOrgUnit(orgUnits, draggedId);
      const targetItem = findOrgUnit(orgUnits, target.targetId);
      if (!draggedItem || !targetItem) {
        return;
      }
      if (containsOrgUnit(draggedItem, targetItem.id)) {
        notifyWarning('不能将机构拖到自身或自己的下级机构附近。');
        return;
      }
      const result = moveOrgUnit(orgUnits, draggedId, rows, target);
      if (!result.moved) {
        return;
      }
      setOrgUnits(result.items);
      const movedItem = findOrgUnit(result.items, draggedId);
      if (movedItem?.parentId) {
        setSelectedOrgId(movedItem.id);
      }
      notifySuccess('已移动机构位置。');
    },
    [notifySuccess, notifyWarning, orgUnits, setOrgUnits],
  );

  const handleSaveBasic = useCallback(() => {
    if (!selectedOrg) {
      return;
    }
    if (!draft.name.trim()) {
      notifyWarning('请输入机构名称。');
      return;
    }
    const nextOrg = orgFromForm(selectedOrg, draft);
    setOrgUnits((previous) => {
      if (nextOrg.parentId === selectedOrg.parentId) {
        return saveOrgUnit(previous, nextOrg);
      }
      const result = removeOrgUnit(previous, nextOrg.id);
      return insertOrgUnit(result.items, nextOrg.parentId, nextOrg);
    });
    setSelectedOrgId(nextOrg.id);
    notifySuccess(`已保存「${nextOrg.name}」基本信息。`);
  }, [draft, notifySuccess, notifyWarning, selectedOrg, setOrgUnits]);

  const handleResetBasic = useCallback(() => {
    if (selectedOrg) {
      setDraft(orgToForm(selectedOrg));
    }
  }, [selectedOrg]);

  return (
    <section className="permission-page permission-menu-page">
      <PermissionSplitPane
        className="permission-org-workspace"
        defaultLeftWidth={420}
        minLeftWidth={320}
        minRightWidth={560}
        resizerLabel="调整机构列表宽度"
        left={
          <OrgTreePanel
            orgUnits={orgUnits}
            selectedOrgId={selectedOrg?.id ?? ''}
            pendingDeleteId={pendingDeleteId}
            onSelect={(orgId) => {
              setSelectedOrgId(orgId);
              setPendingDeleteId(null);
            }}
            onCreateRoot={() => createOrg(null)}
            onCreateSibling={(org) => createOrg(org.parentId)}
            onCreateChild={(org) => createOrg(org.id)}
            onRequestDelete={setPendingDeleteId}
            onCancelDelete={() => setPendingDeleteId(null)}
            onConfirmDelete={handleDeleteOrg}
            onMove={handleMoveOrg}
          />
        }
        right={
          <div className="permission-menu-detail">
            <div className="permission-menu-detail__summary">
              {selectedOrg ? (
                <>
                  <div className="permission-menu-detail__summary-main">
                    <div className="permission-menu-detail__summary-title">
                      <span>{selectedOrg.name}</span>
                      <span
                        className={`permission-status permission-status--${selectedOrg.status}`}
                      >
                        {ORG_STATUS_LABELS[selectedOrg.status]}
                      </span>
                    </div>
                    <div className="permission-menu-detail__summary-note">
                      {selectedOrg.description || '暂无描述'}
                    </div>
                  </div>
                  <div className="permission-menu-detail__summary-meta">
                    <span>上级：{selectedParentName}</span>
                    <span>类别：{ORG_CATEGORY_LABELS[selectedOrg.category]}</span>
                    <span>人员：{selectedOrgMemberCount}</span>
                  </div>
                </>
              ) : (
                <span className="permission-menu-detail__summary-empty">暂无选中机构</span>
              )}
            </div>
            <Tabs
              activeKey={activeTab}
              onChange={(key) => setActiveTab(key as OrgTabKey)}
              items={[
                {
                  key: 'basic',
                  label: '基本信息',
                  children: selectedOrg ? (
                    <OrgBasicInfoTab
                      draft={draft}
                      parentOptions={parentOptions}
                      onChange={updateDraft}
                      onSave={handleSaveBasic}
                      onReset={handleResetBasic}
                    />
                  ) : (
                    <div className="permission-menu-detail__empty">暂无机构配置。</div>
                  ),
                },
                {
                  key: 'members',
                  label: '机构人员',
                  children: selectedOrg ? (
                    <OrgMembersTab
                      org={selectedOrg}
                      orgUnits={orgUnits}
                      users={INITIAL_PERMISSION_USERS}
                      members={orgMembers}
                      onChange={setOrgMembers}
                    />
                  ) : (
                    <div className="permission-menu-detail__empty">暂无机构配置。</div>
                  ),
                },
              ]}
            />
          </div>
        }
      />
    </section>
  );
}
