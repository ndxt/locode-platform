import { describe, expect, it } from 'vitest';
import { fileContentToSearchText, findWorkspaceTextMatches } from './workspace-text-search';

describe('workspace text search helpers', () => {
  it.each(['', ' \t\n '])('does not match an empty query %j', (query) => {
    expect(findWorkspaceTextMatches('file', 'content', query)).toEqual([]);
  });

  it('matches Chinese text and every case-insensitive literal occurrence in line order', () => {
    expect(findWorkspaceTextMatches('first', '说明\n申请人 审批申请人', '申请人')).toEqual([
      {
        fileId: 'first',
        lineNumber: 2,
        columnNumber: 1,
        text: '申请人 审批申请人',
        matchStart: 0,
        matchLength: 3,
      },
      {
        fileId: 'first',
        lineNumber: 2,
        columnNumber: 7,
        text: '申请人 审批申请人',
        matchStart: 6,
        matchLength: 3,
      },
    ]);
    expect(
      findWorkspaceTextMatches('first', 'Applicant APPLICANT', 'applicant').map(
        (match) => match.columnNumber,
      ),
    ).toEqual([1, 11]);
  });

  it.each(['[name].*', '(value)+?', '$a\\b^', '{key}|end'])(
    'escapes regular expression characters in %j',
    (query) => {
      const matches = findWorkspaceTextMatches('file', `before ${query} after`, query);
      expect(matches).toHaveLength(1);
      const match = matches[0]!;
      expect(match.text.slice(match.matchStart, match.matchStart + match.matchLength)).toBe(query);
    },
  );

  it('uses one-based positions for CRLF, LF, and CR line endings', () => {
    const matches = findWorkspaceTextMatches(
      'file',
      'first\r\nSecond TARGET\nTARGET\rtarget',
      'target',
    );
    expect(matches.map(({ lineNumber, columnNumber }) => [lineNumber, columnNumber])).toEqual([
      [2, 8],
      [3, 1],
      [4, 1],
    ]);
    expect(matches.every((match) => !/[\r\n]/.test(match.text))).toBe(true);
  });

  it('keeps match offsets accurate after Unicode characters with different case-fold lengths', () => {
    const match = findWorkspaceTextMatches('file', 'İ😀 TARGET', 'target')[0]!;
    expect(match.columnNumber).toBe(5);
    expect(match.text.slice(match.matchStart, match.matchStart + match.matchLength)).toBe('TARGET');
  });

  it('uses formatted JSON for object keys and values without changing the source object', () => {
    const content = { name: '申请人', nested: { applicant: '申请人' } };
    const before = structuredClone(content);
    const matches = findWorkspaceTextMatches('page', fileContentToSearchText(content), '申请人');
    expect(
      matches.map(({ lineNumber, columnNumber, text }) => ({ lineNumber, columnNumber, text })),
    ).toEqual([
      { lineNumber: 2, columnNumber: 12, text: '  "name": "申请人",' },
      { lineNumber: 4, columnNumber: 19, text: '    "applicant": "申请人"' },
    ]);
    expect(content).toEqual(before);
    expect(fileContentToSearchText('raw\r\n  text')).toBe('raw\r\n  text');
    expect(
      findWorkspaceTextMatches('page', fileContentToSearchText(content), 'applicant'),
    ).toHaveLength(1);
  });

  it('bounds long-line context while retaining an accurate full-text position and highlight', () => {
    const match = findWorkspaceTextMatches(
      'file',
      `${'开'.repeat(600)}<script>${'后'.repeat(600)}`,
      '<script>',
    )[0]!;
    expect(match.columnNumber).toBe(601);
    expect(match.text.length).toBeLessThanOrEqual(240);
    expect(match.text.startsWith('…')).toBe(true);
    expect(match.text.endsWith('…')).toBe(true);
    expect(match.text.slice(match.matchStart, match.matchStart + match.matchLength)).toBe(
      '<script>',
    );
  });

  it('clips a query longer than the context without invalid highlight offsets', () => {
    const query = '词'.repeat(500);
    const match = findWorkspaceTextMatches('file', `前${query}后`, query)[0]!;
    expect(match.columnNumber).toBe(2);
    expect(match.text.length).toBeLessThanOrEqual(240);
    expect(match.matchLength).toBeGreaterThan(0);
    expect(match.matchStart + match.matchLength).toBeLessThanOrEqual(match.text.length);
    expect(match.text.slice(match.matchStart, match.matchStart + match.matchLength)).toBe(
      '词'.repeat(match.matchLength),
    );
  });

  it('limits occurrences without sorting or skipping the first matching lines', () => {
    const matches = findWorkspaceTextMatches('file', 'needle needle\nneedle\nneedle', 'needle', 3);
    expect(matches.map(({ lineNumber, columnNumber }) => [lineNumber, columnNumber])).toEqual([
      [1, 1],
      [1, 8],
      [2, 1],
    ]);
    expect(findWorkspaceTextMatches('file', 'needle', 'needle', 0)).toEqual([]);
  });

  it('does not reinterpret literal HTML or JSON escapes', () => {
    const matches = findWorkspaceTextMatches('file', '<img onerror="example()"> \\n', '<img');
    expect(matches[0]!.text).toBe('<img onerror="example()"> \\n');
  });
});
