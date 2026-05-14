#!/usr/bin/env node
import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'

const ALLOWED_DIRS = new Set(['数据库', '元数据', '接口', '页面', '菜单'])
const ID_RE = /^[A-Za-z0-9]{8}$/
const XML_BLOCK_RE = /```(?:xml)?\s*([\s\S]*?)```/gi
const START_TAG_RE = /<(?![!?/])\s*([A-Za-z_][\w:.-]*)([^<>]*)>/g
const API_CALL_RE = /\b(get|post|put|remove)\s*\(\s*(["'])(.*?)\2/g
const BUSINESS_REF_RE = /(["'])([A-Z][A-Z0-9]*_[A-Z0-9_]+)\1/g
const FORBIDDEN_PATTERNS = [
  { pattern: /\bmoduleId\s*=/, message: 'Use module pageId + ref; moduleId is forbidden.' },
  { pattern: /\bfetch\s*\(/, message: 'Use get/post/put/remove; fetch(...) is forbidden.' },
  { pattern: /\bdelete\s*\(/, message: 'Use remove(...) for delete APIs; delete(...) is forbidden.' },
  { pattern: /(?<!data)\bsource\s*=/, message: 'Use datasource="..."; standalone source= is forbidden.' },
]

export function validateLocodeFiles(files) {
  const issues = []
  for (const file of files) {
    issues.push(...validatePath(file.path))
    issues.push(...validateFile(file))
  }
  return { ok: issues.length === 0, issues }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main()
}

async function main() {
  const args = process.argv.slice(2)
  if (args.includes('--help') || args.includes('-h') || args.length === 0) {
    printHelp()
    process.exitCode = args.length === 0 ? 1 : 0
    return
  }

  const root = path.resolve(args[0])
  const files = await collectLocodeFiles(root)
  const result = validateLocodeFiles(files)
  if (result.ok) {
    console.log(`Locode validation passed: ${root}`)
    return
  }

  console.error(`Locode validation failed: ${root}`)
  for (const item of result.issues) {
    console.error(`- ${item.path}: ${item.message}`)
  }
  process.exitCode = 1
}

async function collectLocodeFiles(root) {
  const files = []
  let rootEntries
  try {
    rootEntries = await readdir(root, { withFileTypes: true })
  } catch (error) {
    return [{ path: root, content: `__LOCODE_CANNOT_LIST_ROOT__ ${errorMessage(error)}` }]
  }

  for (const entry of rootEntries) {
    const fullPath = path.join(root, entry.name)
    if (!ALLOWED_DIRS.has(entry.name)) {
      files.push({ path: entry.name, content: entry.isFile() ? await readFile(fullPath, 'utf8') : '' })
      continue
    }
    if (!entry.isDirectory()) {
      files.push({ path: entry.name, content: '' })
      continue
    }
    await collectFiles(root, fullPath, files)
  }
  return files
}

async function collectFiles(root, dir, files) {
  const entries = await readdir(dir, { withFileTypes: true })
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      await collectFiles(root, fullPath, files)
      continue
    }
    if (!entry.isFile()) continue
    files.push({
      path: slashPath(path.relative(root, fullPath)),
      content: await readFile(fullPath, 'utf8'),
    })
  }
}

function validatePath(filePath) {
  const normalized = slashPath(filePath).replace(/^\/+/, '')
  const parts = normalized.split('/').filter(Boolean)
  if (parts.length === 0) return [issue(filePath, 'File path is empty.')]

  const issues = []
  if (!ALLOWED_DIRS.has(parts[0])) {
    issues.push(issue(filePath, 'File must be inside one of 数据库, 元数据, 接口, 页面, or 菜单.'))
  }
  if (parts.length > 2) {
    issues.push(issue(filePath, 'Nested directories are not supported.'))
  }
  if (!normalized.endsWith('.md')) {
    issues.push(issue(filePath, 'Generated definition files must use .md.'))
  }
  return issues
}

function validateFile(file) {
  const issues = []
  const category = slashPath(file.path).replace(/^\/+/, '').split('/').filter(Boolean)[0]

  for (const { pattern, message } of FORBIDDEN_PATTERNS) {
    if (pattern.test(file.content)) issues.push(issue(file.path, message))
  }

  for (const match of file.content.matchAll(BUSINESS_REF_RE)) {
    issues.push(issue(file.path, `Quoted business reference '${match[2]}' is forbidden; use an 8-character id.`))
  }

  for (const match of file.content.matchAll(API_CALL_RE)) {
    const call = match[1]
    const apiId = match[3]
    if (!ID_RE.test(apiId)) {
      issues.push(issue(file.path, `${call}(...) first argument must be an 8-character api id, got '${apiId}'.`))
    }
  }

  const blocks = extractXmlBlocks(file.content)
  if (blocks.length === 0) {
    issues.push(issue(file.path, 'No XML content found.'))
    return issues
  }

  blocks.forEach((block, index) => {
    const label = blocks.length === 1 ? file.path : `${file.path} block ${index + 1}`
    const tags = parseTags(block)
    issues.push(...validateXmlAttributes(label, block))
    if (tags.length === 0) {
      issues.push(issue(label, 'No XML tags found.'))
      return
    }
    issues.push(...validateIds(label, tags))
    issues.push(...validateCategory(category, label, tags))
  })

  return issues
}

function extractXmlBlocks(text) {
  const blocks = [...text.matchAll(XML_BLOCK_RE)].map(match => match[1].trim()).filter(Boolean)
  if (blocks.length > 0) return blocks
  const stripped = text.trim()
  return stripped ? [stripped] : []
}

function parseTags(block) {
  const tags = []
  const sanitized = removeScriptBodies(block)
  for (const match of sanitized.matchAll(START_TAG_RE)) {
    const rawAttributes = match[2] ?? ''
    tags.push({
      name: match[1],
      attributes: parseAttributes(rawAttributes),
      rawAttributes,
    })
  }
  return tags
}

function validateXmlAttributes(filePath, block) {
  const issues = []
  const sanitized = removeScriptBodies(block)
  for (const match of sanitized.matchAll(START_TAG_RE)) {
    issues.push(...scanAttributeText(filePath, match[1], match[2] ?? ''))
  }
  return issues
}

function scanAttributeText(filePath, tagName, input) {
  const issues = []
  let index = 0
  while (index < input.length) {
    while (index < input.length && /\s/.test(input[index])) index += 1
    if (index >= input.length || input[index] === '/') break

    const nameStart = index
    while (index < input.length && /[\w:.-]/.test(input[index])) index += 1
    const name = input.slice(nameStart, index)
    if (!name) {
      index += 1
      continue
    }

    while (index < input.length && /\s/.test(input[index])) index += 1
    if (input[index] !== '=') {
      issues.push(issue(filePath, `<${tagName}> attribute '${name}' must have a quoted value.`))
      continue
    }
    index += 1
    while (index < input.length && /\s/.test(input[index])) index += 1

    const quote = input[index]
    if (quote !== '"' && quote !== '\'') {
      issues.push(issue(filePath, `<${tagName}> attribute '${name}' value must be quoted.`))
      while (index < input.length && !/\s/.test(input[index]) && input[index] !== '/') index += 1
      continue
    }

    index += 1
    while (index < input.length && input[index] !== quote) index += 1
    if (index >= input.length) {
      issues.push(issue(filePath, `<${tagName}> attribute '${name}' has an unterminated quoted value.`))
      break
    }
    index += 1
  }
  return issues
}

function parseAttributes(input) {
  const attributes = {}
  const attrRe = /([\w:.-]+)\s*=\s*(["'])(.*?)\2/g
  for (const match of input.matchAll(attrRe)) {
    attributes[match[1]] = match[3]
  }
  return attributes
}

function validateIds(filePath, tags) {
  const issues = []
  for (const tag of tags) {
    for (const [attr, value] of Object.entries(tag.attributes)) {
      if (attr === 'id' && !ID_RE.test(value)) {
        issues.push(issue(filePath, `<${tag.name}> id must be 8 characters, got '${value}'.`))
      }
      if (['db', 'table', 'result', 'pageId'].includes(attr) && !ID_RE.test(value)) {
        issues.push(issue(filePath, `<${tag.name}> ${attr} must reference an 8-character id, got '${value}'.`))
      }
    }
  }
  return issues
}

function validateCategory(category, filePath, tags) {
  const root = tags[0]
  if (!root) return []
  switch (category) {
    case '数据库':
      return validateRoot(filePath, root, 'db')
    case '元数据':
      return validateMetadata(filePath, root)
    case '接口':
      return validateApi(filePath, root, tags)
    case '页面':
      return validatePage(filePath, root, tags)
    case '菜单':
      return validateMenu(filePath, root)
    default:
      return []
  }
}

function validateRoot(filePath, root, expected) {
  if (root.name !== expected) return [issue(filePath, `Expected root <${expected}>, got <${root.name}>.`)]
  return root.attributes.id ? [] : [issue(filePath, `<${expected}> must include id.`)]
}

function validateMetadata(filePath, root) {
  const issues = validateRoot(filePath, root, 'table')
  if (root.name === 'table' && !root.attributes.db) {
    issues.push(issue(filePath, '<table> must reference database id with db="...".'))
  }
  return issues
}

function validateApi(filePath, root, tags) {
  const issues = validateRoot(filePath, root, 'api')
  if (root.name !== 'api') return issues
  if (!['get', 'post', 'put', 'delete'].includes(root.attributes.method ?? '')) {
    issues.push(issue(filePath, '<api> method must be get, post, put, or delete.'))
  }
  for (const tag of tags.filter(item => item.name === 'meta')) {
    if (!['query', 'get', 'insert', 'update', 'delete'].includes(tag.attributes.type ?? '')) {
      issues.push(issue(filePath, '<meta> type must be query, get, insert, update, or delete.'))
    }
  }
  return issues
}

function validatePage(filePath, root, tags) {
  const issues = validateRoot(filePath, root, 'page')
  if (root.name !== 'page') return issues
  for (const tag of tags.filter(item => item.name === 'module')) {
    if ('moduleId' in tag.attributes) issues.push(issue(filePath, '<module> must not use moduleId.'))
    if (!tag.attributes.pageId) issues.push(issue(filePath, '<module> must include pageId.'))
    if (!tag.attributes.ref) issues.push(issue(filePath, '<module> must include ref.'))
    if (!tag.attributes.params) issues.push(issue(filePath, '<module> must include params.'))
  }
  for (const tag of tags.filter(item => item.name === 'modal')) {
    if (!tag.attributes.ref) issues.push(issue(filePath, '<modal> must include ref.'))
  }
  for (const tag of tags.filter(item => item.name === 'button')) {
    if (!tag.attributes.onClick) {
      const name = tag.attributes.name ? ` name='${tag.attributes.name}'` : ''
      issues.push(issue(filePath, `<button${name}> must include onClick.`))
    }
  }
  return issues
}

function validateMenu(filePath, root) {
  const issues = validateRoot(filePath, root, 'menu')
  if (root.name === 'menu' && !root.attributes.pageId) {
    issues.push(issue(filePath, '<menu> must include pageId.'))
  }
  return issues
}

function removeScriptBodies(block) {
  return block.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '<script></script>')
}

function issue(filePath, message) {
  return { path: filePath, message, severity: 'error' }
}

function slashPath(value) {
  return value.replace(/\\/g, '/').replace(/\/+/g, '/')
}

function errorMessage(error) {
  return error instanceof Error ? error.message : String(error)
}

function printHelp() {
  console.log(`Usage: node skills/locode/scripts/validate_lowcode.mjs <output-root>

Validates 乐扣低代码 Markdown definition files under:
  数据库, 元数据, 接口, 页面, 菜单

This validator is bundled with the locode skill and does not require Python or repository runtime changes.
It reads a real local filesystem directory. It cannot read Web/IndexedDB virtual workspaces such as /workspace.
`)
}
