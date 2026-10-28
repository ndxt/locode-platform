import React from 'react';
import { Alert, Button, Card, Modal, Select, Space, Table, Tag, Upload } from 'antd';
import { useCurrentLocale, useDisplayMessageState } from '@shenbi/i18n';
import { i18n } from './i18n';
import {
  PROJECT_VERSION_COMMANDS as COMMANDS,
  versionRecord,
  versionRows,
  versionString,
  versionImportUpdateKeys,
  type VersionRecord,
  type VersionSelection,
} from './version-commands';
import { ALL_VERSION_CONTENT, VersionSelectionView } from './VersionSelection';
import {
  VersionDatabaseMappings,
  VersionImportBindings,
  importBindingChoices,
  importBindingSources,
  missingDatabaseMappings,
  type ImportBindingDrafts,
} from './VersionImportBindings';

type ImportPreview = {
  kind: 'import';
  data: VersionRecord;
  source: VersionRecord;
  targets: VersionRecord;
  updateKeys: VersionRecord[];
  replan: (keys: VersionRecord[]) => Promise<VersionRecord>;
};
type Props = {
  invoke: (command: string, payload?: unknown) => Promise<unknown>;
  onPlan: (plan: ImportPreview) => void;
  onOperation: (operation: VersionRecord) => Promise<void>;
  beforeWrite: () => Promise<boolean>;
  operation: VersionRecord | undefined;
  onAbandon?: (result: VersionRecord) => void;
};

const text = (key: string, params?: Record<string, unknown>) =>
  i18n.t(`importSession.${key}`, { ns: 'pluginAppSettings', ...params });

const diagnosticDetail = (row: VersionRecord) => (
  <Space orientation="vertical">
    <span>{[row.targetServiceId, row.tableName || row.path].filter(Boolean).join(' · ')}</span>
    {versionRows(row.differences ?? []).map((difference, index) => (
      <span key={index}>
        {text('comparisonDifference', {
          layer: text(`layers.${versionString(row.layer)}`),
          field: [difference.columnName, difference.field].filter(Boolean).join('.'),
          expected:
            difference.expected === undefined
              ? text('missingValue')
              : JSON.stringify(difference.expected),
          actual:
            difference.actual === undefined
              ? text('missingValue')
              : JSON.stringify(difference.actual),
        })}
      </span>
    ))}
    {Array.isArray(row.resolutionActions) &&
      row.resolutionActions.map((action) => (
        <span key={String(action)}>{text(`actions.${String(action)}`)}</span>
      ))}
    {Array.isArray(row.unverified) && <span>{row.unverified.map(String).join('、')}</span>}
  </Space>
);

/** One durable source, explicit database mappings, then separately reviewed writes. */
export function VersionImportSessionPanel({
  invoke,
  onPlan,
  onOperation,
  beforeWrite,
  operation,
  onAbandon,
}: Props) {
  useCurrentLocale();
  const [source, setSource] = React.useState<VersionRecord>();
  const [selection, setSelection] = React.useState<VersionSelection>(ALL_VERSION_CONTENT);
  const [directory, setDirectory] = React.useState<string>();
  const [targets, setTargets] = React.useState<VersionRecord>();
  const [sessions, setSessions] = React.useState<VersionRecord[]>([]);
  const [session, setSession] = React.useState<VersionRecord>();
  const [bindings, setBindings] = React.useState<ImportBindingDrafts>({});
  const [designTargets, setDesignTargets] = React.useState<Record<string, string>>({});
  const [designPlan, setDesignPlan] = React.useState<VersionRecord>();
  const [confirmAbandon, setConfirmAbandon] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = useDisplayMessageState();
  const sequence = React.useRef(0);
  const createRequest = React.useRef<VersionRecord | undefined>(undefined);
  const blocked = Boolean(
    operation && !['SUCCEEDED', 'ABANDONED'].includes(versionString(operation.state)),
  );
  const state = versionString(session?.state);
  const frozenSource = session
    ? session.sourceAvailable === true
      ? versionRecord(session.source)
      : undefined
    : source;
  const frozenSelection = session ? (session.selection as VersionSelection) : selection;
  const sessionId = versionString(session?.sessionId);
  const work = async (action: () => Promise<void>) => {
    setBusy(true);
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
      setBusy(false);
    }
  };
  const list = async () => setSessions(versionRows(await invoke(COMMANDS.importSessions)));
  const read = async (id: string) => {
    const request = ++sequence.current;
    const value = versionRecord(await invoke(COMMANDS.importSession, { sessionId: id }));
    if (request === sequence.current) setSession(value);
    return value;
  };
  React.useEffect(() => {
    void work(list);
    return () => {
      sequence.current++;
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
  const openSession = async (id: string) => {
    setDesignPlan(undefined);
    setBindings({});
    setDesignTargets({});
    const value = await read(id);
    if (value.sourceAvailable !== true) {
      setTargets(undefined);
      return;
    }
    setTargets(versionRecord(await invoke(COMMANDS.targetOptions)));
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
    setBindings(mapped);
  };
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
  const planDesigns = async () => {
    if (!session || !frozenSource || !targets) return;
    const currentTargets = versionRecord(await invoke(COMMANDS.targetOptions));
    setTargets(currentTargets);
    const databaseMappings = importBindingSources(frozenSource)
      .filter((row) => row.source.kind === 'service' && row.serviceType === 'D')
      .map((row) => ({
        sourceServiceId: versionString(row.nativeKey?.serviceId),
        targetServiceId: bindings[row.token]?.target.serviceId,
      }));
    const selectedTargets = [...new Set(databaseMappings.map((row) => row.targetServiceId))];
    setDesignPlan(
      versionRecord(
        await invoke(COMMANDS.importDesignPlan, {
          sessionId,
          databaseMappings,
          designTargets: selectedTargets.map((targetServiceId) => ({
            targetServiceId,
            ...(designTargets[targetServiceId!] ? { docId: designTargets[targetServiceId!] } : {}),
          })),
          expectedSessionRevision: session.sessionRevision,
          expectedRevision: currentTargets.projectRevision,
          expectedGeneration: currentTargets.generation,
        }),
      ),
    );
    await read(sessionId);
  };
  const prepareImport = async () => {
    if (!session || !frozenSource) return;
    // This is a new reviewed stage after publication, not a retry with replaced counters.
    const target = versionRecord(await invoke(COMMANDS.targetOptions));
    setTargets(target);
    const choices = importBindingChoices(frozenSource, bindings, frozenSelection).filter(
      (row) =>
        row.source.kind !== 'service' ||
        !importBindingSources(frozenSource).some(
          (sourceRow) =>
            sourceRow.source.portableKey === row.source.portableKey &&
            sourceRow.serviceType === 'D',
        ),
    );
    const command = {
      sessionId,
      moduleBindings: choices.filter((row) => row.source.kind === 'module'),
      resourceBindings: choices.filter((row) => row.source.kind !== 'module'),
      expectedRevision: target.projectRevision,
      expectedGeneration: target.generation,
    };
    const replan = async (confirmedUpdateKeys: VersionRecord[]) =>
      versionRecord(await invoke(COMMANDS.importPlan, { ...command, confirmedUpdateKeys }));
    const data = await replan([]);
    onPlan({
      kind: 'import',
      data,
      source: frozenSource,
      targets: target,
      updateKeys: versionImportUpdateKeys(frozenSource, data),
      replan,
    });
  };
  return (
    <Card title={i18n.t('package.importModule', { ns: 'pluginAppSettings' })}>
      <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
        <p>{i18n.t('package.importHelp', { ns: 'pluginAppSettings' })}</p>
        {error && <Alert type="error" showIcon title={error} />}
        <Space wrap>
          <Select
            aria-label={text('resume')}
            placeholder={text('resume')}
            value={sessionId || undefined}
            disabled={busy}
            style={{ minWidth: 260 }}
            options={sessions.map((row) => ({
              value: versionString(row.sessionId),
              label: `${versionString(row.sessionId)} · ${text(`states.${row.sessionId === sessionId ? state : versionString(row.state)}`)}`,
            }))}
            onChange={(id) => {
              if (id) void work(() => openSession(id));
            }}
          />
          <Button
            disabled={busy}
            onClick={() =>
              void work(async () => {
                await list();
                if (sessionId) await read(sessionId);
              })
            }
          >
            {text('refresh')}
          </Button>
          <Button
            disabled={busy || blocked}
            onClick={() => {
              setSession(undefined);
              setSource(undefined);
              setBindings({});
              setDesignPlan(undefined);
              createRequest.current = undefined;
            }}
          >
            {text('new')}
          </Button>
        </Space>
        {!session && (
          <>
            <Upload
              accept=".zip"
              showUploadList={false}
              beforeUpload={(file) => {
                void work(async () => {
                  setSource(undefined);
                  setSelection(ALL_VERSION_CONTENT);
                  setDirectory(undefined);
                  createRequest.current = undefined;
                  setSource(versionRecord(await invoke(COMMANDS.upload, { file })));
                  setTargets(versionRecord(await invoke(COMMANDS.targetOptions)));
                });
                return false;
              }}
            >
              <Button loading={busy} disabled={blocked}>
                {i18n.t('package.chooseZip', { ns: 'pluginAppSettings' })}
              </Button>
            </Upload>
            {source && (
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
          </>
        )}
        {session && (
          <>
            <Tag>{text(`states.${state}`)}</Tag>
            {typeof session.databaseCount === 'number' && (
              <span>{text('databaseCount', { count: session.databaseCount })}</span>
            )}
            {typeof session.usedDatabaseCount === 'number' && (
              <span>{text('usedDatabaseCount', { count: session.usedDatabaseCount })}</span>
            )}
            {!['COMPLETED', 'ABANDONED'].includes(state) && (
              <>
                <Alert type="info" showIcon title={text('resolutionHelp')} />
                <Button
                  danger
                  disabled={
                    busy ||
                    (session.sourceAvailable === false &&
                      !(session.nextActions as string[]).includes('abandon'))
                  }
                  onClick={() => setConfirmAbandon(true)}
                >
                  {text('abandon')}
                </Button>
              </>
            )}
            {state === 'ABANDONED' && <Alert type="info" showIcon title={text('abandonedHelp')} />}
            {session.sourceAvailable === false &&
              (session.nextActions as string[]).includes('query-operation') && (
                <Button
                  disabled={busy}
                  onClick={() =>
                    void work(async () => {
                      const value = await read(sessionId);
                      if (value.operation) await onOperation(versionRecord(value.operation));
                    })
                  }
                >
                  {text('reviewOperation')}
                </Button>
              )}
            {frozenSource && state === 'SOURCE_FROZEN' && (
              <>
                <VersionDatabaseMappings
                  source={frozenSource}
                  targets={targets}
                  value={bindings}
                  onChange={(value) => {
                    setBindings(value);
                    setDesignPlan(undefined);
                  }}
                />
                {[
                  ...new Set(
                    Object.values(bindings)
                      .map((row) => row.target.serviceId)
                      .filter(Boolean),
                  ),
                ].map((serviceId) => (
                  <Space key={serviceId}>
                    <span>{serviceId}</span>
                    <Select
                      aria-label={text('designTarget', { name: serviceId })}
                      allowClear
                      placeholder={text('newDesign')}
                      value={designTargets[serviceId!] ?? null}
                      style={{ minWidth: 240 }}
                      options={versionRows(targets?.designDocuments ?? []).map((row) => ({
                        value: versionString(row.docId),
                        label: versionString(row.name),
                      }))}
                      onChange={(id) => {
                        setDesignTargets((previous) => ({ ...previous, [serviceId!]: id ?? '' }));
                        setDesignPlan(undefined);
                      }}
                    />
                  </Space>
                ))}
                <Button
                  type="primary"
                  loading={busy}
                  disabled={
                    blocked ||
                    Boolean(missingDatabaseMappings(frozenSource, targets, bindings).length)
                  }
                  onClick={() => void work(planDesigns)}
                >
                  {text('previewDesigns')}
                </Button>
              </>
            )}
            {frozenSource && state === 'WAITING_PUBLICATION' && (
              <>
                <Alert type="info" showIcon title={text('publishHelp')} />
                <Button
                  disabled={busy || blocked}
                  onClick={() =>
                    void work(async () => {
                      setSession(
                        versionRecord(
                          await invoke(COMMANDS.verifyImportSchema, {
                            sessionId,
                            idempotencyKey: crypto.randomUUID(),
                          }),
                        ),
                      );
                    })
                  }
                >
                  {text('verify')}
                </Button>
              </>
            )}
            {versionRows(session.designs ?? []).length > 0 && (
              <Table
                size="small"
                pagination={false}
                rowKey={(row) => JSON.stringify(row)}
                dataSource={versionRows(session.designs ?? []).map((row) => ({
                  ...row,
                  ...versionRows(session.verification ?? []).find(
                    (proof) => proof.targetDraftId === row.targetDraftId,
                  ),
                }))}
                columns={[
                  { title: text('table'), render: (_, row) => versionString(row.tableName) },
                  { title: text('database'), dataIndex: 'targetServiceId' },
                  {
                    title: text('design'),
                    render: (_, row) => (
                      <Space orientation="vertical" size={0}>
                        <span>{versionString(row.docName)}</span>
                        <small>{versionString(row.docId)}</small>
                      </Space>
                    ),
                  },
                  { title: text('draft'), dataIndex: 'targetDraftId' },
                  { title: text('metadata'), dataIndex: 'targetMetadataTableId' },
                ]}
              />
            )}
            {versionRows(session.diagnostics ?? []).map((row, index) => (
              <Alert
                key={index}
                type={row.severity === 'ERROR' ? 'error' : 'warning'}
                showIcon
                title={versionString(row.message) || versionString(row.code)}
                description={diagnosticDetail(row)}
              />
            ))}
            {frozenSource && state === 'METADATA_VERIFIED' && (
              <>
                <Button
                  disabled={busy || blocked}
                  onClick={() =>
                    void work(async () => {
                      setTargets(versionRecord(await invoke(COMMANDS.targetOptions)));
                    })
                  }
                >
                  {text('refreshTargets')}
                </Button>
                <VersionImportBindings
                  source={frozenSource}
                  targets={targets}
                  value={bindings}
                  onChange={setBindings}
                  selection={frozenSelection}
                />
                <Button
                  type="primary"
                  loading={busy}
                  disabled={blocked}
                  onClick={() => void work(prepareImport)}
                >
                  {text('previewDrafts')}
                </Button>
              </>
            )}
            {state === 'COMPLETED' && <Alert type="success" showIcon title={text('completed')} />}
          </>
        )}
      </Space>
      <Modal
        open={confirmAbandon}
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
        open={Boolean(designPlan)}
        title={text('designPreview')}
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
          })
        }
      >
        <Alert type="info" showIcon title={text('designHelp')} />
        {versionRows(designPlan?.diagnostics ?? []).map((row, index) => (
          <Alert
            key={index}
            type={row.severity === 'ERROR' ? 'error' : 'warning'}
            title={versionString(row.message) || versionString(row.code)}
            description={diagnosticDetail(row)}
          />
        ))}
        <Table
          size="small"
          pagination={false}
          rowKey={(row) => JSON.stringify(row)}
          dataSource={versionRows(designPlan?.designs ?? [])}
          columns={[
            { title: text('table'), dataIndex: 'tableName' },
            { title: text('database'), dataIndex: 'targetServiceId' },
            { title: text('design'), dataIndex: 'docName' },
            { title: text('action'), dataIndex: 'action' },
          ]}
        />
      </Modal>
    </Card>
  );
}
