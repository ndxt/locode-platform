import { validateDocument, type PageSchema, type SchemaNode } from '@shenbi/schema';

export interface OntologyPageInput {
  ontologyId: string;
  objects: Array<{
    id: string;
    displayName: string;
    properties: Array<{
      id: string;
      displayName: string;
      type: string;
      required?: boolean;
      enumRef?: string;
      sensitive?: string;
      derived?: boolean;
      constraints?: unknown[];
      scale?: number;
      unit?: string;
    }>;
  }>;
  valueTypes?: Array<{ id: string; type: string; values?: Array<{ id: string; label: string }> }>;
}

/** Local review projection, not a permission filter or a runnable application generator.
 * Callers must supply an authorized context; candidate models remain unconfirmed drafts.
 */
export function generateOntologyPageDrafts(input: OntologyPageInput) {
  const issues: Array<{ field: string; code: string }> = [];
  const trace: Array<{ field: string; pageId: string; nodeId: string }> = [];
  const seenObjects = new Set<string>();
  const pages: PageSchema[] = input.objects.map((object) => {
    if (!object.id || seenObjects.has(object.id)) throw new Error('对象语义标识为空或重复');
    seenObjects.add(object.id);
    const pageId = `${input.ontologyId}-${object.id}-review`;
    const seenProperties = new Set<string>();
    const children: SchemaNode[] = [];
    for (const property of object.properties) {
      if (!property.id || seenProperties.has(property.id))
        throw new Error('属性语义标识为空或重复');
      seenProperties.add(property.id);
      // Defense in depth; masked values must not become ordinary editable controls either.
      if (property.sensitive === 'hide' || property.sensitive === 'mask') continue;
      const field = `${object.id}.${property.id}`;
      const nodeId = `${pageId}-${property.id}`;
      let component: string;
      const props: NonNullable<SchemaNode['props']> = { disabled: true };
      if (
        property.scale !== undefined &&
        (!['integer', 'number', 'money'].includes(property.type) ||
          !Number.isInteger(property.scale) ||
          property.scale < 0 ||
          property.scale > 18 ||
          (property.type === 'integer' && property.scale !== 0))
      ) {
        issues.push({ field, code: 'invalid-numeric-scale' });
        continue;
      }
      switch (property.type) {
        case 'string':
        case 'objectKey':
          component = 'Input';
          break;
        case 'text':
          component = 'Input.TextArea';
          break;
        case 'integer':
          component = 'InputNumber';
          props.precision = 0;
          break;
        case 'number':
        case 'money':
          component = 'InputNumber';
          if (property.scale !== undefined) props.precision = property.scale;
          break;
        case 'date':
        case 'datetime':
          component = 'DatePicker';
          if (property.type === 'datetime') props.showTime = true;
          break;
        case 'boolean':
          component = 'Select';
          props.options = [
            { label: '是', value: true },
            { label: '否', value: false },
          ];
          break;
        case 'enum': {
          const matches = input.valueTypes?.filter((type) => type.id === property.enumRef) ?? [];
          const enumeration = matches[0];
          if (
            matches.length !== 1 ||
            enumeration?.type !== 'enum' ||
            !enumeration.values?.length ||
            new Set(enumeration.values.map((value) => value.id)).size !== enumeration.values.length
          ) {
            issues.push({ field, code: 'enum-contract-unavailable' });
            continue;
          }
          component = 'Select';
          props.options = enumeration.values.map((value) => ({
            label: value.label,
            value: value.id,
          }));
          break;
        }
        default:
          issues.push({ field, code: 'unsupported-property-type' });
          continue;
      }
      if (property.constraints?.length) issues.push({ field, code: 'constraints-not-projected' });
      if (property.derived) issues.push({ field, code: 'computed-contract-not-projected' });
      children.push({
        id: nodeId,
        component: 'Form.Item',
        props: {
          name: property.id,
          label: property.displayName,
          required: property.required === true,
          ...(property.unit ? { extra: `单位：${property.unit}` } : {}),
        },
        children: [{ id: `${nodeId}-control`, component, props }],
      });
      trace.push({ field, pageId, nodeId });
    }
    return {
      id: pageId,
      name: `${object.displayName}（模型评审草稿）`,
      surface: 'page',
      body: {
        id: `${pageId}-form`,
        component: 'Form',
        props: { layout: 'vertical', disabled: true },
        children,
      },
    };
  });
  return {
    kind: 'ontology-page-review-drafts' as const,
    runnable: false as const,
    pages,
    trace,
    issues,
    validation: pages.map((page) => ({
      pageId: page.id,
      issues: validateDocument({ kind: 'page', content: page }),
    })),
  };
}
