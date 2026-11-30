import type {
  ComponentContract,
  ContractEnumValue,
  ContractProp,
  ContractPropSetterConfig,
} from '../types/contract';
import type { ActionContract, ActionParamDef } from '../types/action-contract';
import { getContractPropEntries } from '../types/contract';
import zhPage from './display/locales/zh-CN/page.json';
import zhMobile from './display/locales/zh-CN/mobile.json';
import zhGateway from './display/locales/zh-CN/gateway.json';
import zhAction from './display/locales/zh-CN/action.json';
import enPage from './display/locales/en-US/page.json';
import enMobile from './display/locales/en-US/mobile.json';
import enGateway from './display/locales/en-US/gateway.json';
import enAction from './display/locales/en-US/action.json';

export type ContractDisplayLocale = 'zh-CN' | 'en-US';
export type ContractDisplayDomain =
  | 'page'
  | 'mobile'
  | 'gateway'
  | 'action'
  | 'logicFlow'
  | 'workflow'
  | 'databaseEr';
export type ContractDisplayCatalog = Record<string, Record<string, string>>;
export type ContractDisplayResources = Record<ContractDisplayLocale, ContractDisplayCatalog>;

export const contractDisplayResources: ContractDisplayResources = {
  'zh-CN': {
    ...zhPage,
    ...zhMobile,
    ...zhGateway,
    ...zhAction,
    'mobile/FileUpload': zhPage['page/FileUpload'],
  },
  'en-US': {
    ...enPage,
    ...enMobile,
    ...enGateway,
    ...enAction,
    'mobile/FileUpload': enPage['page/FileUpload'],
  },
};

type TextMapper = (path: string, canonicalText: string) => string;

function segment(value: string): string {
  return value.replace(/~/g, '~0').replace(/\//g, '~1');
}

/** Stable option identity; presentation labels never become option values. */
function optionSegment(value: unknown): string {
  return segment(`${typeof value}:${JSON.stringify(value)}`);
}

function withText<T extends object>(
  value: T,
  fields: readonly string[],
  path: string,
  map: TextMapper,
): T {
  let result = value;
  for (const field of fields) {
    const before = (value as Record<string, unknown>)[field];
    if (typeof before !== 'string') continue;
    // Page component names are namespace keys; Gateway names currently contain literal captions.
    if (field === 'displayNameKey' && before.startsWith('componentName.')) continue;
    const after = map(`${path}${segment(field)}`, before);
    if (after !== before) {
      result = { ...result, [field]: after };
    }
  }
  return result;
}

function options<T extends ContractEnumValue>(values: T[], path: string, map: TextMapper): T[] {
  return values.map((value) =>
    typeof value === 'object'
      ? withText(value, ['label', 'groupLabel'], `${path}/${optionSegment(value.value)}/`, map)
      : value,
  );
}

function setter(
  config: ContractPropSetterConfig,
  path: string,
  map: TextMapper,
): ContractPropSetterConfig {
  const result = withText(
    config,
    ['placeholder', 'resourceLabel', 'addLabel', 'emptyLabel', 'keyLabel', 'valueLabel'],
    `${path}/`,
    map,
  );
  return {
    ...result,
    ...(config.options ? { options: options(config.options, `${path}/options`, map) } : {}),
    ...(config.columns
      ? {
          columns: config.columns.map((column) => {
            const columnPath = `${path}/columns/${segment(column.key)}`;
            const translated = withText(column, ['label'], `${columnPath}/`, map);
            return {
              ...translated,
              prop: prop(column.prop, `${columnPath}/prop`, map),
              ...(typeof column.summary === 'object'
                ? { summary: withText(column.summary, ['prefix'], `${columnPath}/summary/`, map) }
                : {}),
            };
          }),
        }
      : {}),
  };
}

function prop(value: ContractProp, path: string, map: TextMapper): ContractProp {
  const result = withText(value, ['description', 'deprecatedMessage'], `${path}/`, map);
  return {
    ...result,
    ...(value.enum ? { enum: options(value.enum, `${path}/enum`, map) } : {}),
    ...(value.oneOf
      ? { oneOf: value.oneOf.map((item, index) => prop(item, `${path}/oneOf/${index}`, map)) }
      : {}),
    ...(value.shape
      ? {
          shape: Object.fromEntries(
            Object.entries(value.shape).map(([key, item]) => [
              key,
              prop(item, `${path}/shape/${segment(key)}`, map),
            ]),
          ),
        }
      : {}),
    ...(value.items ? { items: prop(value.items, `${path}/items`, map) } : {}),
    ...(typeof value.setter === 'object'
      ? { setter: setter(value.setter, `${path}/setter`, map) }
      : {}),
  };
}

/** Only this whitelist is presentation data. Defaults, keys, conditions and templates are opaque. */
function component<T extends ComponentContract>(contract: T, map: TextMapper): T {
  return {
    ...withText(
      contract,
      ['displayNameKey', 'description', 'usageScenario', 'deprecatedMessage'],
      '',
      map,
    ),
    ...(contract.props
      ? {
          props: getContractPropEntries(contract).map((entry) => ({
            ...entry,
            prop: prop(entry.prop, `props/${segment(entry.key)}`, map),
          })),
        }
      : {}),
    ...(contract.setterGroups
      ? {
          setterGroups: contract.setterGroups.map((group) =>
            withText(group, ['label'], `setterGroups/${segment(group.key)}/`, map),
          ),
        }
      : {}),
    ...(contract.children
      ? { children: withText(contract.children, ['description'], 'children/', map) }
      : {}),
    ...(contract.slots
      ? {
          slots: Object.fromEntries(
            Object.entries(contract.slots).map(([key, slot]) => [
              key,
              withText(slot, ['description'], `slots/${segment(key)}/`, map),
            ]),
          ),
        }
      : {}),
    ...(contract.events
      ? {
          events: Object.fromEntries(
            Object.entries(contract.events).map(([key, event]) => [
              key,
              {
                ...withText(event, ['description'], `events/${segment(key)}/`, map),
                ...(event.params
                  ? {
                      params: event.params.map((param) =>
                        withText(
                          param,
                          ['description'],
                          `events/${segment(key)}/params/${segment(param.name)}/`,
                          map,
                        ),
                      ),
                    }
                  : {}),
              },
            ]),
          ),
        }
      : {}),
    ...(contract.ports
      ? {
          ports: {
            ...contract.ports,
            ...(contract.ports.inputs
              ? {
                  inputs: contract.ports.inputs.map((port) =>
                    withText(
                      port,
                      ['label', 'description'],
                      `ports/inputs/${segment(port.id)}/`,
                      map,
                    ),
                  ),
                }
              : {}),
            ...(contract.ports.outputs
              ? {
                  outputs: contract.ports.outputs.map((port) =>
                    withText(
                      port,
                      ['label', 'description'],
                      `ports/outputs/${segment(port.id)}/`,
                      map,
                    ),
                  ),
                }
              : {}),
          },
        }
      : {}),
  };
}

function actionParam(value: ActionParamDef, path: string, map: TextMapper): ActionParamDef {
  return {
    ...withText(value, ['description'], `${path}/`, map),
    ...(value.enum
      ? {
          enum: value.enum.map((option) =>
            withText(option, ['label'], `${path}/enum/${optionSegment(option.value)}/`, map),
          ),
        }
      : {}),
    ...(value.shape
      ? {
          shape: Object.fromEntries(
            Object.entries(value.shape).map(([key, item]) => [
              key,
              actionParam(item, `${path}/shape/${segment(key)}`, map),
            ]),
          ),
        }
      : {}),
    ...(value.items ? { items: actionParam(value.items, `${path}/items`, map) } : {}),
  };
}

function action(contract: ActionContract, map: TextMapper): ActionContract {
  return {
    ...withText(contract, ['displayName', 'description'], '', map),
    params: Object.fromEntries(
      Object.entries(contract.params).map(([key, value]) => [
        key,
        actionParam(value, `params/${segment(key)}`, map),
      ]),
    ),
    ...(contract.subChains
      ? {
          subChains: contract.subChains.map((chain) => ({
            ...withText(chain, ['description'], `subChains/${segment(chain.name)}/`, map),
            ...(chain.contextInjections
              ? {
                  contextInjections: chain.contextInjections.map((injection) =>
                    withText(
                      injection,
                      ['description'],
                      `subChains/${segment(chain.name)}/contextInjections/${segment(injection.name)}/`,
                      map,
                    ),
                  ),
                }
              : {}),
          })),
        }
      : {}),
  };
}

export function collectContractPresentationTexts(
  contract: ComponentContract,
): Record<string, string> {
  const texts: Record<string, string> = {};
  component(contract, (path, value) => {
    texts[path] = value;
    return value;
  });
  return texts;
}

export function collectActionPresentationTexts(contract: ActionContract): Record<string, string> {
  const texts: Record<string, string> = {};
  action(contract, (path, value) => {
    texts[path] = value;
    return value;
  });
  return texts;
}

/** IDs are domain-qualified (e.g. page/Button, mobile/Button, gateway/Gateway.Start). */
export function createContractPresentationResolver(resources: ContractDisplayResources) {
  const text = (
    contractId: string,
    propertyPath: string,
    locale: ContractDisplayLocale,
    canonicalText: string,
  ): string => {
    // A custom contract or changed business description must not be translated by coincidental text.
    if (resources['zh-CN'][contractId]?.[propertyPath] !== canonicalText) return canonicalText;
    return resources[locale][contractId]?.[propertyPath] ?? canonicalText;
  };
  return {
    text,
    component<T extends ComponentContract>(
      contract: T,
      locale: ContractDisplayLocale,
      domain: ContractDisplayDomain = 'page',
    ): T {
      const id = `${domain}/${contract.componentType}`;
      if (!resources['zh-CN'][id]) return contract;
      return component(contract, (path, value) => text(id, path, locale, value));
    },
    action(contract: ActionContract, locale: ContractDisplayLocale): ActionContract {
      const id = `action/${contract.type}`;
      if (!resources['zh-CN'][id]) return contract;
      return action(contract, (path, value) => text(id, path, locale, value));
    },
  };
}

const resolver = createContractPresentationResolver(contractDisplayResources);
export const resolveContractDisplayText = resolver.text;
export const resolveContractPresentation = resolver.component;
export const resolveActionPresentation = resolver.action;
