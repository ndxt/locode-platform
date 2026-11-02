import { writeFile } from 'node:fs/promises';
import { validateGateway } from '@shenbi/schema';
import { generateOntologyQueryApiDraft } from '../src/ontologyQueryDraft.js';
import { gatewayDocumentToBackendFlow } from '../src/gatewayDraft.js';
const source = { serviceId: 'query-db', tableId: 'expense-table' };
const result = generateOntologyQueryApiDraft(
  {
    ontologyId: 'expense',
    objects: [
      {
        id: 'expense',
        key: { properties: ['id'], source },
        properties: ['id', 'owner', 'createdAt', 'amount', 'privateNote'].map((id) => ({
          id,
          source: { ...source, column: id === 'createdAt' ? 'created_at' : id },
        })),
      },
    ],
  },
  {
    objectId: 'expense',
    binding: { ...source, tableName: 'expense_record' },
    properties: ['id', 'amount', 'createdAt'],
    ownerProperty: 'owner',
    timeProperty: 'createdAt',
    pageSize: 2,
    apiId: 'expenseQuery',
    routeUrl: '/expense/query',
    timeContract: 'server-local-calendar-date',
  },
);
const validation = validateGateway(result.document);

await writeFile(
  new URL(
    '../../../../../../locode-platform-core/src/test/resources/ontology/owner-query-backend.json',
    import.meta.url,
  ),
  JSON.stringify(gatewayDocumentToBackendFlow(result.document), null, 2),
);
console.log(JSON.stringify(validation));
