import assert from 'node:assert/strict';
import test from 'node:test';
import {
  LOCODE_ARTIFACT_DIFF_TOOL_NAME,
  LOCODE_ARTIFACT_STAGE_TOOL_NAME,
  LOCODE_ARTIFACT_VALIDATE_TOOL_NAME,
  LOCODE_API_SAVE_CONTRACT_METADATA_TOOL_NAME,
  LOCODE_DB_CREATE_DRAFT_TABLE_TOOL_NAME,
  LOCODE_DB_PUBLISH_TABLE_TOOL_NAME,
} from '../src/toolDefinitions.js';
import { DATABASE_FIELD_TYPES } from '@shenbi/schema';
import {
  LocodeToolInputValidationError,
  validateLocodeToolInput,
} from '../src/toolInputValidation.js';

test('canonical MCP validator gives enum choices without mutation or argument echo', () => {
  const input = {
    fileId: 'api-id',
    reviewedMetadata: {
      params: [{ paramName: 'field', paramIn: 'private-invalid-input' }],
    },
  };
  assert.throws(
    () => validateLocodeToolInput(LOCODE_API_SAVE_CONTRACT_METADATA_TOOL_NAME, input),
    (error: unknown) => {
      assert.ok(error instanceof LocodeToolInputValidationError);
      assert.deepEqual(error.issues, [
        '/reviewedMetadata/params/0/paramIn must be one of ["query","path","cookie","header"]',
      ]);
      assert.equal(error.issueCount, 1);
      assert.equal(error.issuesTruncated, false);
      assert.ok(!JSON.stringify(error).includes('private-invalid-input'));
      return true;
    },
  );
  assert.equal(input.reviewedMetadata.params[0].paramIn, 'private-invalid-input');
});

test('MCP diagnostics preserve the real schema issue count while bounding and redacting the visible issues', () => {
  const input = {
    fileId: 'api-id',
    reviewedMetadata: {
      params: Array.from({ length: 6 }, (_, index) => ({
        paramName: `field${index}`,
        paramIn: 'private-rejected-value',
      })),
    },
  };
  assert.throws(
    () => validateLocodeToolInput(LOCODE_API_SAVE_CONTRACT_METADATA_TOOL_NAME, input),
    (error: unknown) => {
      assert.ok(error instanceof LocodeToolInputValidationError);
      const diagnostic = error.toDiagnostic('test');
      assert.equal(diagnostic.issueCount, 6);
      assert.equal(diagnostic.issues.length, 4);
      assert.equal(diagnostic.issuesTruncated, true);
      assert.match(diagnostic.message, /showing 4 of 6 schema issues/);
      assert.ok(!JSON.stringify(diagnostic).includes('private-rejected-value'));
      return true;
    },
  );
  assert.equal(input.reviewedMetadata.params[5]!.paramIn, 'private-rejected-value');
});

test('canonical body and non-body descriptors remain distinct and valid', () => {
  const input = {
    fileId: 'api-id',
    reviewedMetadata: {
      params: ['query', 'path', 'cookie', 'header'].map((paramIn) => ({
        paramName: 'field',
        paramIn,
      })),
      requestBody: {
        required: true,
        schema: { type: 'object', properties: { quantity: { type: 'number' } } },
      },
    },
  };
  assert.equal(validateLocodeToolInput(LOCODE_API_SAVE_CONTRACT_METADATA_TOOL_NAME, input), input);
  assert.throws(
    () =>
      validateLocodeToolInput(LOCODE_API_SAVE_CONTRACT_METADATA_TOOL_NAME, {
        ...input,
        reviewedMetadata: { params: [{ paramName: 'quantity', paramIn: 'body' }] },
      }),
    LocodeToolInputValidationError,
  );
});

test('database draft tools accept all common field types and reject unsupported aliases', () => {
  const input = {
    tableName: 'EXAMPLE',
    tableLabelName: 'Example',
    columns: DATABASE_FIELD_TYPES.map((fieldType, index) => ({
      columnName: `FIELD_${index}`,
      fieldType,
    })),
  };
  assert.equal(validateLocodeToolInput(LOCODE_DB_CREATE_DRAFT_TABLE_TOOL_NAME, input), input);
  for (const fieldType of ['list', 'number', 'VARCHAR(100)']) {
    assert.throws(
      () =>
        validateLocodeToolInput(LOCODE_DB_CREATE_DRAFT_TABLE_TOOL_NAME, {
          ...input,
          columns: [{ columnName: 'VALUE', fieldType }],
        }),
      LocodeToolInputValidationError,
    );
  }
});

test('artifact batch schemas accept tableDesign JSON only with its explicit document type', () => {
  const input = {
    artifacts: [
      {
        fileType: 'db',
        fileId: 'table-design-doc',
        name: 'tableDesign',
        path: 'tableDesign.db.json',
        docType: 'tableDesign',
        content: { type: 'database-er-module-table-design', version: 2 },
      },
    ],
  };

  for (const name of [
    LOCODE_ARTIFACT_DIFF_TOOL_NAME,
    LOCODE_ARTIFACT_VALIDATE_TOOL_NAME,
    LOCODE_ARTIFACT_STAGE_TOOL_NAME,
  ]) {
    assert.equal(validateLocodeToolInput(name, input), input);
    assert.throws(
      () =>
        validateLocodeToolInput(name, {
          artifacts: [{ ...input.artifacts[0], docType: 'ontology' }],
        }),
      LocodeToolInputValidationError,
    );
    assert.throws(
      () =>
        validateLocodeToolInput(name, {
          artifacts: [{ ...input.artifacts[0], docType: undefined }],
        }),
      LocodeToolInputValidationError,
    );
    const create = { artifacts: [{ ...input.artifacts[0], fileId: undefined }] };
    assert.equal(validateLocodeToolInput(name, create), create);
    assert.throws(
      () =>
        validateLocodeToolInput(name, {
          artifacts: [{ ...input.artifacts[0], fileType: 'page' }],
        }),
      LocodeToolInputValidationError,
    );
  }
});

test('confirmed physical table publication requires the reviewed SQL fingerprint', () => {
  const preview = {
    resourceId: 'db-1',
    tableId: 'draft-table-1',
    confirmPublish: false,
  };
  assert.equal(validateLocodeToolInput(LOCODE_DB_PUBLISH_TABLE_TOOL_NAME, preview), preview);

  const confirmed = { ...preview, confirmPublish: true };
  assert.throws(
    () => validateLocodeToolInput(LOCODE_DB_PUBLISH_TABLE_TOOL_NAME, confirmed),
    LocodeToolInputValidationError,
  );
  assert.throws(
    () =>
      validateLocodeToolInput(LOCODE_DB_PUBLISH_TABLE_TOOL_NAME, {
        ...confirmed,
        fingerprint: '',
      }),
    LocodeToolInputValidationError,
  );

  const reviewed = { ...confirmed, fingerprint: 'sha256-fingerprint' };
  assert.equal(validateLocodeToolInput(LOCODE_DB_PUBLISH_TABLE_TOOL_NAME, reviewed), reviewed);
});
