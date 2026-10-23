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
  console.error(
    'Usage: node validate-ontology-json.mjs <file-or-directory> [--schema <schema-file>]',
  );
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
  console.error(
    'Canonical schema not found. Pass --schema with the file returned by ontology_schema.',
  );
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

function diagnosticContext(schema, value, location, inherited) {
  const severity = schema['x-diagnostic-severity'];
  const code = schema['x-diagnostic-code'];
  if (severity === undefined && code === undefined) return inherited;
  if (severity !== undefined && !['error', 'warning'].includes(severity))
    throw new Error(`${location}: unsupported x-diagnostic-severity ${severity}`);
  const declaredType = schema.type || (schema.$ref && pointer(schema.$ref)?.type);
  if (severity === 'warning' && declaredType === 'object' && valueType(value) !== 'object')
    return { severity: 'error' };
  return { severity: severity || inherited.severity, code: code || inherited.code, path: location };
}

function validate(schema, value, location, diagnostics, inherited = { severity: 'error' }) {
  if (schema === true || schema === undefined) return;
  if (schema === false) {
    diagnostics.push({ ...inherited, message: `${location}: value is forbidden` });
    return;
  }
  const context = diagnosticContext(schema, value, location, inherited);
  const add = (message) => diagnostics.push({ ...context, message: `${location}: ${message}` });
  if (schema.$ref) {
    const resolved = pointer(schema.$ref);
    if (!resolved) throw new Error(`Unresolved $ref: ${schema.$ref}`);
    validate(resolved, value, location, diagnostics, context);
  }
  for (const branch of schema.allOf || []) validate(branch, value, location, diagnostics, context);
  if (schema.if !== undefined) {
    const conditionErrors = [];
    validate(schema.if, value, location, conditionErrors, context);
    validate(
      conditionErrors.length ? schema.else : schema.then,
      value,
      location,
      diagnostics,
      context,
    );
  }
  if (schema.const !== undefined && !Object.is(value, schema.const))
    add(`must equal ${JSON.stringify(schema.const)}`);
  if (schema.enum && !schema.enum.some((item) => Object.is(item, value)))
    add(`must be one of ${schema.enum.map(JSON.stringify).join(', ')}`);

  if (schema.type) {
    const actual = valueType(value);
    const matches = actual === schema.type || (schema.type === 'number' && actual === 'integer');
    if (!matches) {
      add(`expected ${schema.type}, got ${actual}`);
      return;
    }
  }

  if (typeof value === 'string') {
    if (schema.minLength !== undefined && value.length < schema.minLength)
      add(`length must be at least ${schema.minLength}`);
    if (schema.pattern && !new RegExp(schema.pattern, 'u').test(value))
      add(`does not match ${schema.pattern}`);
    if (schema.format === 'date-time' && Number.isNaN(Date.parse(value))) add('invalid date-time');
  }
  if (typeof value === 'number') {
    if (schema.minimum !== undefined && value < schema.minimum) add(`must be >= ${schema.minimum}`);
    if (schema.maximum !== undefined && value > schema.maximum) add(`must be <= ${schema.maximum}`);
  }
  if (Array.isArray(value)) {
    if (schema.minItems !== undefined && value.length < schema.minItems)
      add(`requires at least ${schema.minItems} items`);
    if (schema.uniqueItems) {
      const seen = new Set(value.map((item) => JSON.stringify(item)));
      if (seen.size !== value.length) add('items must be unique');
    }
    if (schema.items)
      value.forEach((item, index) =>
        validate(schema.items, item, `${location}[${index}]`, diagnostics, context),
      );
  }
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    for (const required of schema.required || []) {
      if (!(required in value))
        diagnostics.push({
          ...context,
          message: `${location}.${required}: required property is missing`,
        });
    }
    const properties = schema.properties || {};
    const patterns = Object.entries(schema.patternProperties || {}).map(([pattern, rule]) => [
      new RegExp(pattern, 'u'),
      rule,
    ]);
    for (const [key, item] of Object.entries(value)) {
      if (key in properties) {
        validate(properties[key], item, `${location}.${key}`, diagnostics, context);
        continue;
      }
      const matching = patterns.filter(([pattern]) => pattern.test(key));
      if (matching.length) {
        matching.forEach(([, rule]) =>
          validate(rule, item, `${location}.${key}`, diagnostics, context),
        );
      } else if (schema.additionalProperties === false) {
        diagnostics.push({
          ...context,
          message: `${location}.${key}: additional property is not allowed`,
        });
      } else if (schema.additionalProperties && typeof schema.additionalProperties === 'object') {
        validate(schema.additionalProperties, item, `${location}.${key}`, diagnostics, context);
      }
    }
  }
}

function groupDiagnostics(diagnostics) {
  const groups = new Map();
  return diagnostics.reduce((result, diagnostic) => {
    const key = diagnostic.path && `${diagnostic.severity}:${diagnostic.code}:${diagnostic.path}`;
    let group = key && groups.get(key);
    if (!group) {
      group = { ...diagnostic, messages: [] };
      result.push(group);
      if (key) groups.set(key, group);
    }
    if (!group.messages.includes(diagnostic.message)) group.messages.push(diagnostic.message);
    return result;
  }, []);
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
    const diagnostics = [];
    validate(rootSchema, readJson(file), '$', diagnostics);
    const grouped = groupDiagnostics(diagnostics);
    const errors = grouped.filter(({ severity }) => severity === 'error');
    const warnings = grouped.filter(({ severity }) => severity === 'warning');
    if (errors.length) {
      failed = true;
      console.error(`${file}: ${errors.length} schema error(s)`);
    } else {
      console.log(
        `${file}: valid JSON Schema core structure; semantic and implementation checks pending`,
      );
    }
    if (warnings.length)
      console.warn(`${file}: ${warnings.length} schema warning(s), requires review`);
    for (const { severity, code, path: location, messages } of grouped) {
      const label = [severity, code, location].filter(Boolean).join(' · ');
      const summary =
        code === 'ONT-IMPL-407'
          ? '实现关联待核实 / Implementation association needs verification; this does not mean the action is unimplemented. Original content is preserved. Details: '
          : '';
      console.error(`  ${label}: ${summary}${messages.join('; ')}`);
    }
  }
  if (failed) process.exitCode = 1;
} catch (error) {
  console.error(error.message);
  process.exitCode = 2;
}
