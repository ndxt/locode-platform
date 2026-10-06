import { erText, useErLocale, useErMessageState } from '../i18n';
import { useEffect, useRef, useState } from 'react';
import { Alert, Modal, Select, Table } from 'antd';
import type { DatabaseResourceSummary, DatabaseSchemaBundle } from '../types';

export function DesignResourcePicker({
  execute,
  onAdd,
  onClose,
}: {
  execute(command: string, payload?: unknown): unknown | Promise<unknown>;
  onAdd(resource: DatabaseResourceSummary, names: string[], bundle: DatabaseSchemaBundle): void;
  onClose(): void;
}) {
  useErLocale();
  const [resources, setResources] = useState<DatabaseResourceSummary[]>([]);
  const [resourceId, setResourceId] = useState<string>();
  const [tables, setTables] = useState<Array<{ tableName: string; label?: string }>>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useErMessageState('');
  const epoch = useRef(0);
  useEffect(() => {
    let active = true;
    Promise.resolve(execute('locode.database.listResources'))
      .then((result) => {
        if (active)
          setResources((result as { resources: DatabaseResourceSummary[] })?.resources ?? []);
      })
      .catch((error) => {
        if (active) setError(String(error));
      });
    return () => {
      active = false;
      epoch.current++;
    };
  }, [execute]);
  async function select(id: string) {
    const generation = ++epoch.current;
    setResourceId(id);
    setSelected([]);
    setTables([]);
    setBusy(true);
    setError('');
    try {
      const rows = await execute('locode.database.listDesignTables', { resourceId: id });
      if (generation === epoch.current) setTables(rows as typeof tables);
    } catch (error) {
      if (generation === epoch.current) setError(String(error));
    } finally {
      if (generation === epoch.current) setBusy(false);
    }
  }
  async function add() {
    const resource = resources.find((item) => item.serviceId === resourceId);
    if (!resource || busy) return;
    const generation = ++epoch.current;
    setBusy(true);
    setError('');
    try {
      const bundle = await execute('locode.database.loadDesignTables', {
        resourceId,
        tableNames: selected,
      });
      if (generation !== epoch.current) return;
      onAdd(resource, selected, bundle as DatabaseSchemaBundle);
      onClose();
    } catch (error) {
      if (generation === epoch.current) setError(String(error));
    } finally {
      if (generation === epoch.current) setBusy(false);
    }
  }
  return (
    <Modal
      open
      title={erText('ui.addDatabaseTablesToTheDesignFile')}
      onCancel={onClose}
      onOk={() => void add()}
      confirmLoading={busy}
      okText={erText('ui.addToDesign')}
      okButtonProps={{ disabled: !resourceId || busy }}
    >
      {error && <Alert type="error" message={error} />}
      <Select
        style={{ width: '100%' }}
        aria-label={erText('ui.selectDatabase')}
        placeholder={erText('ui.selectDatabase')}
        value={resourceId}
        options={resources.map((item) => ({ value: item.serviceId, label: item.serviceName }))}
        onChange={(id) => {
          if (id) void select(id);
        }}
      />
      <Table
        size="small"
        loading={busy}
        rowKey="tableName"
        dataSource={tables}
        pagination={{ pageSize: 10 }}
        columns={[
          { title: erText('ui.tableName'), dataIndex: 'tableName' },
          { title: erText('ui.description'), dataIndex: 'label' },
        ]}
        rowSelection={{
          selectedRowKeys: selected,
          onChange: (keys) => setSelected(keys.map(String)),
          preserveSelectedRowKeys: true,
        }}
      />
      <p>{erText('ui.addAnEmptyDatabaseOrReferencesToSelectedTablesSavingTheDesign')}</p>
    </Modal>
  );
}
