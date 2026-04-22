import { getContractPropEntries } from './contract';

function deepCloneValue(value) {
    if (value === undefined) {
        return value;
    }
    if (typeof structuredClone === 'function') {
        return structuredClone(value);
    }
    return JSON.parse(JSON.stringify(value));
}
function createNodeId(componentType) {
    const normalized = componentType
        .replace(/[^a-zA-Z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .toLowerCase() || 'node';
    const randomSuffix = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID().slice(0, 8)
        : Math.random().toString(36).slice(2, 10);
    return `${normalized}-${randomSuffix}`;
}
function resolveDefaultPropValue(prop) {
    if (!prop || !Object.prototype.hasOwnProperty.call(prop, 'default')) {
        return undefined;
    }
    return deepCloneValue(prop.default);
}
export function createSchemaNodeFromContract(contract, options = {}) {
    const props = getContractPropEntries(contract).reduce((acc, { key, prop }) => {
        const defaultValue = resolveDefaultPropValue(prop);
        if (defaultValue !== undefined) {
            acc[key] = defaultValue;
        }
        return acc;
    }, {});
    const node = {
        id: options.id ?? createNodeId(contract.componentType),
        component: contract.componentType,
    };
    if (Object.keys(props).length > 0) {
        node.props = props;
    }
    if (contract.children
        && Object.prototype.hasOwnProperty.call(contract.children, 'default')) {
        node.children = deepCloneValue(contract.children.default);
        return node;
    }
    if (contract.children
        && ['node', 'nodes', 'mixed'].includes(contract.children.type)) {
        node.children = [];
    }
    return node;
}
