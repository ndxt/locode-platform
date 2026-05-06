import type { ComponentContract, ContractProp } from '@shenbi/schema';

type ContractPropEntry = {
  key: string;
  prop: ContractProp;
};

type ContractPropsInput = ComponentContract['props'] | Record<string, ContractProp> | undefined;

function defineContractProps(props: ContractPropsInput): ContractPropEntry[] {
  if (!props) {
    return [];
  }
  if (Array.isArray(props)) {
    return props.map((entry) => ({ key: entry.key, prop: entry.prop }));
  }
  return Object.entries(props).map(([key, prop]) => ({ key, prop }));
}

export function getContractPropEntries(
  contract: { props?: ContractPropsInput } | undefined,
): ContractPropEntry[] {
  return defineContractProps(contract?.props);
}

export function contractPropsToRecord(props: ContractPropsInput): Record<string, ContractProp> {
  const record: Record<string, ContractProp> = {};
  for (const { key, prop } of defineContractProps(props)) {
    record[key] = prop;
  }
  return record;
}
