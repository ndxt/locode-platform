import React from 'react';
import {
  Alert,
  Button,
  Card,
  Checkbox,
  Input,
  Modal,
  Select,
  Space,
  Table,
  Tag,
  Upload,
} from 'antd';
import { useCurrentLocale, useDisplayMessageState } from '@shenbi/i18n';
import { i18n } from './i18n';
import {
  APPLICATION_TEMPLATE_COMMANDS as TEMPLATES,
  templateText,
  type ApplicationTemplateView,
} from './application-template';
import {
  PROJECT_VERSION_COMMANDS as COMMANDS,
  versionRecord,
  versionRows,
  versionString,
  versionImportUpdateKeys,
  type VersionRecord,
  type VersionSelection,
} from './version-commands';
import {
  ALL_VERSION_CONTENT,
  VersionSelectionView,
  selectedVersionObjectTokens,
} from './VersionSelection';
import { VersionDiagnostics, describeVersionSource } from './VersionDiagnostics';
import { VersionImportDetails } from './VersionImportDetails';
import { VersionImportRetention } from './VersionImportRetention';
import { VersionImportRoles } from './VersionImportRoles';
import { VersionImportSkipActions } from './VersionImportSkipActions';
import { VersionImportPublication } from './VersionImportPublication';
import {
  VersionDatabaseMappings,
  VersionImportBindings,
  importBindingChoices,
  importBindingSources,
  missingDatabaseMappings,
  type ImportBindingDrafts,
} from './VersionImportBindings';

import {
  ImportDesignDocuments,
  ImportDesignSummary,
  ImportIdentityDetails,
  ImportSchemaDiagnostics,
} from './VersionImportReview';

type ImportPreview = {
  kind: 'import';
  data: VersionRecord;
  source: VersionRecord;
  targets: VersionRecord;
  selection: VersionSelection;
  updateKeys: VersionRecord[];
  confirmedUpdateKeys?: VersionRecord[];
  designSkippedObjectKeys?: VersionRecord[];
  replan: (keys: VersionRecord[], skippedObjectKeys?: VersionRecord[]) => Promise<VersionRecord>;
};
type Props = {
  invoke: (command: string, payload?: unknown) => Promise<unknown>;
  onPlan: (plan: ImportPreview) => void;
  onOperation: (operation: VersionRecord) => Promise<void>;
  beforeWrite: () => Promise<boolean>;
  operation: VersionRecord | undefined;
  onAbandon?: (result: VersionRecord) => void;
  onInvalidatePlan?: () => void;
  initialTemplateId?: string | undefined;
  initialPreparedSource?: VersionRecord | undefined;
};

const text = (key: string, params?: Record<string, unknown>) =>
  i18n.t(`importSession.${key}`, { ns: 'pluginAppSettings', ...params });

function PreparedSchemaDetails({
  collapsed,
  session,
  children,
}: {
  collapsed: boolean;
  session: VersionRecord;
  children: React.ReactNode;
}) {
  if (!collapsed) return children;
  const tables = versionRows(session.designs ?? []).length;
  const files = versionRows(session.designDocuments ?? []).length;
  const verified = versionRows(session.verification ?? []).filter((row) =>
    ['VERIFIED', 'PARTIALLY_VERIFIED'].includes(versionString(row.verificationStatus)),
  ).length;
  return (
    <>
      <span>{text('preparedSchemaSummary', { tables, verified, files })}</span>
      <VersionImportDetails title={text('preparedSchemaDetails', { count: tables })}>
        {children}
      </VersionImportDetails>
    </>
  );
}

/** One durable source, explicit database mappings, then separately reviewed writes. */
export function VersionImportSessionPanel({
  invoke,
  onPlan,
  onOperation,
  beforeWrite,
  operation,
  onAbandon,
  onInvalidatePlan,
  initialTemplateId,
  initialPreparedSource,
}: Props) {
  useCurrentLocale();
  const [source, setSource] = React.useState<VersionRecord>();
  const [selection, setSelection] = React.useState<VersionSelection>(ALL_VERSION_CONTENT);
  const [directory, setDirectory] = React.useState<string>();
  const [targets, setTargets] = React.useState<VersionRecord>();
  const [sessions, setSessions] = React.useState<VersionRecord[]>([]);
  const [session, setSession] = React.useState<VersionRecord>();
  const [bindings, setBindings] = React.useState<ImportBindingDrafts>({});
  const [tableChoices, setTableChoices] = React.useState<VersionRecord[]>([]);
  const [designSkips, setDesignSkips] = React.useState<VersionRecord[]>([]);
  const [mappingEdit, setMappingEdit] = React.useState<{
    bindings: ImportBindingDrafts;
    tableChoices: VersionRecord[];
    designSkips: VersionRecord[];
  }>();
  const [grantSkips, setGrantSkips] = React.useState<VersionRecord[]>([]);
  const [sourceTableNames, setSourceTableNames] = React.useState<Record<string, string>>({});
  const [designPlan, setDesignPlan] = React.useState<VersionRecord>();
  const [confirmAbandon, setConfirmAbandon] = React.useState(false);
  const [takeoverReason, setTakeoverReason] = React.useState('');
  const [publishReview, setPublishReview] = React.useState<{
    table: VersionRecord;
    attempts: VersionRecord[];
    nextAction?: string;
  }>();
  const [busy, setBusy] = React.useState(false);
  const [showTemplatePicker, setShowTemplatePicker] = React.useState(false);
  const [showSlowHint, setShowSlowHint] = React.useState(false);
  const [templateId, setTemplateId] = React.useState<string>();
  const [templates, setTemplates] = React.useState<ApplicationTemplateView[]>([]);
  const pendingWork = React.useRef(0);
  const [busyAction, setBusyAction] = React.useState<
    'verify' | 'designs' | 'content' | 'template'
  >();
  const [error, setError] = useDisplayMessageState();
  const [listError, setListError] = useDisplayMessageState();
  const listSequence = React.useRef(0);
  const sequence = React.useRef(0);
  const createRequest = React.useRef<VersionRecord | undefined>(undefined);
  const roleCreationPending = React.useRef(false);
  const blocked = Boolean(
    operation && !['SUCCEEDED', 'ABANDONED'].includes(versionString(operation.state)),
  );
  const state = versionString(session?.state);
  const verifiedMappingsReadOnly = state === 'METADATA_VERIFIED' && !mappingEdit;
  const verificationErrorCount = versionRows(session?.diagnostics ?? []).filter(
    (row) => row.severity === 'ERROR',
  ).length;
  const frozenSource = session
    ? session.sourceAvailable === true
      ? versionRecord(session.source)
      : undefined
    : source;
  const frozenSelection = session ? (session.selection as VersionSelection) : selection;
  const selectedObjectTokens = React.useMemo(
    () =>
      frozenSource ? selectedVersionObjectTokens(frozenSource, frozenSelection) : new Set<string>(),
    [frozenSource, frozenSelection],
  );
  const designSkipObjects = React.useMemo(() => {
    if (!frozenSource) return [];
    // Resolve the dependency closure once per selection, not once for every object on every render.
    return versionRows(frozenSource.objects ?? []).filter((object) => {
      const key = versionRecord(object.objectKey);
      return (
        selectedObjectTokens.has(JSON.stringify([key.kind, key.portableKey])) &&
        !['application', 'file-node', 'directory'].includes(versionString(key.kind)) &&
        !(key.kind === 'service' && object.serviceType === 'D')
      );
    });
  }, [frozenSource, selectedObjectTokens]);
  const sessionRef = React.useRef(session);
  sessionRef.current = session;
  const sessionId = versionString(session?.sessionId);
  const targetRequest = (
    value: VersionRecord | undefined = frozenSource,
    content = state === 'METADATA_VERIFIED',
  ) => ({
    stage: content ? 'content' : 'design',
    ...(content
      ? {
          kinds: [
            ...new Set(
              importBindingSources(value ?? {})
                .map((row) => row.source.kind)
                .filter((kind) =>
                  ['module', 'service', 'catalog', 'rule', 'formula', 'role'].includes(kind),
                ),
            ),
          ],
        }
      : {}),
  });
  const databaseName = (id: unknown) => {
    const resource = versionRows(targets?.resources ?? []).find(
      (row) => row.kind === 'service' && versionRecord(row.key).serviceId === id,
    );
    return versionString(resource?.name || resource?.serviceName) || versionString(id);
  };
  const work = async (
    action: () => Promise<void>,
    name?: 'verify' | 'designs' | 'content' | 'template',
  ) => {
    pendingWork.current++;
    setBusy(true);
    setBusyAction(name);
    setError(() => '');
    try {
      await action();
    } catch (failure) {
      setError(() => (failure instanceof Error ? failure.message : text('failed')));
      try {
        const original = await invoke(COMMANDS.pending);
        if (original) await onOperation(versionRecord(original));
      } catch {
        /* Preserve the original failure and durable host tracking. */
      }
    } finally {
      pendingWork.current--;
      if (!pendingWork.current) {
        setBusy(false);
        setBusyAction(undefined);
      }
    }
  };
  const list = async () => {
    const request = ++listSequence.current;
    try {
      const rows = versionRows(await invoke(COMMANDS.importSessions));
      if (request !== listSequence.current) return;
      setSessions(rows);
      setListError(() => '');
    } catch (failure) {
      if (request === listSequence.current)
        setListError(() => (failure instanceof Error ? failure.message : text('failed')));
    }
  };
  const read = async (id: string) => {
    const request = ++sequence.current;
    const value = versionRecord(await invoke(COMMANDS.importSession, { sessionId: id }));
    const current = sessionRef.current;
    if (
      current &&
      current.sessionId === value.sessionId &&
      BigInt(versionString(current.sessionRevision)) > BigInt(versionString(value.sessionRevision))
    )
      return current;
    if (request === sequence.current) {
      sessionRef.current = value;
      setSession(value);
    }
    return value;
  };
  React.useEffect(() => {
    void work(list);
    return () => {
      sequence.current++;
      listSequence.current++;
    };
    // A panel instance belongs to a single project.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [invoke]);
  React.useEffect(() => {
    if (sessionId && operation?.operationId)
      void work(async () => {
        await read(sessionId);
      });
    // A new receipt is read back; it never repeats the write.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [operation?.operationId, operation?.state]);
  React.useEffect(() => {
    if (state !== 'METADATA_VERIFIED') setMappingEdit(undefined);
  }, [state]);
  const loadSessionTargets = async (value: VersionRecord) => {
    const decisions = versionRecord(value.contentDecisions ?? {});
    setGrantSkips(versionRows(decisions.skippedObjectKeys ?? []));
    setTableChoices(versionRows(value.tableChoices ?? []));
    setDesignSkips(versionRows(value.skippedObjectKeys ?? []));
    if (value.sourceAvailable !== true) {
      setTargets(undefined);
      return;
    }
    const mapped: ImportBindingDrafts = {};
    for (const row of importBindingSources(versionRecord(value.source))) {
      const mapping = versionRows(value.databaseMappings ?? []).find(
        (item) => item.sourceServiceId === row.nativeKey?.serviceId,
      );
      if (mapping)
        mapped[row.token] = {
          target: { serviceId: versionString(mapping.targetServiceId) },
        };
    }
    for (const choice of [
      ...versionRows(decisions.resourceBindings ?? []),
      ...versionRows(decisions.moduleBindings ?? []),
    ]) {
      const key = versionRecord(choice.source);
      mapped[JSON.stringify([key.kind, key.portableKey])] = {
        target: versionRecord(choice.target) as Record<string, string>,
      };
    }
    setBindings(mapped);
    setTargets(
      versionRecord(
        await invoke(
          COMMANDS.targetOptions,
          targetRequest(versionRecord(value.source), value.state === 'METADATA_VERIFIED'),
        ),
      ),
    );
  };
  const clearSessionEdits = () => {
    setMappingEdit(undefined);
    setDesignPlan(undefined);
    setBindings({});
    setTableChoices([]);
    setDesignSkips([]);
    setGrantSkips([]);
    setSourceTableNames({});
    setTakeoverReason('');
    onInvalidatePlan?.();
  };
  const openSession = async (id: string) => {
    const summary = sessions.find((row) => row.sessionId === id);
    if (summary?.canTakeOver === true) {
      sequence.current++;
      sessionRef.current = summary;
      setSession(summary);
      clearSessionEdits();
      setTargets(undefined);
      return;
    }
    const value = await read(id);
    if (sessionRef.current?.sessionId !== id) return;
    clearSessionEdits();
    setTargets(undefined);
    await loadSessionTargets(value);
  };
  const chooseSource = async (uploaded: VersionRecord) => {
    const currentTargets = versionRecord(await invoke(COMMANDS.targetOptions, { stage: 'design' }));
    sequence.current++;
    sessionRef.current = undefined;
    setSession(undefined);
    clearSessionEdits();
    createRequest.current = undefined;
    setSource(uploaded);
    setTargets(currentTargets);
    setSelection(ALL_VERSION_CONTENT);
    setDirectory(undefined);
  };
  const choosePackage = async (file: File) =>
    chooseSource(versionRecord(await invoke(COMMANDS.upload, { file })));
  const showTemplates = (id?: string) => {
    setTemplateId(id);
    setShowTemplatePicker(true);
    void work(async () => {
      const result = (await invoke(TEMPLATES.list)) as ApplicationTemplateView[];
      setTemplates(result);
      if (id && !result.some((template) => template.templateId === id)) setTemplateId(undefined);
    });
  };
  React.useEffect(() => {
    if (!showTemplatePicker || !busy || busyAction !== 'template') {
      setShowSlowHint(false);
      return;
    }
    const timer = window.setTimeout(() => setShowSlowHint(true), 1800);
    return () => window.clearTimeout(timer);
  }, [busy, busyAction, showTemplatePicker]);

  React.useEffect(() => {
    if (initialPreparedSource) {
      void work(() => chooseSource(initialPreparedSource));
      return;
    }
    if (initialTemplateId) showTemplates(initialTemplateId);
    // Only open the chooser or preload for an explicit new workbench route.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialTemplateId, initialPreparedSource]);
  const create = async () => {
    if (!source) return;
    createRequest.current ??= {
      uploadId: source.uploadId,
      selection,
      targetDirectoryId: directory ?? null,
      idempotencyKey: crypto.randomUUID(),
    };
    const value = versionRecord(await invoke(COMMANDS.createImportSession, createRequest.current));
    createRequest.current = undefined;
    setSession(value);
    await openSession(versionString(value.sessionId));
    await list();
  };
  const verifySchema = async () => {
    const value = versionRecord(
      await invoke(COMMANDS.verifyImportSchema, {
        sessionId,
        idempotencyKey: crypto.randomUUID(),
      }),
    );
    setSession(value);
    if (value.state === 'METADATA_VERIFIED')
      setTargets(
        versionRecord(await invoke(COMMANDS.targetOptions, targetRequest(frozenSource, true))),
      );
  };
  const planDesigns = async () => {
    if (!session || !frozenSource || !targets) return;
    const currentTargets = versionRecord(await invoke(COMMANDS.targetOptions, { stage: 'design' }));
    setTargets(currentTargets);
    const databaseMappings = importBindingSources(frozenSource)
      .filter((row) => row.source.kind === 'service' && row.serviceType === 'D')
      .map((row) => ({
        sourceServiceId: versionString(row.nativeKey?.serviceId),
        targetServiceId: bindings[row.token]?.target.serviceId,
      }));
    const planned = versionRecord(
      await invoke(COMMANDS.importDesignPlan, {
        sessionId,
        databaseMappings,
        tableChoices,
        skippedObjectKeys: designSkips,
        expectedSessionRevision: session.sessionRevision,
        expectedRevision: currentTargets.projectRevision,
        expectedGeneration: currentTargets.generation,
      }),
    );
    setDesignPlan(planned);
    const names: Record<string, string> = {};
    for (const row of versionRows(planned.designs ?? []))
      if (row.sourceTableId && row.tableName)
        names[versionString(row.sourceTableId)] = versionString(row.tableName);
    for (const group of versionRows(planned.tableGroups ?? []))
      for (const candidate of versionRows(group.candidates ?? []))
        names[versionString(candidate.sourceTableId)] = versionString(group.tableName);
    setSourceTableNames(names);
    await read(sessionId);
  };
  const contentBindingChoices = (value: ImportBindingDrafts) => {
    if (!frozenSource) return [];
    const databases = new Set(
      importBindingSources(frozenSource)
        .filter((row) => row.serviceType === 'D')
        .map((row) => row.source.portableKey),
    );
    return importBindingChoices(frozenSource, value, frozenSelection).filter(
      (row) => row.source.kind !== 'service' || !databases.has(row.source.portableKey),
    );
  };
  const saveDecisions = async (
    nextBindings = bindings,
    skippedObjectKeys = grantSkips,
    confirmedUpdateKeys = versionRows(
      versionRecord(sessionRef.current?.contentDecisions ?? {}).confirmedUpdateKeys ?? [],
    ),
  ) => {
    if (!sessionRef.current || !frozenSource) return;
    const choices = contentBindingChoices(nextBindings);
    const saved = versionRecord(
      await invoke(COMMANDS.saveImportDecisions, {
        sessionId,
        expectedSessionRevision: sessionRef.current.sessionRevision,
        moduleBindings: choices.filter((row) => row.source.kind === 'module'),
        resourceBindings: choices.filter((row) => row.source.kind !== 'module'),
        skippedObjectKeys,
        confirmedUpdateKeys,
      }),
    );
    sessionRef.current = { ...sessionRef.current, ...saved };
    setSession(sessionRef.current);
    onInvalidatePlan?.();
    return choices;
  };
  const changeBindings = (value: ImportBindingDrafts) => {
    setBindings(value);
    void work(async () => {
      await saveDecisions(value);
    });
  };
  const changeGrantSkips = (value: VersionRecord[]) => {
    setGrantSkips(value);
    void work(async () => {
      await saveDecisions(bindings, value);
    });
  };
  const prepareImport = async () => {
    if (!session || !frozenSource || mappingEdit) return;
    // This is a new reviewed stage after publication, not a retry with replaced counters.
    const target = versionRecord(await invoke(COMMANDS.targetOptions, targetRequest()));
    setTargets(target);
    const choices = contentBindingChoices(bindings);
    const command = {
      sessionId,
      moduleBindings: choices.filter((row) => row.source.kind === 'module'),
      resourceBindings: choices.filter((row) => row.source.kind !== 'module'),
      expectedRevision: target.projectRevision,
      expectedGeneration: target.generation,
    };
    const replan = async (
      confirmedUpdateKeys: VersionRecord[],
      skippedObjectKeys: VersionRecord[] = [],
    ) => {
      await saveDecisions(bindings, skippedObjectKeys, confirmedUpdateKeys);
      setGrantSkips(skippedObjectKeys);
      const planned = versionRecord(
        await invoke(COMMANDS.importPlan, { ...command, confirmedUpdateKeys, skippedObjectKeys }),
      );
      await read(sessionId);
      return planned;
    };
    const confirmedUpdateKeys = versionRows(
      versionRecord(session.contentDecisions ?? {}).confirmedUpdateKeys ?? [],
    );
    const data = await replan(confirmedUpdateKeys, grantSkips);
    onPlan({
      kind: 'import',
      data,
      source: frozenSource,
      targets: target,
      selection: frozenSelection,
      updateKeys: versionImportUpdateKeys(frozenSource, data),
      confirmedUpdateKeys,
      designSkippedObjectKeys: versionRows(session.skippedObjectKeys ?? []),
      replan,
    });
  };
  const createRole = async (sourceKey: VersionRecord, name: string) => {
    if (roleCreationPending.current) return false;
    roleCreationPending.current = true;
    let created = false;
    try {
      await work(async () => {
        if (!(await beforeWrite())) return;
        // Reuse project role authorization, generation checks and backend-generated identity.
        const role = versionRecord(
          await invoke('permission.role.create', { code: '', name, description: '' }),
        );
        const roleCode = versionString(role.code);
        if (!roleCode)
          throw new Error(i18n.t('importRoles.missingCreatedCode', { ns: 'pluginAppSettings' }));
        // A new role changes the project context; every later preview reads these fresh counters.
        const nextBindings = {
          ...bindings,
          [JSON.stringify([sourceKey.kind, sourceKey.portableKey])]: { target: { roleCode } },
        };
        setBindings(nextBindings);
        created = true;
        await saveDecisions(nextBindings);
        setTargets(versionRecord(await invoke(COMMANDS.targetOptions, targetRequest())));
      });
    } finally {
      roleCreationPending.current = false;
    }
    return created;
  };
  return (
    <Card title={i18n.t('package.importModule', { ns: 'pluginAppSettings' })}>
      <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
        <p>{i18n.t('package.importHelp', { ns: 'pluginAppSettings' })}</p>
        {(error || listError) && <Alert type="error" showIcon title={error || listError} />}
        <div className="version-import-entry">
          <Upload
            accept=".zip"
            disabled={busy}
            showUploadList={false}
            beforeUpload={(file) => {
              void work(() => choosePackage(file));
              return false;
            }}
          >
            <Button type="primary" disabled={busy}>
              {i18n.t('package.importZip', { ns: 'pluginAppSettings' })}
            </Button>
          </Upload>
          <Button disabled={busy || blocked} onClick={() => showTemplates()}>
            {templateText('fromTemplate')}
          </Button>
          <Select
            aria-label={text('resume')}
            placeholder={text('resume')}
            value={sessionId || undefined}
            disabled={busy}
            className="version-import-entry__sessions"
            options={sessions.map((row) => ({
              value: versionString(row.sessionId),
              label: `${versionString(row.sessionId)} · ${text(`states.${row.sessionId === sessionId ? state : versionString(row.state)}`)}`,
            }))}
            onOpenChange={(open) => {
              if (open) void list();
            }}
            onSelect={(id) => {
              if (id) void work(() => openSession(id));
            }}
          />
        </div>
        <Modal
          open={showTemplatePicker}
          title={templateText('fromTemplate')}
          destroyOnHidden
          okText={templateText('useTemplate')}
          okButtonProps={{ disabled: !templateId || blocked || busy }}
          confirmLoading={busy && busyAction === 'template'}
          onCancel={() => setShowTemplatePicker(false)}
          onOk={() => {
            if (!templateId || blocked) return;
            void work(async () => {
              await chooseSource(
                versionRecord(await invoke(TEMPLATES.importSource, { templateId })),
              );
              setShowTemplatePicker(false);
            }, 'template');
          }}
        >
          {error && <Alert type="error" title={error} showIcon />}
          {showSlowHint && (
            <Alert
              type="info"
              showIcon
              title={templateText('loadingTemplateSlowHint')}
              style={{ marginBottom: 12 }}
            />
          )}
          <Select
            aria-label={templateText('fromTemplate')}
            placeholder={templateText('selectTemplate')}
            value={templateId}
            disabled={busy}
            onChange={setTemplateId}
            style={{ width: '100%' }}
            options={templates.map((template) => ({
              label: template.templateName,
              value: template.templateId,
            }))}
          />
        </Modal>
        {!session && source && (
          <>
            <VersionSelectionView
              source={source}
              selection={selection}
              onChange={(value) => {
                setSelection(value);
                createRequest.current = undefined;
              }}
            />
            <Select
              allowClear
              placeholder={i18n.t('package.importAtRoot', { ns: 'pluginAppSettings' })}
              value={directory}
              style={{ width: '100%' }}
              onChange={(value) => {
                setDirectory(value);
                createRequest.current = undefined;
              }}
              options={versionRows(targets?.directories ?? []).map((row) => ({
                value: versionString(row.id),
                label: versionString(row.name),
              }))}
            />
            <Button
              type="primary"
              loading={busy}
              disabled={
                blocked ||
                (selection.mode === 'SELECTED' &&
                  !selection.nodeIds.length &&
                  !selection.objectKeys.length)
              }
              onClick={() => void work(create)}
            >
              {text('freeze')}
            </Button>
          </>
        )}
        {session && (
          <>
            <Tag>{text(`states.${state}`)}</Tag>
            {Boolean(session.verificationStatus) && (
              <Tag color={session.verificationStatus === 'VERIFIED' ? 'success' : 'warning'}>
                {text(`verificationStates.${String(session.verificationStatus)}`)}
              </Tag>
            )}
            {typeof session.databaseCount === 'number' && (
              <span>{text('databaseCount', { count: session.databaseCount })}</span>
            )}
            {typeof session.usedDatabaseCount === 'number' && (
              <span>{text('usedDatabaseCount', { count: session.usedDatabaseCount })}</span>
            )}
            {frozenSource && state === 'WAITING_PUBLICATION' && (
              <section aria-label={text('nextStep')}>
                <Space orientation="vertical" style={{ width: '100%' }}>
                  <Alert
                    type={verificationErrorCount ? 'error' : 'info'}
                    showIcon
                    title={
                      verificationErrorCount
                        ? text('verificationBlocked', { count: verificationErrorCount })
                        : text('publishHelp')
                    }
                    description={
                      verificationErrorCount ? text('verificationBlockedHelp') : undefined
                    }
                  />
                  <Button
                    type="primary"
                    loading={busy && busyAction === 'verify'}
                    disabled={busy || blocked}
                    onClick={() => void work(verifySchema, 'verify')}
                  >
                    {text('verify')}
                  </Button>
                </Space>
              </section>
            )}
            {frozenSource && state === 'METADATA_VERIFIED' && (
              <section aria-label={text('nextStep')}>
                <Space orientation="vertical" style={{ width: '100%' }}>
                  <Alert
                    type={mappingEdit ? 'warning' : 'success'}
                    showIcon
                    title={text(mappingEdit ? 'mappingEditingHelp' : 'verifiedHelp')}
                  />
                  <VersionImportRoles
                    source={frozenSource}
                    selection={frozenSelection}
                    targets={targets}
                    value={bindings}
                    onChange={changeBindings}
                    skipped={grantSkips}
                    onSkippedChange={changeGrantSkips}
                    onCreate={createRole}
                    disabled={busy || blocked || Boolean(mappingEdit)}
                    error={error}
                    selectedObjectTokens={selectedObjectTokens}
                  />
                  <Space wrap>
                    <Button
                      disabled={busy || blocked || Boolean(mappingEdit)}
                      onClick={() =>
                        void work(async () => {
                          await saveDecisions();
                        })
                      }
                    >
                      {text('saveDecisions')}
                    </Button>
                    <Button
                      type="primary"
                      loading={busy && busyAction === 'content'}
                      disabled={busy || blocked || Boolean(mappingEdit)}
                      onClick={() => void work(prepareImport, 'content')}
                    >
                      {text('previewDrafts')}
                    </Button>
                    <Button
                      loading={busy && busyAction === 'verify'}
                      disabled={busy || blocked || Boolean(mappingEdit)}
                      onClick={() => void work(verifySchema, 'verify')}
                    >
                      {text('actions.reverify')}
                    </Button>
                  </Space>
                </Space>
              </section>
            )}
            <ImportSchemaDiagnostics value={session.diagnostics} />
            {!['COMPLETED', 'ABANDONED'].includes(state) && (
              <>
                <Alert type="info" showIcon title={text('resolutionHelp')} />
                <Button
                  danger
                  disabled={busy || !((session.nextActions ?? []) as string[]).includes('abandon')}
                  onClick={() => setConfirmAbandon(true)}
                >
                  {text('abandon')}
                </Button>
              </>
            )}
            {state === 'ABANDONED' && <Alert type="info" showIcon title={text('abandonedHelp')} />}
            {session.operation && (
              <Button
                disabled={busy}
                onClick={() =>
                  void work(async () => {
                    const value = await read(sessionId);
                    if (value.operation)
                      await onOperation(
                        versionRecord(
                          await invoke(COMMANDS.resumeTracking, {
                            operationId: versionRecord(value.operation).operationId,
                          }),
                        ),
                      );
                  })
                }
              >
                {text('reviewOperation')}
              </Button>
            )}
            {frozenSource &&
              ['SOURCE_FROZEN', 'WAITING_PUBLICATION', 'METADATA_VERIFIED'].includes(state) && (
                <>
                  <Space wrap>
                    <Button
                      disabled={busy}
                      onClick={() =>
                        void work(async () => {
                          setTargets(
                            versionRecord(await invoke(COMMANDS.targetOptions, targetRequest())),
                          );
                        })
                      }
                    >
                      {text('refreshTargets')}
                    </Button>
                    <Button
                      disabled={busy}
                      onClick={() =>
                        void work(async () => {
                          await invoke('workbench.openView', { viewId: 'dictionary.resources' });
                        })
                      }
                    >
                      {text('manageDatabases')}
                    </Button>
                  </Space>
                  {!versionRows(targets?.resources ?? []).some(
                    (row) => row.kind === 'service' && row.serviceType === 'D',
                  ) && <Alert type="info" showIcon title={text('noDatabaseTargetsHelp')} />}
                  <VersionDatabaseMappings
                    source={frozenSource}
                    targets={targets}
                    value={bindings}
                    disabled={busy || blocked}
                    readOnly={verifiedMappingsReadOnly}
                    onChange={(value) => {
                      setBindings(value);
                      setTableChoices([]);
                      setDesignPlan(undefined);
                    }}
                  />
                  {verifiedMappingsReadOnly && (
                    <Button
                      disabled={
                        busy ||
                        blocked ||
                        !((session.nextActions ?? []) as string[]).includes('replan')
                      }
                      onClick={() => {
                        setMappingEdit({ bindings, tableChoices, designSkips });
                        setDesignPlan(undefined);
                        onInvalidatePlan?.();
                      }}
                    >
                      {text('editMappings')}
                    </Button>
                  )}
                  {mappingEdit && (
                    <Button
                      disabled={busy || blocked}
                      onClick={() => {
                        setBindings(mappingEdit.bindings);
                        setTableChoices(mappingEdit.tableChoices);
                        setDesignSkips(mappingEdit.designSkips);
                        setDesignPlan(undefined);
                        setMappingEdit(undefined);
                      }}
                    >
                      {text('cancelMappingEdit')}
                    </Button>
                  )}
                  {!verifiedMappingsReadOnly && (
                    <>
                      <VersionImportDetails
                        title={i18n.t('actions.skip', { ns: 'pluginAppSettings' })}
                      >
                        <p>{text('designSkipHelp')}</p>
                        <VersionImportSkipActions
                          source={frozenSource}
                          objects={designSkipObjects}
                          diagnostics={session.diagnostics}
                          value={designSkips}
                          disabled={busy || blocked}
                          onChange={(keys) => {
                            setDesignSkips(keys);
                            setTableChoices([]);
                            setDesignPlan(undefined);
                          }}
                        />
                        <Table
                          size="small"
                          pagination={{
                            defaultPageSize: 8,
                            showSizeChanger: true,
                            pageSizeOptions: [8, 20, 50, 100],
                          }}
                          rowKey={(row) => JSON.stringify(row.objectKey)}
                          dataSource={designSkipObjects}
                          columns={[
                            {
                              title: i18n.t('package.sourceObject', { ns: 'pluginAppSettings' }),
                              render: (_, row) => {
                                const key = versionRecord(row.objectKey),
                                  description = describeVersionSource(frozenSource, key);
                                const table = versionRows(session.designs ?? []).find(
                                  (table) =>
                                    table.sourceTableId === versionRecord(row.sourceKey).tableId,
                                );
                                return `${description.kindName} · ${versionString(table?.tableName) || sourceTableNames[versionString(versionRecord(row.sourceKey).tableId)] || description.name}`;
                              },
                            },
                            {
                              title: i18n.t('actions.skip', { ns: 'pluginAppSettings' }),
                              render: (_, row) => {
                                const key = versionRecord(row.objectKey);
                                return (
                                  <Checkbox
                                    aria-label={text('designSkipObject', {
                                      name:
                                        sourceTableNames[
                                          versionString(versionRecord(row.sourceKey).tableId)
                                        ] || describeVersionSource(frozenSource, key).name,
                                    })}
                                    checked={designSkips.some(
                                      (value) =>
                                        value.kind === key.kind &&
                                        value.portableKey === key.portableKey,
                                    )}
                                    onChange={(event) => {
                                      setDesignSkips((previous) =>
                                        event.target.checked
                                          ? [...previous, key]
                                          : previous.filter(
                                              (value) =>
                                                value.kind !== key.kind ||
                                                value.portableKey !== key.portableKey,
                                            ),
                                      );
                                      setTableChoices([]);
                                      setDesignPlan(undefined);
                                    }}
                                  />
                                );
                              },
                            },
                          ]}
                        />
                      </VersionImportDetails>
                      <Button
                        type={state === 'SOURCE_FROZEN' ? 'primary' : 'default'}
                        loading={busy && busyAction === 'designs'}
                        disabled={
                          busy ||
                          blocked ||
                          Boolean(missingDatabaseMappings(frozenSource, targets, bindings).length)
                        }
                        onClick={() => void work(planDesigns, 'designs')}
                      >
                        {text('previewDesigns')}
                      </Button>
                    </>
                  )}
                </>
              )}
            {session.canTakeOver === true && (
              <Space orientation="vertical">
                <Alert type="warning" title={text('takeoverHelp')} />
                <Input
                  aria-label={text('takeoverReason')}
                  placeholder={text('takeoverReason')}
                  value={takeoverReason}
                  onChange={(event) => setTakeoverReason(event.target.value)}
                />
                <Button
                  disabled={busy || !takeoverReason.trim()}
                  onClick={() =>
                    void work(async () => {
                      const value = versionRecord(
                        await invoke(COMMANDS.takeOverImportSession, {
                          sessionId,
                          expectedSessionRevision: session.sessionRevision,
                          reason: takeoverReason.trim(),
                        }),
                      );
                      setSession(value);
                      await loadSessionTargets(value);
                      await list();
                    })
                  }
                >
                  {text('takeover')}
                </Button>
              </Space>
            )}
            {session.sourceAvailable === false &&
              ((session.nextActions ?? []) as string[]).includes('restore-source') && (
                <Upload
                  accept=".zip"
                  showUploadList={false}
                  beforeUpload={(file) => {
                    void work(async () => {
                      const value = versionRecord(
                        await invoke(COMMANDS.restoreImportSource, { sessionId, file }),
                      );
                      setSession(value);
                      await loadSessionTargets(value);
                      await list();
                    });
                    return false;
                  }}
                >
                  <Button disabled={busy}>{text('restoreSource')}</Button>
                </Upload>
              )}
            <PreparedSchemaDetails
              session={session}
              collapsed={
                ['METADATA_VERIFIED', 'COMPLETED'].includes(state) &&
                !versionRows(session.diagnostics ?? []).some(
                  (row) =>
                    row.severity === 'ERROR' || versionRows(row.differences ?? []).length > 0,
                ) &&
                !versionRows(session.verification ?? []).some(
                  (row) => versionRows(row.differences ?? []).length > 0,
                )
              }
            >
              {versionRows(session.designs ?? []).length > 0 && (
                <Table
                  size="small"
                  pagination={false}
                  tableLayout="fixed"
                  scroll={{ x: 850 }}
                  rowKey={(row) =>
                    JSON.stringify([row.targetServiceId, row.tableName, row.targetDraftId])
                  }
                  dataSource={versionRows(session.designs ?? []).map((row) => ({
                    ...row,
                    ...versionRows(session.verification ?? []).find(
                      (proof) => proof.targetDraftId === row.targetDraftId,
                    ),
                  }))}
                  columns={[
                    {
                      title: text('table'),
                      width: 270,
                      render: (_, row) => (
                        <div style={{ overflowWrap: 'anywhere' }}>
                          {versionString(row.tableName)}
                          <ImportIdentityDetails
                            values={[
                              [text('draft'), row.targetDraftId],
                              [text('metadata'), row.targetMetadataTableId],
                            ]}
                          />
                        </div>
                      ),
                    },
                    {
                      title: text('database'),
                      width: 190,
                      render: (_, row) => (
                        <span
                          style={{ overflowWrap: 'anywhere' }}
                          title={versionString(row.targetServiceId)}
                        >
                          {databaseName(row.targetServiceId)}
                        </span>
                      ),
                    },
                    {
                      title: text('verificationEvidence'),
                      width: 210,
                      render: (_, row) => (
                        <Space orientation="vertical" size={4}>
                          {Boolean(row.verificationStatus) && (
                            <span>
                              {text(`verificationStates.${String(row.verificationStatus)}`)}
                            </span>
                          )}
                          {Array.isArray(row.unverified) && row.unverified.length > 0 && (
                            <details>
                              <summary style={{ cursor: 'pointer' }}>
                                {text('unverifiedItems', { count: row.unverified.length })}
                              </summary>
                              <pre
                                style={{
                                  whiteSpace: 'pre-wrap',
                                  overflowWrap: 'anywhere',
                                  fontSize: 12,
                                }}
                              >
                                {JSON.stringify(row.unverified, null, 2)}
                              </pre>
                            </details>
                          )}
                        </Space>
                      ),
                    },
                    {
                      title: text('reviewPublication'),
                      width: 180,
                      fixed: 'right',
                      render: (_, row) => (
                        <Button
                          size="small"
                          disabled={busy}
                          onClick={() =>
                            void work(async () => {
                              setPublishReview({
                                table: row,
                                attempts: versionRows(
                                  await invoke(COMMANDS.publishAttempts, {
                                    tableId: row.targetDraftId,
                                  }),
                                ),
                              });
                            })
                          }
                        >
                          {text('reviewPublication')}
                        </Button>
                      ),
                    },
                  ]}
                />
              )}
              <ImportDesignDocuments
                value={session.designDocuments}
                disabled={busy}
                onOpen={(fileId) =>
                  void work(async () => {
                    await invoke('tab.open', { fileId });
                  })
                }
              />
            </PreparedSchemaDetails>
            {frozenSource && state === 'METADATA_VERIFIED' && !mappingEdit && (
              <>
                <p>{text('automaticBindingHelp')}</p>
                <VersionImportDetails title={text('manualBindingDetails')}>
                  <VersionImportBindings
                    source={frozenSource}
                    targets={targets}
                    value={bindings}
                    onChange={setBindings}
                    onCommit={changeBindings}
                    disabled={busy || blocked}
                    selection={frozenSelection}
                  />
                </VersionImportDetails>
              </>
            )}
            {state === 'COMPLETED' && (
              <Alert
                type="success"
                showIcon
                title={
                  versionRecord(versionRecord(session.operation ?? {}).result ?? {}).scope ===
                  'PARTIAL'
                    ? text('partialCompleted', {
                        count: Number(
                          versionRecord(versionRecord(session.operation ?? {}).result ?? {})
                            .skippedObjects ?? 0,
                        ),
                      })
                    : text('completed')
                }
              />
            )}
            {state === 'COMPLETED' && Boolean(session.publication) && (
              <VersionImportPublication
                value={session.publication}
                busy={busy}
                onRetry={() =>
                  void work(async () => {
                    if (!(await beforeWrite())) return;
                    setSession(
                      versionRecord(
                        await invoke(COMMANDS.retryImportPublication, {
                          sessionId,
                          expectedSessionRevision: session.sessionRevision,
                        }),
                      ),
                    );
                  })
                }
              />
            )}
            {state === 'COMPLETED' && Boolean(session.importReport) && (
              <>
                <VersionImportRetention
                  value={versionRecord(session.importReport).retention}
                  source={frozenSource}
                />
                <VersionDiagnostics
                  value={versionRecord(session.importReport).diagnostics}
                  source={frozenSource}
                  retention={versionRecord(session.importReport).retention}
                  canExecute={true}
                  collapseInfo
                />
              </>
            )}
          </>
        )}
      </Space>
      <Modal
        open={confirmAbandon}
        mask={{ closable: false }}
        title={text('abandon')}
        okText={text('confirmAbandon')}
        cancelText={text('keepSession')}
        confirmLoading={busy}
        onCancel={() => setConfirmAbandon(false)}
        onOk={() =>
          void work(async () => {
            const result = versionRecord(
              await invoke(COMMANDS.abandonImportSession, {
                sessionId,
                expectedSessionRevision: session?.sessionRevision,
              }),
            );
            setSession(result);
            setConfirmAbandon(false);
            setDesignPlan(undefined);
            onAbandon?.(result);
            await list();
          })
        }
      >
        <p>{text('abandonHelp')}</p>
      </Modal>
      <Modal
        open={Boolean(publishReview)}
        mask={{ closable: false }}
        title={text('reviewPublication')}
        onCancel={() => setPublishReview(undefined)}
        footer={null}
      >
        <Space orientation="vertical" style={{ width: '100%' }}>
          <Alert type="info" title={text('reviewPublicationHelp')} />
          <strong>{versionString(publishReview?.table.tableName)}</strong>
          {publishReview?.nextAction && (
            <Alert type="info" title={text(`publishActions.${publishReview.nextAction}`)} />
          )}
          {!publishReview?.attempts.length && <span>{text('noPublishAttempts')}</span>}
          {publishReview?.attempts.map((attempt) => (
            <Space key={versionString(attempt.attemptId)} orientation="vertical">
              <span>{`${versionString(attempt.attemptId)} · ${versionString(attempt.status)} · ${String(attempt.publishTime ?? '')}`}</span>
              <Button
                disabled={busy}
                onClick={() =>
                  void work(async () => {
                    const result = versionRecord(
                      await invoke(COMMANDS.reconcilePublishAttempt, {
                        tableId: publishReview.table.targetDraftId,
                        attemptId: attempt.attemptId,
                        receiptFingerprint: attempt.receiptFingerprint,
                      }),
                    );
                    setPublishReview({
                      ...publishReview,
                      nextAction: versionString(result.nextAction),
                      attempts: versionRows(
                        await invoke(COMMANDS.publishAttempts, {
                          tableId: publishReview.table.targetDraftId,
                        }),
                      ),
                    });
                  })
                }
              >
                {text('verifyPublishAttempt')}
              </Button>
            </Space>
          ))}
        </Space>
      </Modal>
      <Modal
        open={Boolean(designPlan)}
        mask={{ closable: false }}
        title={text('designPreview')}
        width={1180}
        style={{ maxWidth: 'calc(100vw - 32px)', top: 24 }}
        styles={{ body: { maxHeight: 'calc(100vh - 190px)', overflowY: 'auto', minWidth: 0 } }}
        onCancel={() => setDesignPlan(undefined)}
        okText={text('confirmDesigns')}
        confirmLoading={busy}
        okButtonProps={{ disabled: blocked || designPlan?.canExecute !== true }}
        onOk={() =>
          void work(async () => {
            if (!designPlan || !(await beforeWrite())) return;
            const result = versionRecord(await invoke(COMMANDS.importDesign, { plan: designPlan }));
            setDesignPlan(undefined);
            await onOperation(result);
            await read(sessionId);
            if (result.state === 'SUCCEEDED') setMappingEdit(undefined);
          })
        }
      >
        <Space orientation="vertical" style={{ width: '100%' }} size={16}>
          <Alert type="info" showIcon title={text('designHelp')} />
          {versionRows(designPlan?.tableGroups ?? []).some(
            (row) => versionRows(row.candidates ?? []).length > 1,
          ) && (
            <Table
              size="small"
              pagination={false}
              rowKey={(row) => JSON.stringify([row.targetServiceId, row.tableName])}
              tableLayout="fixed"
              scroll={{ x: 790 }}
              dataSource={versionRows(designPlan?.tableGroups ?? []).filter(
                (row) => versionRows(row.candidates ?? []).length > 1,
              )}
              columns={[
                {
                  title: text('table'),
                  dataIndex: 'tableName',
                  width: 280,
                  render: (name) => (
                    <span style={{ overflowWrap: 'anywhere' }}>{versionString(name)}</span>
                  ),
                },
                {
                  title: text('database'),
                  width: 190,
                  render: (_, row) => (
                    <span
                      title={versionString(row.targetServiceId)}
                      style={{ overflowWrap: 'anywhere' }}
                    >
                      {databaseName(row.targetServiceId)}
                    </span>
                  ),
                },
                {
                  title: text('tableSource'),
                  width: 320,
                  fixed: 'right',
                  render: (_, row) => (
                    <Select
                      aria-label={text('tableSourceLabel', {
                        database: row.targetServiceId,
                        table: row.tableName,
                      })}
                      style={{ width: '100%', minWidth: 0 }}
                      placeholder={text('selectTableSource')}
                      value={
                        tableChoices.find(
                          (choice) =>
                            choice.targetServiceId === row.targetServiceId &&
                            choice.tableName === row.tableName,
                        )?.sourceTableId ?? row.chosenSourceTableId
                      }
                      options={versionRows(row.candidates ?? []).map((candidate) => ({
                        value: versionString(candidate.sourceTableId),
                        label: `${versionString(versionRows(frozenSource?.databases ?? []).find((database) => database.serviceId === candidate.sourceServiceId)?.serviceName) || versionString(candidate.sourceServiceId)} / ${versionString(candidate.tableName)} / ${versionString(candidate.sourceTableId)}`,
                      }))}
                      onChange={(sourceTableId) => {
                        setTableChoices((previous) => [
                          ...previous.filter(
                            (choice) =>
                              choice.targetServiceId !== row.targetServiceId ||
                              choice.tableName !== row.tableName,
                          ),
                          {
                            targetServiceId: row.targetServiceId,
                            tableName: row.tableName,
                            sourceTableId,
                          },
                        ]);
                        setDesignPlan((previous) => previous && { ...previous, canExecute: false });
                      }}
                    />
                  ),
                },
              ]}
            />
          )}
          {versionRows(designPlan?.tableGroups ?? []).some(
            (row) => versionRows(row.candidates ?? []).length > 1,
          ) && (
            <Button disabled={busy || blocked} onClick={() => void work(planDesigns)}>
              {text('replanTableSources')}
            </Button>
          )}
          <ImportSchemaDiagnostics value={designPlan?.diagnostics} />
          <ImportDesignSummary plan={designPlan} databaseName={databaseName} />
        </Space>
      </Modal>
    </Card>
  );
}
