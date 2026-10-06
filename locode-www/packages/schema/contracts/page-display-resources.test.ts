import { describe, expect, it } from 'vitest';
import { builtinContracts } from './index';
import {
  collectContractPresentationTexts,
  contractDisplayResources,
  resolveContractPresentation,
} from './contract-display';

describe('desktop contract bilingual display resources', () => {
  it('covers the complete canonical desktop catalog with English presentation text', () => {
    const chinese = contractDisplayResources['zh-CN'];
    const english = contractDisplayResources['en-US'];
    const ids = Object.keys(chinese).filter((id) => id.startsWith('page/'));
    expect(ids.length).toBeGreaterThan(100);
    for (const id of ids) {
      expect(Object.keys(english[id] ?? {}), id).toEqual(Object.keys(chinese[id]!));
      for (const [path, text] of Object.entries(english[id]!)) {
        expect(text.trim(), `${id}#${path}`).not.toBe('');
        expect(text, `${id}#${path}`).not.toMatch(/[\u3400-\u9fff]/);
      }
    }
  });

  it('projects actual component metadata in English without rewriting source contracts', () => {
    for (const source of builtinContracts) {
      const before = JSON.stringify(source);
      const english = resolveContractPresentation(source, 'en-US', 'page');
      const chinese = resolveContractPresentation(source, 'zh-CN', 'page');
      const texts = collectContractPresentationTexts(english);
      for (const [path, text] of Object.entries(texts)) {
        expect(text, `${source.componentType}#${path}`).not.toMatch(/[\u3400-\u9fff]/);
      }
      expect(JSON.stringify(chinese), source.componentType).toBe(before);
      expect(JSON.stringify(source), source.componentType).toBe(before);
    }
  });

  it('distinguishes medium sizes from centered alignment despite the same Chinese label', () => {
    const table = contractDisplayResources['en-US']['page/Table']!;
    expect(table['props/size/enum/string:"middle"/label']).toBe('Medium');
    expect(table['props/pagination/setter/columns/size/prop/enum/string:"medium"/label']).toBe(
      'Medium',
    );
    expect(table['props/columns/setter/columns/align/prop/enum/string:"center"/label']).toBe(
      'Center',
    );
  });
});
