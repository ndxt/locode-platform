export const COMPONENT_CONTRACT_V1_VERSION = '1.0.0';

export function defineContractProps(props) {
  if (!props) {
    return [];
  }
  if (Array.isArray(props)) {
    return props.map((entry) => ({ key: entry.key, prop: entry.prop }));
  }
  return Object.entries(props).map(([key, prop]) => ({ key, prop }));
}

export function contractPropsToRecord(props) {
  const record = {};
  for (const { key, prop } of defineContractProps(props)) {
    record[key] = prop;
  }
  return record;
}

export function getContractPropEntries(contract) {
  return defineContractProps(contract?.props);
}

export function getContractProp(contract, key) {
  return contractPropsToRecord(contract?.props)[key];
}
