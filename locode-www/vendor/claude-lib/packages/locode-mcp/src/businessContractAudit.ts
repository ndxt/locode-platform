import Ajv from 'ajv';
import type { LocodeArtifactInput } from './types.js';

export interface BusinessContractAudit {
  artifactIndex: number;
  fileType: string;
  fileId?: string;
  findings: Array<{ code: string; path: string; message: string }>;
  runtimeVerification: string[];
}

const record = (value: unknown): value is Record<string, any> =>
  !!value && typeof value === 'object' && !Array.isArray(value);
const described = (value: unknown) => typeof value === 'string' && !!value.trim();

/** Quality diagnostics, not inferred business rules or proof of runtime behavior. Never mutates artifacts. */
export function auditBusinessContracts(artifacts: LocodeArtifactInput[]): BusinessContractAudit[] {
  return artifacts.flatMap((artifact, artifactIndex) => {
    if (!['api', 'page', 'mobile', 'react-page'].includes(artifact.fileType)) return [];
    const content = artifact.content ?? {};
    const fileId = artifact.fileId ?? (typeof content.id === 'string' ? content.id : undefined);
    const audit: BusinessContractAudit = {
      artifactIndex,
      fileType: artifact.fileType,
      ...(fileId ? { fileId } : {}),
      findings: [],
      runtimeVerification: [],
    };
    const issue = (code: string, path: string, message: string) =>
      audit.findings.push({ code, path, message });
    const inspectFields = (fields: unknown, path: string, native = false, describe = true) => {
      if (!record(fields)) return;
      for (const [name, field] of Object.entries(fields)) {
        const fieldPath = `${path}.${name}`;
        if (!record(field)) {
          issue('CONTRACT_FIELD_SCHEMA', fieldPath, 'Field descriptor is missing.');
          continue;
        }
        if (describe && !described(field.description))
          issue(
            'CONTRACT_FIELD_DESCRIPTION',
            fieldPath,
            'Describe meaning, value representation and verified constraints; distinguish display labels from submitted codes.',
          );
        const type = field[native ? 'kind' : 'type'];
        const unionType =
          !native &&
          Array.isArray(type) &&
          type.length > 0 &&
          type.every((value) =>
            ['array', 'boolean', 'integer', 'null', 'number', 'object', 'string'].includes(value),
          );
        if (!described(type) && !unionType && !Array.isArray(field.enum))
          issue(
            'CONTRACT_FIELD_TYPE',
            fieldPath,
            `Declare the actual ${native ? 'kind' : 'type'}.`,
          );
        if (field[native ? 'kind' : 'type'] === 'object' && !record(field.properties))
          issue(
            'CONTRACT_OBJECT_FIELDS',
            fieldPath,
            'Object fields are unresolved; inspect the actual payload instead of declaring an empty contract.',
          );
        inspectFields(field.properties, `${fieldPath}.properties`, native);
        if (field[native ? 'kind' : 'type'] === 'array') {
          if (!record(field.items))
            issue(
              'CONTRACT_ARRAY_ITEMS',
              fieldPath,
              'Describe the actual item schema and verified collection constraints.',
            );
          else inspectFields({ item: field.items }, `${fieldPath}.items`, native);
        }
      }
    };
    if (artifact.fileType === 'api') {
      const ext = record(content.extProps) ? content.extProps : {};
      if (!described(record(content.meta) ? content.meta.optDesc : undefined))
        issue(
          'API_PURPOSE',
          'meta.optDesc',
          'Describe the actual operation, applicable situations and known limitations for capability discovery.',
        );
      const params = Array.isArray(ext.params)
        ? Object.fromEntries(
            ext.params
              .filter(record)
              .filter((p) => typeof p.paramName === 'string')
              .map((p) => [p.paramName, p]),
          )
        : record(ext.params)
          ? ext.params
          : {};
      inspectFields(params, 'extProps.params');
      for (const [name, descriptor] of Object.entries(params))
        if (record(descriptor) && typeof descriptor.required !== 'boolean')
          issue(
            'API_REQUIREDNESS_UNRESOLVED',
            `extProps.params.${name}.required`,
            'Requiredness is not explicit. Verify actual validation and bound forms before documenting required or optional; never make every input required by default.',
          );
      const body = ext.requestBody?.schema;
      if (body) inspectFields({ schema: body }, 'extProps.requestBody');
      const graph = JSON.stringify(content.nodes ?? []);
      const paramReads = [...graph.matchAll(/__request_params\.([A-Za-z_][A-Za-z0-9_]*)/g)].map(
        (match) => match[1]!,
      );
      for (const name of new Set(paramReads))
        if (!(name in params))
          issue(
            'API_UNDECLARED_INPUT',
            `extProps.params.${name}`,
            'The graph reads this request parameter but the canonical runtime contract does not declare it.',
          );
      if (graph.includes('__request_body') && !record(body))
        issue(
          'API_BODY_CONTRACT',
          'extProps.requestBody',
          'The graph reads the request body; describe its real shape without inventing a second body envelope.',
        );
      if (!Array.isArray(ext.responses) || ext.responses.length === 0) {
        issue(
          'API_OUTPUT_CONTRACT',
          'extProps.responses',
          'Populate canonical extProps.responses as an array of { statusCode: string, schema } from confirmed evidence; inferred candidates are not saved contracts.',
        );
      } else {
        const statuses = new Set<string>();
        ext.responses.forEach((response: unknown, index: number) => {
          const path = `extProps.responses[${index}]`;
          if (!record(response)) {
            issue('API_OUTPUT_CONTRACT', path, 'Response descriptor must be an object.');
            return;
          }
          if (!described(response.statusCode)) {
            issue(
              'API_RESPONSE_STATUS',
              `${path}.statusCode`,
              'Declare a non-empty string statusCode, for example "200"; numeric codes are not the canonical descriptor type.',
            );
          } else if (statuses.has(response.statusCode)) {
            issue(
              'API_RESPONSE_STATUS_DUPLICATE',
              `${path}.statusCode`,
              'Each response statusCode must identify one canonical response schema.',
            );
          } else statuses.add(response.statusCode);
          if (!record(response.schema)) {
            issue(
              'API_OUTPUT_CONTRACT',
              `${path}.schema`,
              'Describe this response schema from confirmed payload evidence. Another response does not establish this contract.',
            );
          } else {
            // The response root is a schema container; descriptions belong to its fields/items.
            inspectFields({ schema: response.schema }, path, false, false);
          }
        });
      }
      const exampleText = record(content.meta) ? content.meta.fakeData : undefined;
      if (described(exampleText)) {
        let example: unknown;
        try {
          example = JSON.parse(exampleText);
        } catch {
          issue(
            'API_EXAMPLE_UNRESOLVED',
            'meta.fakeData',
            'The example is not JSON. Verify its actual native fake response before accepting its contract.',
          );
        }
        if (example !== undefined) {
          const response = Array.isArray(ext.responses)
            ? ext.responses.find((item: unknown) => record(item) && /^2\d\d$/.test(item.statusCode))
            : undefined;
          if (!record(response?.schema) || exampleText.includes('${')) {
            issue(
              'API_EXAMPLE_UNRESOLVED',
              'meta.fakeData',
              'The successful response schema or transformed example is unresolved. Read the native fake response; do not invent an envelope.',
            );
          } else {
            try {
              const validate = new Ajv({
                strict: false,
                allErrors: false,
                validateFormats: false,
              }).compile(response.schema);
              if (!validate(example)) {
                const error = validate.errors?.[0];
                issue(
                  'API_EXAMPLE_SCHEMA',
                  'meta.fakeData',
                  `The literal example disagrees with the first successful HTTP response schema (${error?.keyword ?? 'validation'} at ${error?.instancePath || '/'}). Compare the actual payload, including any code/data envelope; native fake output does not add one automatically.`,
                );
              }
            } catch {
              issue(
                'API_EXAMPLE_UNRESOLVED',
                'meta.fakeData',
                'The response schema could not be checked locally. Resolve its schema references and verify the native fake response before accepting the example.',
              );
            }
          }
        }
      }
      const agent = ext['x-agent'];
      const malformedEffect =
        Object.keys(ext).some((key) => key.startsWith('x-agent.')) ||
        (agent !== undefined &&
          (!record(agent) || (agent.execution !== undefined && !record(agent.execution))));
      if (malformedEffect)
        issue(
          'API_EFFECT_SHAPE',
          'extProps.x-agent',
          'Use a nested object such as { "x-agent": { "execution": { "effect": "read" } } }, with the confirmed read/write value; dotted keys are not read by the backend.',
        );
      else if (
        agent?.execution?.effect !== undefined &&
        !['read', 'write'].includes(agent.execution.effect)
      )
        issue(
          'API_EFFECT_VALUE',
          'extProps.x-agent.execution.effect',
          'The only declared effects are read or write. Unknown effects stay unresolved; do not invent none or coerce an invalid value.',
        );
      else if (!['read', 'write'].includes(agent?.execution?.effect))
        issue(
          'API_EFFECT_UNRESOLVED',
          'extProps.x-agent.execution.effect',
          'Inspect the whole graph and callees before declaring effect. Do not infer read-only from HTTP method or title.',
        );
      audit.runtimeVerification.push(
        'Compare requiredness, enum/code sources, bounds and conditional rules with actual validation nodes, database metadata and bound pages. Unknown rules must remain explicitly unresolved.',
      );
      audit.runtimeVerification.push(
        'Read back the complete saved metadata. Published runtime verification is separate from draft validation; never execute business writes just to infer a response schema.',
      );
      return [audit];
    }

    const schema = record(content.paramsSchema) ? content.paramsSchema : {};
    const fields = schema.kind === 'object' ? schema.properties : schema;
    inspectFields(fields, 'paramsSchema', true);
    if (!record(fields) || !Object.keys(fields).length)
      issue(
        'PAGE_ENTRY_CONTRACT',
        'paramsSchema',
        'No declared page inputs. Determine whether this page needs create/search defaults or a record key from the actual page; do not invent parameters for a static page.',
      );
    if (record(content.params))
      for (const name of Object.keys(content.params))
        if (!record(fields) || !(name in fields))
          issue(
            'PAGE_UNDECLARED_DEFAULT',
            `params.${name}`,
            'This default has no declared external input contract.',
          );
    if (artifact.fileType === 'react-page') {
      if (
        record(fields) &&
        Object.keys(fields).length &&
        !artifact.source?.includes('locode.params')
      )
        issue(
          'PAGE_INPUT_NOT_READ',
          'source',
          'Declared inputs have no locode.params read in this source; inspect project modules and implement the host input binding.',
        );
      audit.runtimeVerification.push(
        'Inspect TSX and project modules: initialize the existing state owner once per opening, pass props downward, preserve the existing event/action path. Source text alone cannot prove prefill or Flux compliance.',
      );
    } else {
      const strings: string[] = [];
      const initializers: Array<{ key: string; value: unknown }> = [];
      const forms: Array<{ id?: string; props?: Record<string, any> }> = [];
      const visit = (value: unknown) => {
        if (typeof value === 'string') {
          strings.push(value);
          return;
        }
        if (Array.isArray(value)) {
          value.forEach(visit);
          return;
        }
        if (!record(value)) return;
        if (value.component === 'Form') forms.push(value);
        if (value.type === 'setState' && typeof value.key === 'string')
          initializers.push({ key: value.key, value: value.value });
        Object.values(value).forEach(visit);
      };
      // Metadata descriptions do not count as executable parameter reads.
      [content.lifecycle, content.methods, content.watchers, content.body, content.dialogs].forEach(
        visit,
      );
      for (const name of Object.keys(record(fields) ? fields : {})) {
        const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        if (
          !strings.some((text) => new RegExp(`\\bparams\\.${escaped}(?![A-Za-z0-9_])`).test(text))
        )
          issue(
            'PAGE_INPUT_NOT_READ',
            `paramsSchema.${name}`,
            'No executable direct read found. Implement the declared entry parameter or inspect dynamic access explicitly; description alone does not prefill controls.',
          );
      }
      if (forms.length && record(fields) && Object.keys(fields).length) {
        for (const form of forms) {
          const binding = form.props?.initialValues;
          const stateKey =
            typeof binding === 'string'
              ? binding.match(/^\{\{\s*state\.([A-Za-z_][A-Za-z0-9_]*)\s*\}\}$/)?.[1]
              : undefined;
          if (
            !stateKey ||
            !initializers.some(
              (action) =>
                action.key === stateKey && JSON.stringify(action.value ?? '').includes('params.'),
            )
          )
            issue(
              'PAGE_PREFILL_BINDING_UNVERIFIED',
              `body.${form.id ?? 'Form'}.props.initialValues`,
              'No direct params -> setState -> stable Form.initialValues path found. Inspect lifecycle/method arguments and preserve the existing one-way flow; do not add independent input stores.',
            );
        }
      }
    }
    audit.runtimeVerification.push(
      'Open with parameters and without parameters. Confirm actual control values and normal submit payload; rerender, async dictionaries and dependent-field initialization must not overwrite user edits. Initialization never submits business.',
    );
    return [audit];
  });
}
