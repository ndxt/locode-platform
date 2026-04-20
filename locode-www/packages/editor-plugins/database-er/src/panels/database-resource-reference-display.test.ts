import { describe, expect, it } from 'vitest';
import { deriveDatabaseResourceReferenceDisplayFields } from './database-resource-reference-display';

describe('database resource reference display helpers', () => {
  it('derives host, port and instance name for mysql resources', () => {
    expect(
      deriveDatabaseResourceReferenceDisplayFields({
        serviceId: 'svc-1',
        serviceName: 'AI日志',
        dbtype: 'mysql',
        serviceUrl: 'jdbc:mysql://192.168.137.63:30308/ai?characterEncoding=UTF-8&useSSL=false',
      }),
    ).toEqual({
      databaseTypeLabel: 'MySQL',
      resolvedDbtype: 'mysql',
      host: '192.168.137.63',
      port: '30308',
      instanceName: 'ai',
      fullJdbc: 'jdbc:mysql://192.168.137.63:30308/ai?characterEncoding=UTF-8&useSSL=false',
    });
  });

  it('derives oracle service name as the instance field', () => {
    expect(
      deriveDatabaseResourceReferenceDisplayFields({
        serviceId: 'svc-2',
        serviceName: 'Oracle联调',
        dbtype: 'oracle',
        serviceUrl: 'jdbc:oracle:thin:@//10.0.0.8:1521/ORCLPDB1',
      }),
    ).toEqual({
      databaseTypeLabel: 'Oracle',
      resolvedDbtype: 'oracle',
      host: '10.0.0.8',
      port: '1521',
      instanceName: 'ORCLPDB1',
      fullJdbc: 'jdbc:oracle:thin:@//10.0.0.8:1521/ORCLPDB1',
    });
  });

  it('derives database name for postgresql resources', () => {
    expect(
      deriveDatabaseResourceReferenceDisplayFields({
        serviceId: 'svc-3',
        serviceName: '报表库',
        dbtype: 'postgresql',
        serviceUrl: 'jdbc:postgresql://10.0.0.5:5432/reporting?ssl=false',
      }),
    ).toEqual({
      databaseTypeLabel: 'PostgreSQL',
      resolvedDbtype: 'postgresql',
      host: '10.0.0.5',
      port: '5432',
      instanceName: 'reporting',
      fullJdbc: 'jdbc:postgresql://10.0.0.5:5432/reporting?ssl=false',
    });
  });

  it('derives database name for sqlserver resources', () => {
    expect(
      deriveDatabaseResourceReferenceDisplayFields({
        serviceId: 'svc-4',
        serviceName: '业务库',
        dbtype: 'sqlserver',
        serviceUrl: 'jdbc:sqlserver://10.0.0.6:1433;databaseName=erp;encrypt=false',
      }),
    ).toEqual({
      databaseTypeLabel: 'SQL Server',
      resolvedDbtype: 'sqlserver',
      host: '10.0.0.6',
      port: '1433',
      instanceName: 'erp',
      fullJdbc: 'jdbc:sqlserver://10.0.0.6:1433;databaseName=erp;encrypt=false',
    });
  });

  it('falls back to placeholders for unsupported instance parsing while keeping host and port', () => {
    expect(
      deriveDatabaseResourceReferenceDisplayFields({
        serviceId: 'svc-5',
        serviceName: '达梦',
        dbtype: 'dm',
        serviceUrl: 'jdbc:dm://10.0.0.9:5236/demo',
      }),
    ).toEqual({
      databaseTypeLabel: '达梦 DM',
      resolvedDbtype: 'dm',
      host: '10.0.0.9',
      port: '5236',
      instanceName: '--',
      fullJdbc: 'jdbc:dm://10.0.0.9:5236/demo',
    });
  });

  it('infers database type from jdbc url when backend dbtype is missing', () => {
    expect(
      deriveDatabaseResourceReferenceDisplayFields({
        serviceId: 'svc-6',
        serviceName: 'MySQL直连',
        serviceUrl: 'jdbc:mysql://127.0.0.1:3306/demo?useSSL=false',
      }),
    ).toEqual({
      databaseTypeLabel: 'MySQL',
      resolvedDbtype: 'mysql',
      host: '127.0.0.1',
      port: '3306',
      instanceName: 'demo',
      fullJdbc: 'jdbc:mysql://127.0.0.1:3306/demo?useSSL=false',
    });
  });

  it('prefers jdbc url database type when it conflicts with backend dbtype', () => {
    expect(
      deriveDatabaseResourceReferenceDisplayFields({
        serviceId: 'svc-7',
        serviceName: '冲突库',
        dbtype: 'postgresql',
        serviceUrl: 'jdbc:mysql://192.168.1.20:3306/reporting?useSSL=false',
      }),
    ).toEqual({
      databaseTypeLabel: 'MySQL',
      resolvedDbtype: 'mysql',
      host: '192.168.1.20',
      port: '3306',
      instanceName: 'reporting',
      fullJdbc: 'jdbc:mysql://192.168.1.20:3306/reporting?useSSL=false',
    });
  });

  it('falls back to backend dbtype when jdbc url cannot be parsed', () => {
    expect(
      deriveDatabaseResourceReferenceDisplayFields({
        serviceId: 'svc-8',
        serviceName: '只给了类型',
        dbtype: 'clickhouse',
        serviceUrl: 'http://db.local/not-a-jdbc-url',
      }),
    ).toEqual({
      databaseTypeLabel: 'ClickHouse',
      resolvedDbtype: 'clickhouse',
      host: '--',
      port: '--',
      instanceName: '--',
      fullJdbc: 'http://db.local/not-a-jdbc-url',
    });
  });
});
