import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { connect } from './backend.mjs';
import {
  canonicalJson,
  comparePublishedContract,
  missingSchemaDescriptions,
} from './contract-verification.mjs';

const outputPath = process.argv[2];
assert.ok(outputPath, 'Explicit output path required');
const ids = [
  '6367092985e478d8bb1ac7',
  '6ee970ec815ef310114b71',
  'd6f05a9de92ef7e83de493',
  'adba441d42e44a31fbc274',
  '22d3b27f0db265df9ea2ed',
  '322857e86c216686fdae36',
  'a611b540138b4fd0e3676e',
];
const { service, client } = await connect();
const publication = async () => {
  const rows = await client.request('/dde/info/publication-status', {
    query: { applicationId: 'TestOnt01' },
  });
  assert.ok(Array.isArray(rows), 'Publication inventory is not a complete array');
  return new Map(
    rows.filter((row) => ids.includes(row.optApiId)).map((row) => [row.optApiId, row]),
  );
};
const before = await publication();
const records = [];
for (let i = 0; i < ids.length; i += 3) {
  records.push(
    ...(await Promise.all(
      ids.slice(i, i + 3).map(async (fileId) => {
        const record = {
          fileId,
          readAt: new Date().toISOString(),
          readback: 'unverified',
          semanticAcceptance: null,
          runtimeAcceptance: null,
        };
        try {
          const context = await service.readApiContractContext({ fileId });
          const staticResult = await service.validateApiStatic({ fileId });
          const metadata = context.canonicalMetadata;
          const responses = Array.isArray(metadata.responses) ? metadata.responses : [];
          Object.assign(record, {
            readback: 'observed',
            method: context.api.method,
            canonicalMetadataSha256: createHash('sha256')
              .update(canonicalJson(metadata))
              .digest('hex'),
            staticValidation: {
              ok: staticResult.ok,
              issueCount: staticResult.issues.length,
            },
            descriptors: {
              optDescPresent:
                typeof metadata.optDesc === 'string' && metadata.optDesc.trim().length > 0,
              parameterCount: Array.isArray(metadata.params) ? metadata.params.length : null,
              requestSchemaPresent: Boolean(metadata.requestBody?.schema),
              responseCount: responses.length,
              // HTTP status alone cannot classify a business error inside an HTTP 200 envelope.
              declaredErrorHttpStatusPresent: responses.some(
                (item) => Number(item.statusCode) >= 400,
              ),
              businessErrorContractAcceptance: null,
              missingResponseSchemaCount: responses.filter((item) => !item.schema).length,
              missingFieldDescriptions: [
                ...(metadata.requestBody?.schema
                  ? missingSchemaDescriptions(metadata.requestBody.schema, '$.requestBody.schema')
                  : []),
                ...responses.flatMap((item, index) =>
                  missingSchemaDescriptions(item.schema, `$.responses[${index}].schema`),
                ),
              ],
              fakeDataPresent:
                typeof metadata.fakeData === 'string' && metadata.fakeData.trim().length > 0,
            },
            inference: {
              warningCount: context.warnings.length,
              unresolvedNodeCount: context.unresolvedNodes.length,
            },
          });
          let document;
          try {
            document = await client.request(`/dde/meta/${fileId}`);
            record.dynamicDocument = {
              readback: 'observed',
              sha256: createHash('sha256').update(canonicalJson(document)).digest('hex'),
              warningCount: document.warnings?.length ?? null,
            };
          } catch (error) {
            record.dynamicDocument = {
              readback: 'failed',
              errorType: error.name,
              httpStatus: error.httpStatus ?? null,
              businessCode: error.businessCode ?? null,
            };
          }
          try {
            const tool = await client.request(`/dde/meta/mcp-tools/${fileId}`, {
              query: { topUnit: 'Toftxj8v', applicationId: 'TestOnt01' },
            });
            record.mcp = {
              readback: 'observed',
              sha256: createHash('sha256').update(canonicalJson(tool)).digest('hex'),
              semanticAgreement: null,
            };
          } catch (error) {
            record.mcp = {
              readback: 'failed',
              errorType: error.name,
              httpStatus: error.httpStatus ?? null,
              businessCode: error.businessCode ?? null,
            };
          }
          return { record, metadata, document };
        } catch (error) {
          Object.assign(record, {
            readback: 'failed',
            errorType: error.name,
            httpStatus: error.httpStatus ?? null,
            businessCode: error.businessCode ?? null,
          });
          return { record };
        }
      }),
    )),
  );
}
const after = await publication();
const artifacts = records.map(({ record, metadata, document }) => ({
  ...record,
  publicationBefore: before.get(record.fileId) ?? null,
  publicationAfter: after.get(record.fileId) ?? null,
  ...(metadata
    ? comparePublishedContract(
        metadata,
        document,
        before.get(record.fileId),
        after.get(record.fileId),
      )
    : {}),
}));
const report = {
  caseId: 'VERTICAL-001',
  observedAt: new Date().toISOString(),
  apiDenominator: ids,
  artifacts,
  boundaries: [
    'All seven preallocated API IDs remain in the denominator, including missing targets.',
    'Read-only independent backend collection; no generation, publication, permission change or business execution.',
    'Publication before/after guards concurrent versions, not an atomic multi-artifact transaction.',
    'Contract delivery equality and static validation do not establish contract semantics, actor permissions or runtime quality.',
    'MCP visibility is evaluated only for the observer account; no other actor access is inferred.',
  ],
};
await writeFile(outputPath, JSON.stringify(report, null, 2) + '\n');
console.log(
  JSON.stringify(
    artifacts.map((item) => ({
      fileId: item.fileId,
      readback: item.readback,
      status: item.publicationAfter?.status ?? null,
      stable: item.stablePublication ?? null,
      static: item.staticValidation?.ok ?? null,
      descriptionsMissing: item.descriptors?.missingFieldDescriptions.length ?? null,
      agreement: item.metadataAgreement ?? null,
      mcp: item.mcp?.readback ?? null,
    })),
    null,
    2,
  ),
);
