import { readFileSync } from 'node:fs';
import type { ServerResponse } from 'node:http';
import { readRuntimeApplicationId } from '../../applications/src/runtime/not-found-application-id.mjs';

const template = readFileSync(new URL('./404.html', import.meta.url), 'utf8');

function escapeHtml(value: string): string {
  return value.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');
}

export function renderNotFoundPage(homeUrl = '', homeLabel = '返回首页', runtimeBase = ''): string {
  const page = homeUrl
    ? template.replace('<template id="navigation">', '').replace('</template>', '')
    : template.replace(/<meta http-equiv="refresh"[^>]*>/, '');
  return page
    .replace('/* runtime-application-id */', () =>
      runtimeBase ? `const readRuntimeApplicationId = ${readRuntimeApplicationId.toString()};` : '',
    )
    .replaceAll('{{HOME}}', () => escapeHtml(homeUrl))
    .replaceAll('{{HOME_LABEL}}', () => escapeHtml(homeLabel))
    .replaceAll('{{RUNTIME_BASE}}', () => escapeHtml(runtimeBase));
}

export function sendNotFoundPage(res: ServerResponse, html: string): void {
  res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(html);
}
