import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { generateOntologyTransitionDraft } from '../src/ontologyTransitionDraft.js';

// Offline review runner. Does not register actions, grant access or execute the fragment.
const [modelPath, bindingPath, outputPath] = process.argv.slice(2);
if (!modelPath || !bindingPath || !outputPath)
  throw new Error('Usage: generateOntologyTransitionDraft.ts model.json options.json output.json');
const modelBytes = await readFile(modelPath);
const optionsBytes = await readFile(bindingPath);
const result = generateOntologyTransitionDraft(
  JSON.parse(modelBytes.toString('utf8')),
  JSON.parse(optionsBytes.toString('utf8')),
);
await writeFile(outputPath, JSON.stringify({
  ...result,
  sourceSha256: createHash('sha256').update(modelBytes).digest('hex'),
  optionsSha256: createHash('sha256').update(optionsBytes).digest('hex'),
}, null, 2), { flag: 'wx' });
console.log(JSON.stringify({ runnable: result.runnable, trace: result.trace, blockers: result.blockers }));
