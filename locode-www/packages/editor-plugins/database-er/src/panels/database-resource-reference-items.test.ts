import { describe, expect, it } from 'vitest';
import { buildDatabaseResourceReferenceItems } from './database-resource-reference-items';

describe('database resource reference items helpers', () => {
  it('filters out already bound resources and adds derived display fields', () => {
    expect(
      buildDatabaseResourceReferenceItems(
        [
          {
            serviceId: 'svc-bound-1',
            serviceName: '已绑定 PostgreSQL',
            dbtype: 'postgresql',
            draftFileId: 'file-1',
          },
        ],
        [
          {
            serviceId: 'svc-bound-1',
            serviceName: '已绑定 PostgreSQL',
            dbtype: 'postgresql',
            serviceUrl: 'jdbc:postgresql://10.0.0.5:5432/reporting',
          },
          {
            serviceId: 'svc-ref-1',
            serviceName: '共享 MySQL',
            dbtype: 'mysql',
            serviceUrl: 'jdbc:mysql://10.0.0.6:3306/demo?useSSL=false',
          },
        ],
      ),
    ).toEqual([
      {
        serviceId: 'svc-ref-1',
        serviceName: '共享 MySQL',
        dbtype: 'mysql',
        serviceUrl: 'jdbc:mysql://10.0.0.6:3306/demo?useSSL=false',
        databaseTypeLabel: 'MySQL',
        resolvedDbtype: 'mysql',
        host: '10.0.0.6',
        port: '3306',
        instanceName: 'demo',
        fullJdbc: 'jdbc:mysql://10.0.0.6:3306/demo?useSSL=false',
      },
    ]);
  });

  it('keeps unique referenceable resources in backend order', () => {
    expect(
      buildDatabaseResourceReferenceItems(
        [],
        [
          {
            serviceId: 'svc-1',
            serviceName: 'A',
            dbtype: 'mysql',
            serviceUrl: 'jdbc:mysql://10.0.0.1:3306/a',
          },
          {
            serviceId: 'svc-1',
            serviceName: 'A-dup',
            dbtype: 'mysql',
            serviceUrl: 'jdbc:mysql://10.0.0.1:3306/a',
          },
          {
            serviceId: 'svc-2',
            serviceName: 'B',
            dbtype: 'oracle',
            serviceUrl: 'jdbc:oracle:thin:@//10.0.0.2:1521/ORCL',
          },
        ],
      ).map((item) => item.serviceId),
    ).toEqual(['svc-1', 'svc-2']);
  });
});
