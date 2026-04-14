import { describe, expect, it } from 'vitest';
import {
  buildDatabaseResourceServiceUrlPreview,
  createDatabaseResourceWizardValuesFromDetail,
  createInitialDatabaseResourceWizardValues,
  getDatabaseResourceWizardStepTwoFieldNames,
  parseDatabaseResourceServiceUrl,
  resolveDatabaseResourceServiceUrl,
  supportsStructuredConnection,
  toDatabaseResourceCreateInput,
  validateDatabaseResourceWizardStepTwo,
  type DatabaseResourceWizardFormValues,
} from './database-resource-wizard';

describe('database resource wizard helpers', () => {
  it('builds JDBC previews for structured database types', () => {
    expect(
      buildDatabaseResourceServiceUrlPreview({
        dbtype: 'mysql',
        host: '127.0.0.1',
        port: '3306',
        databaseName: 'demo',
      }),
    ).toBe('jdbc:mysql://127.0.0.1:3306/demo');

    expect(
      buildDatabaseResourceServiceUrlPreview({
        dbtype: 'postgresql',
        host: '127.0.0.1',
        port: '5432',
        databaseName: 'demo',
      }),
    ).toBe('jdbc:postgresql://127.0.0.1:5432/demo');

    expect(
      buildDatabaseResourceServiceUrlPreview({
        dbtype: 'oracle',
        host: '127.0.0.1',
        port: '1521',
        oracleServiceName: 'ORCLPDB1',
      }),
    ).toBe('jdbc:oracle:thin:@//127.0.0.1:1521/ORCLPDB1');

    expect(
      buildDatabaseResourceServiceUrlPreview({
        dbtype: 'sqlserver',
        host: '127.0.0.1',
        port: '1433',
        databaseName: 'demo',
      }),
    ).toBe('jdbc:sqlserver://127.0.0.1:1433;databaseName=demo');
  });

  it('seeds mysql with default connection params and appends them to the preview url', () => {
    const initialValues = createInitialDatabaseResourceWizardValues();

    expect(initialValues.connectionParams).toEqual([
      { key: 'characterEncoding', value: 'UTF-8' },
      { key: 'useSSL', value: 'false' },
      { key: 'useUnicode', value: 'true' },
      { key: 'serverTimezone', value: 'UTC' },
    ]);

    expect(
      buildDatabaseResourceServiceUrlPreview({
        ...initialValues,
        host: '192.168.137.63',
        port: '30308',
        databaseName: 'ai',
      }),
    ).toBe(
      'jdbc:mysql://192.168.137.63:30308/ai?characterEncoding=UTF-8&useSSL=false&useUnicode=true&serverTimezone=UTC',
    );
  });

  it('parses a jdbc url into structured host, database and params', () => {
    expect(
      parseDatabaseResourceServiceUrl(
        'jdbc:mysql://192.168.137.63:30308/ai?characterEncoding=UTF-8&useSSL=false&useUnicode=true&serverTimezone=UTC',
      ),
    ).toEqual({
      dbtype: 'mysql',
      host: '192.168.137.63',
      port: '30308',
      databaseName: 'ai',
      connectionParams: [
        { key: 'characterEncoding', value: 'UTF-8' },
        { key: 'useSSL', value: 'false' },
        { key: 'useUnicode', value: 'true' },
        { key: 'serverTimezone', value: 'UTC' },
      ],
    });

    expect(
      parseDatabaseResourceServiceUrl(
        'jdbc:sqlserver://127.0.0.1:1433;databaseName=demo;encrypt=true;trustServerCertificate=true',
      ),
    ).toEqual({
      dbtype: 'sqlserver',
      host: '127.0.0.1',
      port: '1433',
      databaseName: 'demo',
      connectionParams: [
        { key: 'encrypt', value: 'true' },
        { key: 'trustServerCertificate', value: 'true' },
      ],
    });
  });

  it('hydrates edit form values from an existing resource detail', () => {
    expect(
      createDatabaseResourceWizardValuesFromDetail({
        serviceName: '测试数据库',
        dbtype: 'mysql',
        serviceDesc: '用于联调',
        serviceUrl:
          'jdbc:mysql://192.168.137.63:30308/ai?characterEncoding=UTF-8&useSSL=false',
        username: 'root',
        password: 'secret',
      }),
    ).toEqual({
      serviceName: '测试数据库',
      dbtype: 'mysql',
      serviceDesc: '用于联调',
      host: '192.168.137.63',
      port: '30308',
      databaseName: 'ai',
      username: 'root',
      password: 'secret',
      serviceUrlOverride:
        'jdbc:mysql://192.168.137.63:30308/ai?characterEncoding=UTF-8&useSSL=false',
      connectionParams: [
        { key: 'characterEncoding', value: 'UTF-8' },
        { key: 'useSSL', value: 'false' },
      ],
    });
  });

  it('uses the single jdbc field when it is present', () => {
    const values: DatabaseResourceWizardFormValues = {
      serviceName: '本地 MySQL',
      dbtype: 'mysql',
      username: 'root',
      password: 'secret',
      serviceUrlOverride: 'jdbc:mysql://db.local:3307/demo?useSSL=false',
    };

    expect(resolveDatabaseResourceServiceUrl(values)).toBe(
      'jdbc:mysql://db.local:3307/demo?useSSL=false',
    );
    expect(validateDatabaseResourceWizardStepTwo(values)).toEqual([]);
    expect(toDatabaseResourceCreateInput(values)).toEqual({
      serviceName: '本地 MySQL',
      serviceUrl: 'jdbc:mysql://db.local:3307/demo?useSSL=false',
      username: 'root',
      password: 'secret',
      dbtype: 'mysql',
    });
  });

  it('forces unsupported database types to use jdbc input', () => {
    expect(supportsStructuredConnection('mysql')).toBe(true);
    expect(supportsStructuredConnection('clickhouse')).toBe(false);
    expect(
      getDatabaseResourceWizardStepTwoFieldNames({
        dbtype: 'clickhouse',
      }),
    ).toEqual(['serviceUrlOverride', 'username', 'password']);
    expect(
      validateDatabaseResourceWizardStepTwo({
        dbtype: 'clickhouse',
        username: 'default',
        password: 'secret',
      }),
    ).toEqual(['serviceUrlOverride']);
  });
});
