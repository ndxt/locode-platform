import { describe, expect, it } from 'vitest';
import { mobileBuiltinContracts } from './index';
import {
  collectContractPresentationTexts,
  contractDisplayResources,
  resolveContractPresentation,
} from './contract-display';

describe('mobile contract bilingual display resources', () => {
  it('projects every registered mobile display path without rewriting source data', () => {
    expect(mobileBuiltinContracts).toHaveLength(96);
    for (const source of mobileBuiltinContracts) {
      const before = JSON.stringify(source);
      const id = `mobile/${source.componentType}`;
      const canonical = collectContractPresentationTexts(source);
      const english = resolveContractPresentation(source, 'en-US', 'mobile');
      const fields = collectContractPresentationTexts(english);
      expect(Object.keys(fields), id).toEqual(Object.keys(canonical));
      for (const [path, text] of Object.entries(fields)) {
        expect(text.trim(), `${id}#${path}`).not.toBe('');
        expect(text, `${id}#${path}`).not.toMatch(/[\u3400-\u9fff]/);
      }
      expect(english.componentType, id).toBe(source.componentType);
      expect(english.runtimeType, id).toBe(source.runtimeType);
      expect(JSON.stringify(resolveContractPresentation(source, 'zh-CN', 'mobile')), id).toBe(
        before,
      );
      expect(JSON.stringify(source), id).toBe(before);
    }
  });

  it('keeps contextual card, tag, and header wording distinct', () => {
    const english = contractDisplayResources['en-US'];
    expect(english['mobile/ResultPage.Card']?.['children/description']).toBe('Card content');
    expect(english['mobile/Footer']?.['setterGroups/chips/label']).toBe('Tags');
    expect(english['mobile/List']?.['props/header/description']).toBe('Header content');
  });
});
