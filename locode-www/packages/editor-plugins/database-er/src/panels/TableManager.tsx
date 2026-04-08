import React, { useState } from 'react';
import { Tabs, Table, Button, Input, Select, Checkbox, Space } from 'antd';
import { X, ExternalLink, Play, Plus, Trash2 } from 'lucide-react';
import type { TableNode, ColumnDef } from '../types';

export interface TableManagerProps {
  node: TableNode;
  onClose: () => void;
}

export function TableManager({ node, onClose }: TableManagerProps) {
  const [activeTab, setActiveTab] = useState('structure');
  
  // Manage columns locally for the mockup
  const [columns, setColumns] = useState<ColumnDef[]>(node.data.columns);
  const [sqlQuery, setSqlQuery] = useState(`SELECT * FROM ${node.data.tableName} LIMIT 100;`);
  
  // Data State Mockup
  const mockDataRows = [
    { id: 1, name: 'Alice', role: 'Admin' },
    { id: 2, name: 'Bob', role: 'Editor' },
  ];
  
  const handleAddColumn = () => {
    setColumns([...columns, { name: 'new_field', type: 'VARCHAR(50)' }]);
  };
  
  const handleRemoveColumn = (name: string) => {
    setColumns(columns.filter(c => c.name !== name));
  };
  
  const generateDDL = () => {
    let ddl = `CREATE TABLE ${node.data.tableName} (\n`;
    columns.forEach((col, i) => {
      ddl += `  ${col.name} ${col.type}`;
      if (col.notNull || col.isPrimaryKey) ddl += ' NOT NULL';
      if (col.autoIncrement) ddl += ' AUTO_INCREMENT';
      if (col.defaultValue) ddl += ` DEFAULT '${col.defaultValue}'`;
      if (col.comment) ddl += ` COMMENT '${col.comment}'`;
      
      if (col.isPrimaryKey) ddl += ' PRIMARY KEY';
      if (i < columns.length - 1) ddl += ',\n';
    });
    ddl += '\n);';
    return ddl;
  };

  const structureGridColumns = [
    {
      title: 'Status',
      dataIndex: 'syncState',
      key: 'syncState',
      width: 80,
      render: (val: string) => {
        if (!val || val === 'synced') return null;
        if (val === 'added') return <span style={{color: '#52c41a', fontSize: '12px'}}>[+] New</span>;
        if (val === 'modified') return <span style={{color: '#faad14', fontSize: '12px'}}>[*] Edit</span>;
        if (val === 'deleted') return <span style={{color: '#f5222d', fontSize: '12px'}}>[-] Del</span>;
        return null;
      }
    },
    {
      title: 'Name',
      dataIndex: 'name',
      key: 'name',
      render: (text: string, record: ColumnDef, index: number) => (
        <Input 
          value={text} 
          size="small"
          onChange={(e: React.ChangeEvent<HTMLInputElement>) => {
            const next = [...columns];
            next[index] = { ...next[index], name: e.target.value } as ColumnDef;
            setColumns(next);
          }} 
        />
      )
    },
    {
      title: 'Type',
      dataIndex: 'type',
      key: 'type',
      width: 150,
      render: (text: string, record: ColumnDef, index: number) => (
        <Select
          value={text}
          size="small"
          style={{ width: '100%' }}
          options={[
            { value: 'INT', label: 'INT' },
            { value: 'VARCHAR(20)', label: 'VARCHAR(20)' },
            { value: 'VARCHAR(50)', label: 'VARCHAR(50)' },
            { value: 'TEXT', label: 'TEXT' },
            { value: 'DATE', label: 'DATE' },
            { value: 'DATETIME', label: 'DATETIME' },
          ]}
          onChange={(val: string) => {
            const next = [...columns];
            next[index] = { ...next[index], type: val } as ColumnDef;
            setColumns(next);
          }}
        />
      )
    },
    {
      title: 'Primary Key',
      dataIndex: 'isPrimaryKey',
      key: 'isPrimaryKey',
      width: 100,
      render: (val: boolean, record: ColumnDef, index: number) => (
        <Checkbox 
          checked={val} 
          onChange={(e: any) => {
            const next = [...columns];
            next[index] = { ...next[index], isPrimaryKey: e.target.checked } as ColumnDef;
            setColumns(next);
          }}
        />
      )
    },
    {
      title: 'Not Null',
      dataIndex: 'notNull',
      key: 'notNull',
      width: 80,
      render: (val: boolean, record: ColumnDef, index: number) => (
        <Checkbox 
          checked={val} 
          onChange={(e: any) => {
            const next = [...columns];
            next[index] = { ...next[index], notNull: e.target.checked } as ColumnDef;
            setColumns(next);
          }}
        />
      )
    },
    {
      title: 'Auto Inc',
      dataIndex: 'autoIncrement',
      key: 'autoIncrement',
      width: 80,
      render: (val: boolean, record: ColumnDef, index: number) => (
        <Checkbox 
          checked={val} 
          disabled={!record.isPrimaryKey || record.type !== 'INT'}
          onChange={(e: any) => {
            const next = [...columns];
            next[index] = { ...next[index], autoIncrement: e.target.checked } as ColumnDef;
            setColumns(next);
          }}
        />
      )
    },
    {
      title: 'Default',
      dataIndex: 'defaultValue',
      key: 'defaultValue',
      width: 120,
      render: (text: string, record: ColumnDef, index: number) => (
        <Input 
          value={text} 
          size="small"
          placeholder="NULL"
          onChange={(e: React.ChangeEvent<HTMLInputElement>) => {
            const next = [...columns];
            next[index] = { ...next[index], defaultValue: e.target.value } as ColumnDef;
            setColumns(next);
          }} 
        />
      )
    },
    {
      title: 'Comment',
      dataIndex: 'comment',
      key: 'comment',
      width: 180,
      render: (text: string, record: ColumnDef, index: number) => (
        <Input 
          value={text} 
          size="small"
          placeholder="Description"
          onChange={(e: React.ChangeEvent<HTMLInputElement>) => {
            const next = [...columns];
            next[index] = { ...next[index], comment: e.target.value } as ColumnDef;
            setColumns(next);
          }} 
        />
      )
    },
    {
      title: 'Actions',
      key: 'action',
      width: 80,
      render: (_: any, record: ColumnDef) => (
        <Button size="small" type="text" danger icon={<Trash2 size={14} />} onClick={() => handleRemoveColumn(record.name)} />
      )
    }
  ];

  return (
    <div 
      className="er-table-drawer" 
      style={{
        position: 'absolute',
        bottom: 0,
        left: 0,
        right: 0,
        height: '60%',
        minHeight: '400px',
        background: 'var(--color-surface)',
        borderTop: '1px solid var(--color-border)',
        boxShadow: '0 -4px 12px rgba(0,0,0,0.1)',
        zIndex: 100,
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      {/* Header */}
      <div style={{
          padding: '12px 16px',
          borderBottom: '1px solid var(--color-border)',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          background: 'var(--color-surface-sunken)',
      }}>
        <h3 style={{ margin: 0, fontSize: '14px', fontWeight: 600 }}>
          {node.data.tableName} - Navicat Style Editor
        </h3>
        <div style={{ display: 'flex', gap: '8px' }}>
          <button 
            title="Open in Full Tab"
            style={{ background: 'none', border: 'none', color: 'var(--color-primary)', cursor: 'pointer' }}
          >
            <ExternalLink size={16} />
          </button>
          <button 
            onClick={onClose}
            style={{ background: 'none', border: 'none', color: 'var(--color-text-muted)', cursor: 'pointer' }}
          >
            <X size={16} />
          </button>
        </div>
      </div>

      {/* Body with Antd Tabs */}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', padding: '0 16px', overflow: 'hidden' }}>
        <Tabs 
          activeKey={activeTab} 
          onChange={setActiveTab}
          style={{ flex: 1, display: 'flex', flexDirection: 'column' }}
          items={[
            {
              key: 'structure',
              label: 'Structure',
              children: (
                <div style={{ display: 'flex', gap: '16px', height: '100%', paddingBottom: '16px' }}>
                  <div style={{ flex: 2, overflowY: 'auto' }}>
                    <div style={{ marginBottom: '8px' }}>
                      <Button size="small" type="primary" icon={<Plus size={14}/>} onClick={handleAddColumn}>
                        Add Field
                      </Button>
                    </div>
                    <Table 
                      dataSource={columns} 
                      columns={structureGridColumns} 
                      rowKey="name"
                      pagination={false}
                      size="small"
                      bordered
                    />
                  </div>
                  <div style={{ flex: 1, borderLeft: '1px solid var(--color-border)', paddingLeft: '16px', display: 'flex', flexDirection: 'column' }}>
                    <h4 style={{ margin: '0 0 8px 0', fontSize: '13px' }}>DDL Preview</h4>
                    <textarea 
                      readOnly 
                      value={generateDDL()}
                      style={{ 
                        flex: 1, width: '100%', resize: 'none', 
                        fontFamily: 'monospace', fontSize: '12px', 
                        background: 'var(--color-surface-sunken)', border: '1px solid var(--color-border)',
                        padding: '8px', color: 'var(--color-text)'
                      }}
                    />
                  </div>
                </div>
              )
            },
            {
              key: 'data',
              label: 'Data',
              children: (
                <div style={{ display: 'flex', flexDirection: 'column', height: '100%', paddingBottom: '16px' }}>
                  {/* Top: SQL Area */}
                  <div style={{ height: '30%', minHeight: '120px', display: 'flex', flexDirection: 'column', marginBottom: '16px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px' }}>
                      <span style={{ fontWeight: 600, fontSize: '13px' }}>SQL Query</span>
                      <Button size="small" type="primary" icon={<Play size={12}/>}>Run</Button>
                    </div>
                    <textarea 
                      value={sqlQuery}
                      onChange={e => setSqlQuery(e.target.value)}
                      style={{
                        flex: 1, width: '100%', resize: 'none',
                        fontFamily: 'monospace', fontSize: '13px',
                        background: 'var(--color-surface-hover)', border: '1px solid var(--color-border)',
                        padding: '8px', color: 'var(--color-text)'
                      }}
                    />
                  </div>
                  
                  {/* Bottom: Data Grid */}
                  <div style={{ flex: 1, overflowY: 'auto', border: '1px solid var(--color-border)' }}>
                     {/* Simplified Data Grid mockup */}
                     <Table 
                        dataSource={mockDataRows}
                        columns={[
                          { title: 'id', dataIndex: 'id', key: 'id', filters: [{ text: '1', value: 1 }], onFilter: (value: any, record: any) => record.id === value },
                          { title: 'name', dataIndex: 'name', key: 'name' },
                          { title: 'role', dataIndex: 'role', key: 'role' }
                        ]}
                        rowKey="id"
                        size="small"
                        pagination={false}
                     />
                  </div>
                </div>
              )
            }
          ]}
        />
      </div>
    </div>
  );
}
