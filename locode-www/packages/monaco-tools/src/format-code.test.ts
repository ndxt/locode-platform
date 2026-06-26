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

  it('formats Locode parameter-driven SQL fragments', async () => {
    const formatted = await formatCode(
      "SELECT ID, INSTOCK_USER_NAME, TO_CHAR(GMT_CREATE, 'YYYY-MM-DD HH24:MI:SS') AS GMT_CREATE, BLANK_CERT_TYPE, CASE BLANK_CERT_TYPE WHEN '1' THEN '外资批准证' WHEN '2' THEN '港澳台批准证' WHEN '3' THEN '典当许可证' WHEN '4' THEN '拍卖许可证' WHEN '5' THEN '境外投资（企业）' WHEN '6' THEN '境外投资（机构）' WHEN '7' THEN '境外报道表' WHEN '8' THEN '成品油零售许可证' WHEN '9' THEN '出口许可证' WHEN '10' THEN '关税配额证' WHEN '11' THEN '两用物项出口' WHEN '12' THEN '两用物项进口' WHEN '13' THEN '机电证' WHEN '14' THEN '非机电自动进口许可证' WHEN '15' THEN '报废机动车回收拆解证' ELSE BLANK_CERT_TYPE END AS BLANK_CERT_TYPE_TEXT, CERT_NUMBER_START, CERT_NUMBER_END, NVL(TOTALNUMBER, 0) AS TOTALNUMBER FROM BLANK_CERT_INSTOCK WHERE 1=1 [:blankCertType| AND BLANK_CERT_TYPE = :blankCertType] [:startDate| AND GMT_CREATE >= TO_DATE(SUBSTR(:startDate, 1, 10), 'YYYY-MM-DD')] [:endDate| AND GMT_CREATE < TO_DATE(SUBSTR(:endDate, 1, 10), 'YYYY-MM-DD') + 1] ORDER BY GMT_CREATE DESC, ID DESC",
      'sql',
    );

    expect(formatted).toContain('\n  CASE BLANK_CERT_TYPE\n');
    expect(formatted).toContain("TO_CHAR (GMT_CREATE, 'YYYY-MM-DD HH24:MI:SS')");
    expect(formatted).toContain('[:blankCertType|');
    expect(formatted).toContain('AND BLANK_CERT_TYPE = :blankCertType');
    expect(formatted).toContain('[:startDate|');
    expect(formatted).toContain(
      "AND GMT_CREATE >= TO_DATE (SUBSTR (:startDate, 1, 10), 'YYYY-MM-DD')",
    );
    expect(formatted).toContain('[:endDate|');
    expect(formatted).toContain('ORDER BY\n  GMT_CREATE DESC,\n  ID DESC');
  });

  it('preserves CREEPFORIN fragments and parameter-driven anchors', async () => {
    const formatted = await formatCode(
      'UPDATE users SET status = :status WHERE 1=0 [:userCode:(CREEPFORIN)userCode| OR user_code IN (:userCode)] {condition} {required users u}',
      'sql',
    );

    expect(formatted).toContain('[:userCode:(CREEPFORIN)userCode|');
    expect(formatted).toContain('OR user_code IN (:userCode)');
    expect(formatted).toContain('{condition}');
    expect(formatted).toContain('{required users u}');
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
