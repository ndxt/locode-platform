import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';

let externalFetchCalls = 0;
globalThis.fetch = async () => {
  externalFetchCalls += 1;
  throw new Error('Built attachment regression forbids external requests.');
};

const { app } = await import(process.argv[2]);
const valid = await readFile(process.argv[3]);
const invalid = Buffer.from('%PDF-1.7\nThis is an invalid PDF.\n%%EOF');

async function extract(route, bytes) {
  const response = await app.request(`${route}?name=whitepaper.pdf&mimeType=application%2Fpdf`, {
    method: 'POST',
    body: new Uint8Array(bytes),
  });
  const result = await response.json();
  return {
    status: response.status,
    extracted: result.extracted,
    textLength: result.text?.length,
    textSHA256: createHash('sha256')
      .update(result.text ?? '')
      .digest('hex'),
    hasContentsHeading: result.text?.includes('目录'),
    hasLowCodeText: result.text?.includes('低代码'),
    hasLastPageMarker: result.text?.includes('-- 220 of 220 --'),
    ...(result.error ? { error: result.error } : {}),
  };
}

const routes = [];
for (const route of ['/api/attachments/extract-text', '/api/agent/attachments/extract-text']) {
  routes.push({
    route,
    valid: await extract(route, valid),
    invalid: await extract(route, invalid),
    afterInvalid: await extract(route, valid),
  });
}
const health = await (await app.request('/api/agent/health')).json();
console.log(
  JSON.stringify({
    routes,
    externalFetchCalls,
    sharedEnvFileLoaded: health.envFile !== undefined,
  }),
);
