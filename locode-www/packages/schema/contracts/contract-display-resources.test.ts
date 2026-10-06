import { expect, it } from 'vitest';
import { builtinContracts, mobileBuiltinContracts } from './index';
import { gatewayContracts } from './gateway';
import { ACTION_CONTRACTS } from './action-contracts';
import {
  collectActionPresentationTexts,
  collectContractPresentationTexts,
  contractDisplayResources,
} from './contract-display';

it('registers every allowed built-in display path in both languages without changing canonical data', () => {
  const expected = Object.fromEntries([
    ...(['page', 'mobile', 'gateway'] as const).flatMap((domain) => {
      const contracts =
        domain === 'page'
          ? builtinContracts
          : domain === 'mobile'
            ? mobileBuiltinContracts
            : gatewayContracts;
      return contracts.map((contract) => [
        `${domain}/${contract.componentType}`,
        collectContractPresentationTexts(contract),
      ]);
    }),
    ...Object.values(ACTION_CONTRACTS).map((contract) => [
      `action/${contract.type}`,
      collectActionPresentationTexts(contract),
    ]),
  ]);
  expect(Object.keys(contractDisplayResources['zh-CN']).sort()).toEqual(
    Object.keys(expected).sort(),
  );
  for (const [id, fields] of Object.entries(expected)) {
    expect(contractDisplayResources['zh-CN'][id], id).toEqual(fields);
    expect(Object.keys(contractDisplayResources['en-US'][id] ?? {}).sort(), id).toEqual(
      Object.keys(fields).sort(),
    );
    for (const [path, text] of Object.entries(contractDisplayResources['en-US'][id] ?? {})) {
      expect(text.trim(), `${id}#${path}`).not.toBe('');
      expect(/[\p{Script=Han}]/u.test(text), `${id}#${path}`).toBe(false);
    }
  }
});
