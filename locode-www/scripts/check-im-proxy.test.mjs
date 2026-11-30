import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

for (const [file, locations] of [
  ['docker/web/nginx.conf.template', ['/locode2/api/']],
  ['docker/cloud/nginx.conf.template', ['/locode2/api']],
  ['docker/allinone/nginx.conf.template', ['/locode2/api', '/apis/locode/']],
]) {
  test(`${file}: API proxy preserves WebSocket upgrades`, () => {
    const text = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
    for (const location of locations) {
      const start = text.indexOf(` ${location} {`);
      assert.ok(start >= 0, `Missing API location ${location}`);
      let depth = 1;
      let end = text.indexOf('{', start) + 1;
      while (depth && end < text.length) {
        if (text[end] === '{') depth++;
        if (text[end] === '}') depth--;
        end++;
      }
      assert.equal(depth, 0, `Unclosed API location ${location}`);
      const block = text.slice(start, end);
      assert.match(block, /proxy_http_version 1\.1;/);
      assert.match(block, /proxy_set_header Upgrade \$http_upgrade;/);
      assert.match(block, /proxy_set_header Connection \$connection_upgrade;/);
    }
  });
}
