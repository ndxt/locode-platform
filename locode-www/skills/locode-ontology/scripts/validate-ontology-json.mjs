#!/usr/bin/env node

import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
let schemaPath;
const schemaIndex = args.indexOf('--schema');
if (schemaIndex >= 0) {
  schemaPath = args[schemaIndex + 1];
  args.splice(schemaIndex, 2);
}
const target = args[0];
if (!target) {
  console.error('Usage: node validate-ontology-json.mjs <file-or-directory> [--schema <schema-file>]');
  process.exit(2);
}

function findSchema(start) {
  let current = path.resolve(start);
  while (true) {
    const candidate = path.join(
      current,
      'locode-platform-core',
      'src',
      'main',
      'resources',
      'ontology',
      'ontology-schema-v1.json',
    );
    if (fs.existsSync(candidate)) return candidate;
    const parent = path.dirname(current);
    if (parent === current) return undefined;
    current = parent;
  }
}

schemaPath = schemaPath || process.env.LOCODE_ONTOLOGY_SCHEMA || findSchema(process.cwd());
if (!schemaPath || !fs.existsSync(schemaPath)) {
  console.error('Canonical schema not found. Pass --schema with the file returned by ontology_schema.');
  process.exit(2);
}

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (error) {
    throw new Error(`${file}: invalid JSON (${error.message})`);
  }
}

const rootSchema = readJson(path.resolve(schemaPath));

function pointer(ref) {
  if (!ref.startsWith('#/')) throw new Error(`Unsupported external $ref: ${ref}`);
  return ref
    .slice(2)
    .split('/')
    .map((part) => part.replaceAll('~1', '/').replaceAll('~0', '~'))
    .reduce((value, part) => value?.[part], rootSchema);
}

function valueType(value) {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  if (Number.isInteger(value)) return 'integer';
  return typeof value === 'number' ? 'number' : typeof value;
}

function validate(schema, value, location, errors) {
  if (schema === true || schema === undefined) return;
  if (schema === false) {
    errors.push(`${location}: value is forbidden`);
    return;
  }
  if (schema.$ref) {
    const resolved = pointer(schema.$ref);
    if (!resolved) throw new Error(`Unresolved $ref: ${schema.$ref}`);
    validate(resolved, value, location, errors);
    return;
  }
  for (const branch of schema.allOf || []) validate(branch, value, location, errors);
  if (schema.if !== undefined) {
    const conditionErrors = [];
    validate(schema.if, value, location, conditionErrors);
    validate(conditionErrors.length ? schema.else : schema.then, value, location, errors);
  }
  if (schema.const !== undefined && !Object.is(value, schema.const))
    errors.push(`${location}: must equal ${JSON.stringify(schema.const)}`);
  if (schema.enum && !schema.enum.some((item) => Object.is(item, value)))
    errors.push(`${location}: must be one of ${schema.enum.map(JSON.stringify).join(', ')}`);

  if (schema.type) {
    const actual = valueType(value);
    const matches =
      actual === schema.type || (schema.type === 'number' && actual === 'integer');
    if (!matches) {
      errors.push(`${location}: expected ${schema.type}, got ${actual}`);
      return;
    }
  }

  if (typeof value === 'string') {
    if (schema.minLength !== undefined && value.length < schema.minLength)
      errors.push(`${location}: length must be at least ${schema.minLength}`);
    if (schema.pattern && !new RegExp(schema.pattern, 'u').test(value))
      errors.push(`${location}: does not match ${schema.pattern}`);
    if (schema.format === 'date-time' && Number.isNaN(Date.parse(value)))
      errors.push(`${location}: invalid date-time`);
  }
  if (typeof value === 'number') {
    if (schema.minimum !== undefined && value < schema.minimum)
      errors.push(`${location}: must be >= ${schema.minimum}`);
    if (schema.maximum !== undefined && value > schema.maximum)
      errors.push(`${location}: must be <= ${schema.maximum}`);
  }
  if (Array.isArray(value)) {
    if (schema.minItems !== undefined && value.length < schema.minItems)
      errors.push(`${location}: requires at least ${schema.minItems} items`);
    if (schema.uniqueItems) {
      const seen = new Set(value.map((item) => JSON.stringify(item)));
      if (seen.size !== value.length) errors.push(`${location}: items must be unique`);
    }
    if (schema.items) value.forEach((item, index) => validate(schema.items, item, `${location}[${index}]`, errors));
  }
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    for (const required of schema.required || []) {
      if (!(required in value)) errors.push(`${location}.${required}: required property is missing`);
    }
    const properties = schema.properties || {};
    const patterns = Object.entries(schema.patternProperties || {}).map(([pattern, rule]) => [
      new RegExp(pattern, 'u'),
      rule,
    ]);
    for (const [key, item] of Object.entries(value)) {
      if (key in properties) {
        validate(properties[key], item, `${location}.${key}`, errors);
        continue;
      }
      const matching = patterns.filter(([pattern]) => pattern.test(key));
      if (matching.length) {
        matching.forEach(([, rule]) => validate(rule, item, `${location}.${key}`, errors));
      } else if (schema.additionalProperties === false) {
        errors.push(`${location}.${key}: additional property is not allowed`);
      } else if (schema.additionalProperties && typeof schema.additionalProperties === 'object') {
        validate(schema.additionalProperties, item, `${location}.${key}`, errors);
      }
    }
  }
}

function filesAt(input) {
  const resolved = path.resolve(input);
  if (!fs.existsSync(resolved)) throw new Error(`Target not found: ${resolved}`);
  if (fs.statSync(resolved).isFile()) return [resolved];
  return fs
    .readdirSync(resolved, { withFileTypes: true })
    .flatMap((entry) =>
      entry.isDirectory()
        ? filesAt(path.join(resolved, entry.name))
        : entry.name.endsWith('.ontology.json')
          ? [path.join(resolved, entry.name)]
          : [],
    );
}

try {
  const files = filesAt(target);
  if (!files.length) throw new Error('No .ontology.json files found.');
  let failed = false;
  for (const file of files) {
    const errors = [];
    validate(rootSchema, readJson(file), '$', errors);
    if (errors.length) {
      failed = true;
      console.error(`${file}: ${errors.length} schema error(s)`);
      errors.forEach((error) => console.error(`  ${error}`));
    } else {
      console.log(`${file}: valid`);
    }
  }
  if (failed) process.exitCode = 1;
} catch (error) {
  console.error(error.message);
  process.exitCode = 2;
}
