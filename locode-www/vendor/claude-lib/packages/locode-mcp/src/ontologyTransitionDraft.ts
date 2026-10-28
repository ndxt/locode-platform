interface Source {
  tableId?: string;
  serviceId?: string;
  column?: string;
}

export interface OntologyTransitionInput {
  ontologyId: string;
  objects: Array<{
    id: string;
    key: { properties: string[]; source?: Source };
    properties: Array<{ id: string; source?: Source }>;
  }>;
  lifecycles?: Array<{
    id: string;
    object: string;
    stateProperty: string;
    states?: string[];
    transitions: Array<{ id: string; action: string; from: string[]; to: string }>;
  }>;
  actions?: Array<{
    id: string;
    target: string;
    kind: string;
    effects?: Array<{ kind: string; property?: string; to?: unknown }>;
  }>;
}

function one<T>(items: T[], predicate: (item: T) => boolean, label: string): T {
  const found = items.filter(predicate);
  if (found.length !== 1) throw new Error(`Expected one ${label}; found ${found.length}`);
  return found[0]!;
}

/** Local draft fragment only. Use authorized auxiliary input; validate the selected projection below.
 * Storage names come from caller-reviewed metadata, never inferred from business labels.
 * This does not compile authorization, workflow execution, or the other action effects.
 */
export function generateOntologyTransitionDraft(
  input: OntologyTransitionInput,
  options: {
    lifecycleId: string;
    transitionId: string;
    binding: { serviceId: string; tableId: string; tableName: string };
    storedKeyExpression: string;
  },
) {
  const lifecycle = one(input.lifecycles ?? [], x => x.id === options.lifecycleId, 'lifecycle');
  const transition = one(lifecycle.transitions, x => x.id === options.transitionId, 'transition');
  const object = one(input.objects, x => x.id === lifecycle.object, 'object');
  const action = one(input.actions ?? [], x => x.id === transition.action, 'action');
  if (action.target !== object.id || action.kind !== 'command')
    throw new Error('Transition must reference a command on the same object');
  if (object.key.properties.length !== 1) throw new Error('Composite keys require a reviewed projection');
  const key = one(object.properties, x => x.id === object.key.properties[0], 'key property');
  const state = one(object.properties, x => x.id === lifecycle.stateProperty, 'state property');
  if (key.id === state.id) throw new Error('State cannot be the object key');
  if (!options.storedKeyExpression.trim()) throw new Error('Stored key expression is required');
  const states = lifecycle.states;
  if (!states?.length || !transition.from.length ||
      new Set(transition.from).size !== transition.from.length ||
      [...transition.from, transition.to].some(x => !x || !states.includes(x)))
    throw new Error('Explicit lifecycle states must contain every transition endpoint');
  if (transition.from.includes(transition.to))
    throw new Error('Self transitions require a version or separate idempotency contract');
  const effects = action.effects ?? [];
  const stateEffects = effects.filter(x => x.kind === 'state' && (!x.property || x.property === state.id));
  if (!stateEffects.length || stateEffects.some(x => x.to !== transition.to))
    throw new Error('Action effect does not match the selected state transition');
  if (effects.some(x => x.kind === 'property' && x.property === state.id))
    throw new Error('A property effect cannot independently overwrite the lifecycle state');
  if (effects.some(x => x.kind === 'property' && x.property === key.id))
    throw new Error('A transition cannot also change the object identity');
  for (const source of [object.key.source, key.source, state.source]) {
    if (!source || !options.binding.serviceId || !options.binding.tableId ||
        source.serviceId !== options.binding.serviceId || source.tableId !== options.binding.tableId)
      throw new Error('Storage binding is missing or has drifted');
  }
  const table = options.binding.tableName;
  const keyColumn = key.source!.column;
  const stateColumn = state.source!.column;
  if (keyColumn === stateColumn) throw new Error('State and key cannot map to the same storage column');
  for (const name of [table, keyColumn, stateColumn]) {
    if (!name || !/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(name))
      throw new Error('Storage identifier requires a reviewed dialect-specific projection');
  }
  const runParams: Record<string, unknown> = {
    targetState: transition.to,
    objectKey: { __type__: 'variable', value: options.storedKeyExpression },
  };
  transition.from.forEach((value, index) => { runParams[`sourceState${index}`] = value; });
  return {
    runnable: false as const,
    kind: 'sql-run' as const,
    config: {
      databaseId: options.binding.serviceId,
      runSql: `update ${table} set ${stateColumn} = :targetState where ${keyColumn} = :objectKey and ${stateColumn} in (${transition.from.map((_, i) => `:sourceState${i}`).join(', ')})`,
      runParams,
      isAppendRequestParams: false,
    },
    expectedAffectedRows: 1,
    transactionErrorPolicy: 'rollbackOnError' as const,
    trace: {
      ontologyId: input.ontologyId,
      objectId: object.id,
      lifecycleId: lifecycle.id,
      transitionId: transition.id,
      actionId: action.id,
      stateProperty: state.id,
      from: [...transition.from],
      to: transition.to,
      binding: { ...options.binding },
    },
    blockers: [
      'Authorize the current actor and bind the persisted object to the workflow task before this fragment',
      'Check affectedRows == 1 and rollback on failure in the enclosing DDE graph',
      'Verify workflow outcome, other action effects and cross-resource recovery before publication',
    ],
  };
}
