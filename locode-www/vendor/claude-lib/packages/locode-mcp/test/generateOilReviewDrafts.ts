import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { generateOntologyPageDrafts } from '../src/ontologyPageDraft.js';
import { LocodeArtifactService } from '../src/artifactService.js';

// Reproducible local acceptance runner; does not log in or write application artifacts.
const root = new URL('../../../../../../', import.meta.url);
const modelBytes = await readFile(
  new URL(
    'locode-platform-core/src/test/resources/ontology/acceptance/oil-outbound-candidate.ontology.json',
    root,
  ),
);
const result = generateOntologyPageDrafts(JSON.parse(modelBytes.toString('utf8')));
const service = new LocodeArtifactService({
  applicationId: 'TestOnt01',
  baseUrl: 'http://localhost',
  fetchImpl: async () => {
    throw new Error('离线生成不得访问网络');
  },
});
const artifacts = result.pages.map((page) => ({ fileType: 'page' as const, content: { ...page } }));
const validation = service.validateArtifacts(artifacts);
if (!validation.ok || result.validation.some((item) => !item.ok) || result.issues.length) {
  throw new Error(JSON.stringify({ validation, issues: result.issues }));
}
const output = new URL('locode-platform-core/target/ontology-generation/oil-outbound/', root);
await mkdir(output, { recursive: true });
for (const page of result.pages) {
  await writeFile(new URL(`${page.id}.page.json`, output), `${JSON.stringify(page, null, 2)}\n`);
}
await writeFile(
  new URL('generation-report.json', output),
  `${JSON.stringify(
    {
      kind: result.kind,
      runnable: false,
      sourceSha256: createHash('sha256').update(modelBytes).digest('hex'),
      trace: result.trace,
      projectionIssues: result.issues,
      validation,
      pageValidation: result.validation,
      remaining: [
        '主从表单集成及查询绑定',
        '数据字段物理类型确认',
        'DDE 和流程草稿',
        '编辑器可视化验收',
        '真实业务闭环',
        '有无本体对照',
      ],
    },
    null,
    2,
  )}\n`,
);
console.log(
  JSON.stringify({
    pages: result.pages.length,
    tracedFields: result.trace.length,
    validation,
    output: output.pathname,
  }),
);
