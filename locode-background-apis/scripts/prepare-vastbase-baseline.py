"""Reproduce the reviewed Vastbase DDL from the pinned MySQL final schema.

This is a build-time converter for this baseline, never a live migration runner.
"""
import hashlib
import json
import pathlib
import re

ROOT = pathlib.Path(__file__).resolve().parents[1] / 'src/main/resources/db/bootstrap'
source = (ROOT / 'createTables.sql').read_text(encoding='utf-8')
out = ['-- Vastbase PG final schema, derived from the cloud-v0.1.70 MySQL final schema.',
       '-- Unquoted lowercase identifiers; JSON remains text. No historical migrations.']
comments = []

def identifier(value):
    value = value.lower()
    if len(value) > 63:
        value = value[:50] + '_' + hashlib.sha256(value.encode()).hexdigest()[:12]
    return value

def normalize(value):
    value = re.sub(r'`([^`]+)`', lambda m: identifier(m[1]), value)
    value = re.sub(r'\s+CHARACTER SET \w+|\s+COLLATE \w+', '', value, flags=re.I)
    value = re.sub(r'\bdatetime(\(\d+\))?', lambda m: 'timestamp' + (m[1] or '') + ' without time zone', value, flags=re.I)
    value = re.sub(r'\b(longtext|json)\b', 'text', value, flags=re.I)
    value = re.sub(r'\btinyint\b', 'smallint', value, flags=re.I)
    value = re.sub(r'_(?:ascii|utf8mb4)(?=\')', '', value)
    return value

blocks = list(re.finditer(r'CREATE TABLE\s+(?:IF NOT EXISTS\s+)?`?([A-Za-z0-9_]+)`?\s*\((.*?)\)\s*(?:ENGINE=[^;]+;|;)', source, re.S | re.I))
assert len(blocks) == 84, f'Unexpected schema: {len(blocks)} tables'
for block in blocks:
    table = identifier(block[1])
    rows, indexes = [], []
    for raw in block[2].strip().splitlines():
        row = raw.strip().rstrip(',')
        comment = re.search(r"\s+COMMENT\s+('(?:''|[^'])*')", row, re.I)
        if comment:
            column = re.match(r'`([^`]+)`', row)
            if column:
                comments.append(f'COMMENT ON COLUMN {table}.{identifier(column[1])} IS {comment[1]};')
            row = row[:comment.start()] + row[comment.end():]
        key = re.match(r'(UNIQUE )?KEY `?([A-Za-z0-9_]+)`?\s*(\(.*\))$', row)
        if key:
            indexes.append('CREATE ' + ('UNIQUE ' if key[1] else '') + 'INDEX '
                           + identifier(table + '_' + key[2]) + ' ON ' + table + ' ' + normalize(key[3]) + ';')
            continue
        row = re.sub(r'CONSTRAINT `([^`]+)`', lambda m: 'CONSTRAINT ' + identifier(table + '_' + m[1]), row)
        rows.append(normalize(row))
    out.append('CREATE TABLE ' + table + ' (\n  ' + ',\n  '.join(rows) + '\n);')
    out.extend(indexes)

view = re.search(r'CREATE OR REPLACE VIEW\b.*?;', source, re.S | re.I).group(0)
view = normalize(view)
view = view.replace("GROUP_CONCAT(DISTINCT bb.node_name SEPARATOR ',')", "string_agg(DISTINCT bb.node_name, ',')")
out.extend(comments)
out.append(view)
(ROOT / 'createTables-vastbase.sql').write_text('\n\n'.join(out) + '\n', encoding='utf-8')
(ROOT / 'vastbase-pg-first-install.json').write_text(json.dumps({
    'formatVersion': 1,
    'baselineId': 'vastbase-pg-first-install-20261102-v1',
    'scripts': ['db/bootstrap/createTables-vastbase.sql'],
    'referenceData': 'db/bootstrap/referenceData.sql',
    'sourceSha256': hashlib.sha256((ROOT / 'createTables.sql').read_bytes()).hexdigest(),
}, indent=2) + '\n', encoding='utf-8')
print(f'Generated {len(blocks)} tables, {len(comments)} column comments and one view')
