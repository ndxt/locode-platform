import assert from 'node:assert/strict';
import { test } from 'node:test';
import { discoverDeployment, parseOptions, readPublishedPaths } from './build-apk-options.mjs';

const parse = (args, env = {}) => parseOptions(args, env, '/mobile-shell', '0.1.0');

test('rejects unsafe URLs, invalid Android package ids and versions before building', () => {
  for (const url of [
    'ftp://example.com',
    'https://user:pass@example.com',
    'https://example.com/?token=secret',
    'https://example.com/#page',
    'relative',
  ]) {
    assert.throws(() => parse(['-Url', url]));
  }
  for (const id of ['single', 'com.1test.app', 'com.Test.app', 'com.class.app', 'com.app;echo']) {
    assert.throws(() => parse(['-Url', 'https://example.com', '-ApplicationId', id]));
  }
  for (const code of ['0', '-1', '2.1', '2100000001']) {
    assert.throws(() => parse(['-Url', 'https://example.com', '-VersionCode', code]));
  }
  assert.throws(() => parse(['-Url', 'https://example.com', '-Unknown', 'value']));
  assert.throws(() => parse(['-Url', 'https://example.com', '-Keystore', 'release.jks']));
});

test('supports env inputs, CLI precedence, Chinese label and explicit deployment paths', () => {
  const values = parse(
    [
      '-Url',
      'https://example.com/tenant/',
      '-AppName',
      '神笔 移动端',
      '-ApplicationId',
      'com.centit.tenant',
    ],
    {
      MOBILE_SHELL_APPLICATION_ID: 'com.centit.other',
      MOBILE_SHELL_VERSION_CODE: '42',
    },
  );
  assert.equal(values.Url, 'https://example.com/tenant');
  assert.equal(values.ApplicationId, 'com.centit.tenant');
  assert.equal(values.AppName, '神笔 移动端');
  assert.equal(values.VersionCode, '42');
});

test('discovers published API and H5 from the requested website without hardcoded hosts', async () => {
  const pages = new Map([
    [
      'https://example.com/tenant/ide',
      '<script type="module" src="/tenant/assets/main.js"></script>',
    ],
    [
      'https://example.com/tenant/assets/main.js',
      'const env={VITE_LOCODE_API_PREFIX:"/tenant/api",VITE_APPLICATIONS_PUBLIC_BASE:"/tenant/applications/"}',
    ],
  ]);
  const result = await discoverDeployment(
    parse(['-Url', 'https://example.com/tenant/ide']),
    async (url) => {
      assert.ok(pages.has(url));
      return pages.get(url);
    },
  );
  assert.equal(result.ApiUrl, 'https://example.com/tenant/api');
  assert.equal(result.H5Url, 'https://example.com/tenant/applications');
  assert.throws(() =>
    readPublishedPaths('VITE_LOCODE_API_PREFIX:"/a",VITE_LOCODE_API_PREFIX:"/b"'),
  );
});

test('fails closed on missing config and supports explicit paths without network access', async () => {
  await assert.rejects(
    discoverDeployment(parse(['-Url', 'https://example.com']), async () => '<html></html>'),
    /ApiUrl/,
  );
  const options = parse([
    '-Url',
    'https://example.com/ide',
    '-ApiUrl',
    'https://api.example.com/api',
    '-H5Url',
    'https://example.com/h5',
  ]);
  assert.equal(await discoverDeployment(options, () => assert.fail('should not fetch')), options);
});
