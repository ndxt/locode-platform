import { writeFile } from 'node:fs/promises';
import { connect } from './backend.mjs';

const { service } = await connect();
const context = await service.getContext();
const fields = ({ fileId, fileType, moduleId, path, name }) => ({ fileId, fileType, moduleId, path, name });
const selected = context.artifacts.filter(a => /VE_20260928|器材领用评测/.test(`${a.path ?? ''} ${a.name ?? ''}`));
const report = {
  observedAt: new Date().toISOString(),
  scope: 'TestOnt01',
  inventoryCounts: Object.fromEntries([...new Set(context.artifacts.map(a => a.fileType))].map(type => [type, context.artifacts.filter(a => a.fileType === type).length])),
  modules: context.modules.filter(m => /VE_20260928|器材领用评测/.test(JSON.stringify(m))).map(m => ({ moduleId: m.moduleId, moduleName: m.moduleName })),
  selected: selected.map(fields),
  boundary: 'Independent backend inventory only; neither generated content nor runtime acceptance.',
};
if (process.argv[2]) await writeFile(process.argv[2], JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify(report, null, 2));
