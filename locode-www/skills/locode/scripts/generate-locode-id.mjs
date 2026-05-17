#!/usr/bin/env node
import { randomBytes } from 'node:crypto';

const ID_PATTERN = /^[0-9a-f]{8}$/;
const args = process.argv.slice(2);

function usage() {
  console.error('Usage: node scripts/generate-locode-id.mjs [count]');
  console.error('       node scripts/generate-locode-id.mjs --map <key[,key...]|key...>');
  console.error('       node scripts/generate-locode-id.mjs --check <id> [id...]');
  console.error('Example: node scripts/generate-locode-id.mjs --map db,table,menu,list,form,detail,todo,approve,flow,query,get,save,delete');
}

function generateIds(count) {
  const ids = new Set();
  while (ids.size < count) ids.add(randomBytes(4).toString('hex'));
  return [...ids];
}

if (args[0] === '--check') {
  const ids = args.slice(1);
  if (ids.length === 0) {
    usage();
    process.exit(1);
  }

  const invalid = ids.filter(id => !ID_PATTERN.test(id));
  if (invalid.length > 0) {
    console.error(`Invalid Locode id(s): ${invalid.join(', ')}`);
    process.exit(1);
  }

  console.log('Validation: script passed');
  process.exit(0);
}

if (args[0] === '--map') {
  const keys = args
    .slice(1)
    .flatMap(item => item.split(','))
    .map(item => item.trim())
    .filter(Boolean);

  if (keys.length === 0 || new Set(keys).size !== keys.length) {
    usage();
    process.exit(1);
  }

  const ids = generateIds(keys.length);
  const map = Object.fromEntries(keys.map((key, index) => [key, ids[index]]));
  console.log(JSON.stringify(map, null, 2));
  process.exit(0);
}

const count = args.length === 0 ? 1 : Number.parseInt(args[0], 10);
if (!Number.isInteger(count) || count < 1 || count > 1000) {
  usage();
  process.exit(1);
}

console.log(generateIds(count).join('\n'));
