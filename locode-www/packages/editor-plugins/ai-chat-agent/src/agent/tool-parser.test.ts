import { describe, expect, it } from 'vitest';
import { parseToolCall } from './tool-parser';

describe('parseToolCall', () => {
  it('parses a tool call block', () => {
    const parsed = parseToolCall('<tool name="list_files">\n{"docType":"page"}\n</tool>');

    expect(parsed).toEqual({
      name: 'list_files',
      input: { docType: 'page' },
      raw: '<tool name="list_files">\n{"docType":"page"}\n</tool>',
    });
  });

  it('returns null for plain assistant text', () => {
    expect(parseToolCall('Created 3 files for you.')).toBeNull();
  });

  it('recovers a missing closing brace in tool input', () => {
    const parsed = parseToolCall('<tool name="create_json_file">\n{"docType":"model","content":{"name":"user"}\n</tool>');
    expect(parsed?.input).toEqual({
      docType: 'model',
      content: {
        name: 'user',
      },
    });
  });
});
