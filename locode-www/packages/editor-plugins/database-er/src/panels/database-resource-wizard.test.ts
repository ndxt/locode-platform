import { describe, expect, it } from 'vitest';
import {
  buildDatabaseResourceServiceUrlPreview,
  getDatabaseResourceWizardStepTwoFieldNames,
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

  it('prefers the advanced override when advanced mode is enabled', () => {
    const values: DatabaseResourceWizardFormValues = {
      serviceName: '本地 MySQL',
      dbtype: 'mysql',
      host: '127.0.0.1',
      port: '3306',
      databaseName: 'demo',
      username: 'root',
      password: 'secret',
      advancedMode: true,
      serviceUrlOverride: 'jdbc:mysql://db.local:3307/demo?useSSL=false',
    };

    expect(resolveDatabaseResourceServiceUrl(values)).toBe(
      'jdbc:mysql://db.local:3307/demo?useSSL=false',
    );
    expect(toDatabaseResourceCreateInput(values)).toEqual({
      serviceName: '本地 MySQL',
      serviceUrl: 'jdbc:mysql://db.local:3307/demo?useSSL=false',
      username: 'root',
      password: 'secret',
      dbtype: 'mysql',
    });
  });

  it('forces unsupported database types into advanced mode validation', () => {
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
