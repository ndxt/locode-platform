"""Prepare only the explicitly new empty acceptance schema; no business table DDL."""
import hashlib
import json
import re
import sys
from datetime import datetime, timezone
from pathlib import Path

import pymysql

manifest_path = Path(sys.argv[1]).resolve()
manifest = json.loads(manifest_path.read_text(encoding='utf-8-sig'))
assert manifest['kind'] == 'local_acceptance_manifest'
assert manifest['batchPolicy']['nextPhase'] == 'A01'
assert manifest['environment']['preflightResult'] == 'passed'
assert manifest['environment']['actualMetadataDatabaseHost'] == '127.0.0.1'
assert manifest['environment']['actualMetadataDatabaseSchema'] == 'locotest'
schema = manifest['resourceScope']['actualBusinessDatabaseSchema']
assert re.fullmatch(r'shenbi_check_1003_[a-z0-9_]+', schema)
private = json.loads(Path('C:/Users/codef/.locode/version-work/2026-10-02-local-mysql/connection-private.json').read_text(encoding='utf-8'))
assert private['host'] == '127.0.0.1' and private['developmentDatabase'] == 'locotest'
connection = pymysql.connect(host=private['host'], port=private['port'], user=private['user'], password=private['password'],
    charset='utf8mb4', cursorclass=pymysql.cursors.DictCursor, connect_timeout=5, read_timeout=20, write_timeout=20)
evidence_path = manifest_path.parent / 'schema-preparation.json'
assert not evidence_path.exists(), 'Existing preparation must be recovered by its original identity'
intent = {'runId': manifest['runId'], 'operationKind': 'test-preparation-create-empty-schema', 'schema': schema,
    'host': private['host'], 'preparedAt': datetime.now(timezone.utc).isoformat(), 'outcome': 'prepared'}
evidence_path.write_text(json.dumps(intent, indent=2) + '\n', encoding='utf-8')
with connection:
    with connection.cursor() as cursor:
        cursor.execute('SELECT SCHEMA_NAME FROM information_schema.SCHEMATA WHERE SCHEMA_NAME=%s', (schema,))
        assert not cursor.fetchall(), 'Schema already exists: do not overwrite or claim ownership'
        intent['outcome'] = 'unknown'
        evidence_path.write_text(json.dumps(intent, indent=2) + '\n', encoding='utf-8')
        cursor.execute(f'CREATE DATABASE `{schema}` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci')
        cursor.execute('SELECT SCHEMA_NAME,DEFAULT_CHARACTER_SET_NAME,DEFAULT_COLLATION_NAME FROM information_schema.SCHEMATA WHERE SCHEMA_NAME=%s', (schema,))
        readback = cursor.fetchall()
        cursor.execute('SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA=%s', (schema,))
        tables = cursor.fetchall()
        assert len(readback) == 1 and not tables
intent.update(outcome='confirmed', readback=readback, businessTables=tables, observedAt=datetime.now(timezone.utc).isoformat())
evidence_path.write_text(json.dumps(intent, indent=2) + '\n', encoding='utf-8')
manifest['confirmedOperations'].append({'operationKind': intent['operationKind'], 'targetIdentityRef': schema, 'readbackRef': evidence_path.name, 'observedOutcome': 'confirmed'})
manifest_path.write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + '\n', encoding='utf-8')
print(json.dumps({'schema': schema, 'outcome': intent['outcome'], 'businessTables': 0}))
