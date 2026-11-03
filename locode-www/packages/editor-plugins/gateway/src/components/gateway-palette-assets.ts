import type { GatewayNodeContract } from '@shenbi/schema';
import { gatewayContractByKind, resolveContractPresentation } from '@shenbi/schema';
import { i18n, type SupportedLocale } from '@shenbi/i18n';
import { gatewayText } from '../i18n';
import type { PaletteAsset, PaletteAssetGroup } from '@shenbi/editor-ui';
import type { GatewayNodeKind } from '../types';
import { getContractInputs, getContractOutputs } from '../types';

type GatewayGroupConfig = {
  assets: PaletteAsset[];
};

const LOOP_CHILD_KINDS: GatewayNodeKind[] = [
  'loop-start',
  'loop-end',
  'loop-break',
  'loop-continue',
];

function buildGatewayNodeAsset(
  contract: GatewayNodeContract,
  groupId: string,
  overrides: Partial<PaletteAsset> = {},
): PaletteAsset {
  const kind = contract.kind ?? contract.nodeType;
  const inputs = getContractInputs(contract);
  const outputs = getContractOutputs(contract);
  const canBridge = inputs.length > 0 && outputs.length > 0;
  const canQuickInsert = inputs.length > 0;
  const visibleInSidebar = kind !== 'start';
  const label = contract.displayNameKey ?? kind;

  return {
    id: kind,
    type: kind,
    name: label,
    description: contract.description,
    icon: contract.icon,
    color: contract.color,
    sourceType: 'gateway-node',
    groupId,
    groupName: groupId,
    dragPayload: {
      kind: 'gateway-node',
      type: kind,
      label,
      description: contract.description,
      icon: contract.icon,
      meta: {
        color: contract.color,
      },
    },
    draggable: visibleInSidebar,
    insertable: true,
    visibility: {
      sidebar: visibleInSidebar,
      'quick-insert': canQuickInsert && kind !== 'start',
      'edge-insert': canBridge && kind !== 'start' && kind !== 'end',
    },
    extra: {
      bridgeable: canBridge,
      allowQuickInsert: canQuickInsert,
      maxInstances: contract.maxInstances,
    },
    ...overrides,
  };
}

function buildLoopGroupAsset(groupId: string): PaletteAsset {
  const loopContract = gatewayContractByKind['loop-start']!;

  return {
    id: 'loop-group',
    type: 'loop-start',
    name: 'loop-group',
    icon: loopContract.icon,
    color: loopContract.color,
    sourceType: 'gateway-node',
    groupId,
    groupName: groupId,
    dragPayload: {
      kind: 'gateway-node',
      type: 'loop-start',
      label: loopContract.description ?? '开始循环',
      description: loopContract.description,
      icon: loopContract.icon,
      meta: {
        color: loopContract.color,
      },
    },
    draggable: false,
    insertable: false,
    readOnly: true,
    visibility: {
      sidebar: true,
      'quick-insert': true,
      'edge-insert': true,
    },
    children: LOOP_CHILD_KINDS.map((kind) =>
      buildGatewayNodeAsset(gatewayContractByKind[kind]!, groupId),
    ),
    extra: {
      bridgeable: false,
      allowQuickInsert: false,
    },
  };
}

const startContract = gatewayContractByKind['start']!;
const endContract = gatewayContractByKind['end']!;

const GATEWAY_GROUPS: Record<string, GatewayGroupConfig> = {
  endpoints: {
    assets: [
      buildGatewayNodeAsset(startContract, 'endpoints', {
        draggable: false,
        insertable: false,
        visibility: {
          sidebar: false,
          'quick-insert': false,
          'edge-insert': false,
        },
      }),
      buildGatewayNodeAsset(endContract, 'endpoints'),
    ],
  },
  flow: {
    assets: [
      buildGatewayNodeAsset(gatewayContractByKind['branch']!, 'flow'),
      buildLoopGroupAsset('flow'),
    ],
  },
  database: {
    assets: [
      buildGatewayNodeAsset(gatewayContractByKind['sql-query']!, 'database'),
      buildGatewayNodeAsset(gatewayContractByKind['query']!, 'database'),
      buildGatewayNodeAsset(gatewayContractByKind['update']!, 'database'),
      buildGatewayNodeAsset(gatewayContractByKind['sql-run']!, 'database'),
      buildGatewayNodeAsset(gatewayContractByKind['sql-write']!, 'database'),
      buildGatewayNodeAsset(gatewayContractByKind['commit']!, 'database'),
    ],
  },
  analysis: {
    assets: [
      buildGatewayNodeAsset(gatewayContractByKind['schema-inspect']!, 'analysis'),
      buildGatewayNodeAsset(gatewayContractByKind['sql-analyze']!, 'analysis'),
      buildGatewayNodeAsset(gatewayContractByKind['record-match']!, 'analysis'),
    ],
  },
  'http-module': {
    assets: [
      buildGatewayNodeAsset(gatewayContractByKind['http']!, 'http-module'),
      buildGatewayNodeAsset(gatewayContractByKind['call-module']!, 'http-module'),
    ],
  },
  'data-proc': {
    assets: [
      buildGatewayNodeAsset(gatewayContractByKind['define-data']!, 'data-proc'),
      buildGatewayNodeAsset(gatewayContractByKind['map']!, 'data-proc'),
      buildGatewayNodeAsset(gatewayContractByKind['filter']!, 'data-proc'),
      buildGatewayNodeAsset(gatewayContractByKind['append']!, 'data-proc'),
      buildGatewayNodeAsset(gatewayContractByKind['desensitize']!, 'data-proc'),
      buildGatewayNodeAsset(gatewayContractByKind['assignment']!, 'data-proc'),
      buildGatewayNodeAsset(gatewayContractByKind['check']!, 'data-proc'),
      buildGatewayNodeAsset(gatewayContractByKind['stat']!, 'data-proc'),
      buildGatewayNodeAsset(gatewayContractByKind['inter-line']!, 'data-proc'),
      buildGatewayNodeAsset(gatewayContractByKind['cross-table']!, 'data-proc'),
      buildGatewayNodeAsset(gatewayContractByKind['sort']!, 'data-proc'),
      buildGatewayNodeAsset(gatewayContractByKind['sort-as-tree']!, 'data-proc'),
      buildGatewayNodeAsset(gatewayContractByKind['to-tree']!, 'data-proc'),
      buildGatewayNodeAsset(gatewayContractByKind['join']!, 'data-proc'),
      buildGatewayNodeAsset(gatewayContractByKind['union']!, 'data-proc'),
      buildGatewayNodeAsset(gatewayContractByKind['intersect']!, 'data-proc'),
      buildGatewayNodeAsset(gatewayContractByKind['minus']!, 'data-proc'),
      buildGatewayNodeAsset(gatewayContractByKind['compare']!, 'data-proc'),
      buildGatewayNodeAsset(gatewayContractByKind['script']!, 'data-proc'),
      buildGatewayNodeAsset(gatewayContractByKind['encrypt']!, 'data-proc'),
      buildGatewayNodeAsset(gatewayContractByKind['decipher']!, 'data-proc'),
      buildGatewayNodeAsset(gatewayContractByKind['signature']!, 'data-proc'),
    ],
  },
  'es-redis': {
    assets: [
      buildGatewayNodeAsset(gatewayContractByKind['es-query']!, 'es-redis'),
      buildGatewayNodeAsset(gatewayContractByKind['es-write']!, 'es-redis'),
      buildGatewayNodeAsset(gatewayContractByKind['redis-read']!, 'es-redis'),
      buildGatewayNodeAsset(gatewayContractByKind['redis-write']!, 'es-redis'),
    ],
  },
  file: {
    assets: [
      buildGatewayNodeAsset(gatewayContractByKind['excel-in']!, 'file'),
      buildGatewayNodeAsset(gatewayContractByKind['excel-out']!, 'file'),
      buildGatewayNodeAsset(gatewayContractByKind['zip']!, 'file'),
      buildGatewayNodeAsset(gatewayContractByKind['report']!, 'file'),
      buildGatewayNodeAsset(gatewayContractByKind['mark-shade']!, 'file'),
      buildGatewayNodeAsset(gatewayContractByKind['qr-code']!, 'file'),
      buildGatewayNodeAsset(gatewayContractByKind['file-load']!, 'file'),
      buildGatewayNodeAsset(gatewayContractByKind['file-save']!, 'file'),
      buildGatewayNodeAsset(gatewayContractByKind['file-delete']!, 'file'),
      buildGatewayNodeAsset(gatewayContractByKind['file-auth']!, 'file'),
      buildGatewayNodeAsset(gatewayContractByKind['chart-image']!, 'file'),
      buildGatewayNodeAsset(gatewayContractByKind['to-pdf']!, 'file'),
      buildGatewayNodeAsset(gatewayContractByKind['ftp-upload']!, 'file'),
      buildGatewayNodeAsset(gatewayContractByKind['ftp-download']!, 'file'),
      buildGatewayNodeAsset(gatewayContractByKind['file-check']!, 'file'),
      buildGatewayNodeAsset(gatewayContractByKind['file-merge']!, 'file'),
      buildGatewayNodeAsset(gatewayContractByKind['csv-read']!, 'file'),
      buildGatewayNodeAsset(gatewayContractByKind['csv-write']!, 'file'),
      buildGatewayNodeAsset(gatewayContractByKind['obj-read']!, 'file'),
      buildGatewayNodeAsset(gatewayContractByKind['obj-write']!, 'file'),
      buildGatewayNodeAsset(gatewayContractByKind['sqlite-out']!, 'file'),
      buildGatewayNodeAsset(gatewayContractByKind['sqlite-in']!, 'file'),
    ],
  },
  workflow: {
    assets: [
      buildGatewayNodeAsset(gatewayContractByKind['create-flow']!, 'workflow'),
      buildGatewayNodeAsset(gatewayContractByKind['submit-flow']!, 'workflow'),
      buildGatewayNodeAsset(gatewayContractByKind['flow-query']!, 'workflow'),
      buildGatewayNodeAsset(gatewayContractByKind['flow-script']!, 'workflow'),
      buildGatewayNodeAsset(gatewayContractByKind['task-list']!, 'workflow'),
      buildGatewayNodeAsset(gatewayContractByKind['task-manager']!, 'workflow'),
      buildGatewayNodeAsset(gatewayContractByKind['flow-runtime']!, 'workflow'),
      buildGatewayNodeAsset(gatewayContractByKind['flow-status']!, 'workflow'),
      buildGatewayNodeAsset(gatewayContractByKind['flow-dispatch']!, 'workflow'),
    ],
  },
  system: {
    assets: [
      buildGatewayNodeAsset(gatewayContractByKind['unit-filter']!, 'system'),
      buildGatewayNodeAsset(gatewayContractByKind['user-filter']!, 'system'),
      buildGatewayNodeAsset(gatewayContractByKind['user-manager']!, 'system'),
      buildGatewayNodeAsset(gatewayContractByKind['unit-manager']!, 'system'),
      buildGatewayNodeAsset(gatewayContractByKind['user-role-m']!, 'system'),
      buildGatewayNodeAsset(gatewayContractByKind['user-unit-m']!, 'system'),
      buildGatewayNodeAsset(gatewayContractByKind['user-role-q']!, 'system'),
      buildGatewayNodeAsset(gatewayContractByKind['user-unit-q']!, 'system'),
      buildGatewayNodeAsset(gatewayContractByKind['dictionary']!, 'system'),
      buildGatewayNodeAsset(gatewayContractByKind['dict-manager']!, 'system'),
      buildGatewayNodeAsset(gatewayContractByKind['notice']!, 'system'),
      buildGatewayNodeAsset(gatewayContractByKind['log-write']!, 'system'),
      buildGatewayNodeAsset(gatewayContractByKind['log-query']!, 'system'),
      buildGatewayNodeAsset(gatewayContractByKind['serial-number']!, 'system'),
      buildGatewayNodeAsset(gatewayContractByKind['session-data']!, 'system'),
      buildGatewayNodeAsset(gatewayContractByKind['work-calendar']!, 'system'),
    ],
  },
};

export function buildGatewayPaletteAssets(
  locale: SupportedLocale = i18n.language === 'en-US' ? 'en-US' : 'zh-CN',
): PaletteAssetGroup[] {
  const presentAsset = (asset: PaletteAsset, groupId: string): PaletteAsset => {
    const contract = gatewayContractByKind[asset.type as GatewayNodeKind];
    const display = contract ? resolveContractPresentation(contract, locale, 'gateway') : undefined;
    return {
      ...asset,
      name:
        asset.id === 'loop-group'
          ? gatewayText('palette.loop', { lng: locale })
          : (display?.displayNameKey ?? asset.name),
      description:
        asset.id === 'loop-group'
          ? gatewayText('palette.loopDescription', { lng: locale })
          : (display?.description ?? asset.description),
      groupName: gatewayText(`palette.groups.${groupId}`, { lng: locale }),
      ...(asset.children
        ? { children: asset.children.map((child) => presentAsset(child, groupId)) }
        : {}),
      // The source payload contains canonical generated content. Display captions never enter JSON.
      dragPayload: asset.dragPayload,
    };
  };
  return Object.entries(GATEWAY_GROUPS).map(([groupId, group]) => ({
    id: groupId,
    name: gatewayText(`palette.groups.${groupId}`, { lng: locale }),
    assets: group.assets.map((asset) => presentAsset(asset, groupId)),
  }));
}
