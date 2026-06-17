import { describe, expect, it } from 'vitest';
import { canFormatCode, formatCode, UnsupportedCodeFormatError } from './format-code';

describe('formatCode', () => {
  it('formats SQL and preserves named params', async () => {
    const formatted = await formatCode(
      'select count(1) as existing_count from blank_cert where cert_type = :blankCertType and cert_number between :certNumberStart and :certNumberEnd',
      'sql',
    );

    expect(formatted).toContain('\nFROM');
    expect(formatted).toContain('\nWHERE');
    expect(formatted).toContain(':blankCertType');
    expect(formatted).toContain(':certNumberStart');
  });

  it('formats JavaScript', async () => {
    const formatted = await formatCode('function run(){return {ok:true}}', 'javascript');

    expect(formatted).toBe('function run() {\n  return { ok: true };\n}\n');
  });

  it('formats JSON and XML', async () => {
    await expect(formatCode('{"a":1,"items":[true]}', 'json')).resolves.toBe(
      '{\n  "a": 1,\n  "items": [\n    true\n  ]\n}\n',
    );

    await expect(formatCode('<root><item id="1">ok</item></root>', 'xml')).resolves.toContain(
      '<item id="1">ok</item>',
    );
  });

  it('reports unsupported languages without changing format capability', async () => {
    expect(canFormatCode('python')).toBe(false);
    expect(canFormatCode('plaintext')).toBe(false);
    expect(canFormatCode('sql')).toBe(true);

    await expect(formatCode('print("hello")', 'python')).rejects.toBeInstanceOf(
      UnsupportedCodeFormatError,
    );
  });
});
