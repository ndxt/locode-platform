#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createSkillsBundle,
  resolveCanonicalSkillsRoot,
  SKILL_NAMES,
} from '../packages/locode-skills/src/manifest.mjs';

const scriptPath = fileURLToPath(import.meta.url);
const repoRoot = path.resolve(path.dirname(scriptPath), '..');

const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n += 1) {
  let c = n;
  for (let k = 0; k < 8; k += 1) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[n] = c >>> 0;
}

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function dosDateTime(date) {
  const year = Math.max(1980, date.getFullYear());
  const time =
    (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2);
  const dosDate = ((year - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
  return { time, date: dosDate };
}

function writeUInt16(value) {
  const buffer = Buffer.allocUnsafe(2);
  buffer.writeUInt16LE(value);
  return buffer;
}

function writeUInt32(value) {
  const buffer = Buffer.allocUnsafe(4);
  buffer.writeUInt32LE(value >>> 0);
  return buffer;
}

function localFileHeader(entry, nameBuffer) {
  const { time, date } = dosDateTime(entry.stat.mtime);
  const crc = crc32(entry.content);
  return {
    crc,
    buffer: Buffer.concat([
      writeUInt32(0x04034b50),
      writeUInt16(20),
      writeUInt16(0x0800),
      writeUInt16(0),
      writeUInt16(time),
      writeUInt16(date),
      writeUInt32(crc),
      writeUInt32(entry.content.length),
      writeUInt32(entry.content.length),
      writeUInt16(nameBuffer.length),
      writeUInt16(0),
      nameBuffer,
    ]),
  };
}

function centralDirectoryHeader(entry, nameBuffer, crc, offset) {
  const { time, date } = dosDateTime(entry.stat.mtime);
  return Buffer.concat([
    writeUInt32(0x02014b50),
    writeUInt16(20),
    writeUInt16(20),
    writeUInt16(0x0800),
    writeUInt16(0),
    writeUInt16(time),
    writeUInt16(date),
    writeUInt32(crc),
    writeUInt32(entry.content.length),
    writeUInt32(entry.content.length),
    writeUInt16(nameBuffer.length),
    writeUInt16(0),
    writeUInt16(0),
    writeUInt16(0),
    writeUInt16(0),
    writeUInt32(0),
    writeUInt32(offset),
    nameBuffer,
  ]);
}

function endOfCentralDirectory(centralDirectorySize, centralDirectoryOffset, entryCount) {
  return Buffer.concat([
    writeUInt32(0x06054b50),
    writeUInt16(0),
    writeUInt16(0),
    writeUInt16(entryCount),
    writeUInt16(entryCount),
    writeUInt32(centralDirectorySize),
    writeUInt32(centralDirectoryOffset),
    writeUInt16(0),
  ]);
}

function createZip(entries, outputPath) {
  const fileParts = [];
  const centralParts = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuffer = Buffer.from(entry.archivePath, 'utf8');
    const local = localFileHeader(entry, nameBuffer);
    fileParts.push(local.buffer, entry.content);
    centralParts.push(centralDirectoryHeader(entry, nameBuffer, local.crc, offset));
    offset += local.buffer.length + entry.content.length;
  }

  const centralDirectory = Buffer.concat(centralParts);
  const end = endOfCentralDirectory(centralDirectory.length, offset, entries.length);
  fs.writeFileSync(outputPath, Buffer.concat([...fileParts, centralDirectory, end]));
}

export function createSkillArchiveEntries(bundle, skillName) {
  const files = bundle.filesBySkill.get(skillName);
  if (!files) throw new Error(`Locode skill bundle is incomplete: ${skillName}`);
  return files.map((file) => ({
    ...file,
    archivePath: `${skillName}/${file.relativePath}`,
    stat: fs.statSync(file.fullPath),
  }));
}

export function packageSkills({
  sourceRoot = resolveCanonicalSkillsRoot(),
  outputRoot = sourceRoot,
} = {}) {
  const bundle = createSkillsBundle(sourceRoot);
  fs.mkdirSync(outputRoot, { recursive: true });
  const outputs = [];
  for (const skillName of SKILL_NAMES) {
    const entries = createSkillArchiveEntries(bundle, skillName);
    const outputPath = path.join(outputRoot, `${skillName}.zip`);
    createZip(entries, outputPath);
    outputs.push({ skillName, outputPath, entries });
  }
  return outputs;
}

function parseArgs(argv) {
  let outputRoot = resolveCanonicalSkillsRoot();
  for (let index = 0; index < argv.length; index += 1) {
    if (argv[index] !== '--output' || !argv[index + 1]) {
      throw new Error('Usage: node scripts/package-skills.mjs [--output <directory>]');
    }
    outputRoot = path.resolve(argv[index + 1]);
    index += 1;
  }
  return { outputRoot };
}

function main() {
  const outputs = packageSkills(parseArgs(process.argv.slice(2)));
  for (const output of outputs) {
    console.log(
      `Packed ${path.relative(repoRoot, output.outputPath)} (${output.entries.length} files)`,
    );
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === scriptPath) main();
