#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const skillsRoot = path.join(repoRoot, 'skills');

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
    (date.getHours() << 11) |
    (date.getMinutes() << 5) |
    Math.floor(date.getSeconds() / 2);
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

function listFiles(dir, baseDir = dir) {
  const files = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === '.DS_Store' || entry.name.endsWith('.zip')) continue;
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...listFiles(fullPath, baseDir));
      continue;
    }
    if (entry.isFile()) {
      files.push({
        fullPath,
        relativePath: path.relative(baseDir, fullPath).replace(/\\/g, '/'),
        stat: fs.statSync(fullPath),
      });
    }
  }
  return files.sort((a, b) => a.relativePath.localeCompare(b.relativePath));
}

function localFileHeader(entry, nameBuffer, data) {
  const { time, date } = dosDateTime(entry.stat.mtime);
  const crc = crc32(data);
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
      writeUInt32(data.length),
      writeUInt32(data.length),
      writeUInt16(nameBuffer.length),
      writeUInt16(0),
      nameBuffer,
    ]),
  };
}

function centralDirectoryHeader(entry, nameBuffer, data, crc, offset) {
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
    writeUInt32(data.length),
    writeUInt32(data.length),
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
    const data = fs.readFileSync(entry.fullPath);
    const nameBuffer = Buffer.from(entry.archivePath, 'utf8');
    const local = localFileHeader(entry, nameBuffer, data);
    fileParts.push(local.buffer, data);
    centralParts.push(centralDirectoryHeader(entry, nameBuffer, data, local.crc, offset));
    offset += local.buffer.length + data.length;
  }

  const centralDirectory = Buffer.concat(centralParts);
  const end = endOfCentralDirectory(centralDirectory.length, offset, entries.length);
  fs.writeFileSync(outputPath, Buffer.concat([...fileParts, centralDirectory, end]));
}

function main() {
  if (!fs.existsSync(skillsRoot)) {
    throw new Error(`Skills directory not found: ${skillsRoot}`);
  }

  const skillDirs = fs
    .readdirSync(skillsRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();

  if (skillDirs.length === 0) {
    throw new Error(`No skill directories found under ${skillsRoot}`);
  }

  for (const skillName of skillDirs) {
    const skillDir = path.join(skillsRoot, skillName);
    const skillMd = path.join(skillDir, 'SKILL.md');
    if (!fs.existsSync(skillMd)) {
      console.warn(`Skipping ${skillName}: SKILL.md not found`);
      continue;
    }

    const outputPath = path.join(skillsRoot, `${skillName}.zip`);
    const entries = listFiles(skillDir).map((entry) => ({
      ...entry,
      archivePath: `${skillName}/${entry.relativePath}`,
    }));
    createZip(entries, outputPath);
    console.log(`Packed ${path.relative(repoRoot, outputPath)} (${entries.length} files)`);
  }
}

main();
