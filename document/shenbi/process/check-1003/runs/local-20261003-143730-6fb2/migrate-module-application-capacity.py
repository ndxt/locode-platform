"""Apply the reviewed, one-column metadata migration with preserved-row evidence."""
import hashlib
import json
import re
import sys
from datetime import datetime, timezone
from pathlib import Path
import pymysql

run = Path(__file__).resolve().parent
manifest = json.loads((run / 'run-manifest.json').read_text(encoding='utf-8-sig'))
assert manifest['kind'] == 'local_acceptance_manifest'
assert manifest['environment']['actualMetadataDatabaseSchema'] == 'locotest'
assert not manifest['model']['traceIds'] and not manifest['unknownOperations']
evidence = run / 'module-application-capacity-migration.json'
recover_only = sys.argv[1:] == ['--recover-readonly']
assert recover_only or not sys.argv[1:], 'Unknown argument'
if not recover_only and evidence.exists():
    prior = json.loads(evidence.read_text(encoding='utf-8'))
    assert prior['outcome'] == 'rejected' and prior.get('recoveryConfirmedNoChange'), 'Read the prior intent and native column; never replay an unknown DDL'
    evidence = run / 'module-application-capacity-migration-v2.json'
    assert not evidence.exists(), 'Read the version 2 intent by original identity'
migration = run.parents[4] / 'platform/sql/20261003_module_identity_capacity.sql'
source = migration.read_text(encoding='utf-8-sig')
assert "SET targets=JSON_ARRAY(JSON_ARRAY('F_MODULE_INFO','APPLICATION_ID',32));" in source
assert source.count("JSON_ARRAY('F_") == 1

def plain(value):
    value = value.strip()
    for wrapper in ('**', '`'):
        if value.startswith(wrapper) and value.endswith(wrapper):
            value = value[len(wrapper):-len(wrapper)]
    return value

private = Path('C:/develop/MySql.md').read_text(encoding='utf-8-sig')
rows = [[plain(cell) for cell in line.strip().strip('|').split('|')]
        for line in private.splitlines() if '|' in line and 'root' in line.lower()]
rows = [row for row in rows if re.fullmatch(r'root(?:\s*[@（(].*)?', row[0], re.I)]
assert len(rows) == 1 and len(rows[0]) >= 2
password = rows[0][1]
if re.search(r'空密码|无密码|密码为空|没有密码', password):
    password = ''
else:
    assert password and password.isascii() and not re.search(r'未提供|placeholder', password, re.I)

intent = {'runId': manifest['runId'], 'kind': 'module-application-id-capacity-repair',
          'schema': 'locotest', 'table': 'f_module_info', 'column': 'APPLICATION_ID',
          'targetLength': 32, 'moduleIdTargetLength': 32,
          'authorizationSource': 'User requested database and project script repair; designated C:/develop/MySql.md',
          'migrationSha256': hashlib.sha256(source.encode('utf-8')).hexdigest(),
          'preparedAt': datetime.now(timezone.utc).isoformat(), 'outcome': 'prepared'}

def write():
    evidence.write_text(json.dumps(intent, ensure_ascii=False, indent=2, default=str) + '\n', encoding='utf-8')

def digest(value):
    return hashlib.sha256(json.dumps(value, ensure_ascii=False, sort_keys=True, default=str).encode('utf-8')).hexdigest()

connection = pymysql.connect(host='localhost', port=3306, user='root', password=password,
                             database='locotest', cursorclass=pymysql.cursors.DictCursor,
                             connect_timeout=5, read_timeout=30, write_timeout=30)
if not recover_only:
    write()
with connection:
    with connection.cursor() as cursor:
        cursor.execute("SELECT TABLE_NAME,COLUMN_NAME,DATA_TYPE,CHARACTER_MAXIMUM_LENGTH,IS_NULLABLE,COLUMN_DEFAULT,CHARACTER_SET_NAME,COLLATION_NAME,COLUMN_COMMENT,EXTRA FROM information_schema.columns WHERE table_schema=DATABASE() AND UPPER(table_name)='F_MODULE_INFO' ORDER BY ORDINAL_POSITION")
        before_columns = cursor.fetchall()
        by_name = {row['COLUMN_NAME'].upper(): row for row in before_columns}
        assert by_name['APPLICATION_ID']['DATA_TYPE'] == 'varchar'
        assert by_name['APPLICATION_ID']['CHARACTER_MAXIMUM_LENGTH'] == 8
        assert by_name['MODULE_ID']['CHARACTER_MAXIMUM_LENGTH'] == 32
        cursor.execute('SHOW INDEX FROM f_module_info')
        before_indexes = [{k:v for k,v in row.items() if k != 'Cardinality'} for row in cursor.fetchall()]
        cursor.execute('SELECT * FROM f_module_info ORDER BY MODULE_ID')
        before_rows = cursor.fetchall()
        if recover_only:
            prior = json.loads((run / 'module-application-capacity-migration.json').read_text(encoding='utf-8'))
            cursor.execute("SELECT ROUTINE_NAME FROM information_schema.routines WHERE routine_schema=DATABASE() AND routine_name='locode_module_identity_capacity'")
            routines = cursor.fetchall()
            assert not routines and before_columns == prior['beforeColumns']
            assert before_indexes == prior['beforeIndexes'] and digest(before_rows) == prior['beforeRowsSha256']
            # The first payload was malformed before any executable statement.
            bad_start = source.index('CREATE PROCEDURE ')
            bad_end = source.index('END$$', bad_start) + len('END')
            prior.update(outcome='rejected', rejectionCode=1064, rejectionLayer='SQL-syntax-before-procedure-creation',
                         dispatchedPayloadSha256=hashlib.sha256(source[bad_start:bad_end].encode('utf-8')).hexdigest(),
                         recoveryConfirmedNoChange=True, recoveryObservedAt=datetime.now(timezone.utc).isoformat())
            (run / 'module-application-capacity-migration.json').write_text(json.dumps(prior, ensure_ascii=False, indent=2, default=str)+'\n', encoding='utf-8')
            print(json.dumps({'outcome':'rejected','recoveryConfirmedNoChange':True,'nativeApplicationIdCapacity':8,'nativeModuleIdCapacity':32}))
            sys.exit(0)
        snapshot = Path('C:/Users/codef/.locode/agent-acceptance') / manifest['runId'] / 'module-info-before-migration.json'
        if snapshot.exists():
            original = json.loads(snapshot.read_text(encoding='utf-8'))
            assert original['columns'] == before_columns and original['indexes'] == before_indexes
            assert digest(original['rows']) == digest(before_rows)
        else:
            snapshot.write_text(json.dumps({'columns':before_columns,'indexes':before_indexes,'rows':before_rows}, ensure_ascii=False, indent=2, default=str)+'\n', encoding='utf-8')
        cursor.execute("SELECT ROUTINE_NAME FROM information_schema.routines WHERE routine_schema=DATABASE() AND routine_name='locode_module_identity_capacity'")
        assert not cursor.fetchall(), 'Existing procedure identity; no DDL dispatched'
        intent.update(beforeCapacity=8, beforeRowCount=len(before_rows), beforeRowsSha256=digest(before_rows),
                      snapshotRef=str(snapshot), snapshotSha256=hashlib.sha256(snapshot.read_bytes()).hexdigest(),
                      beforeColumns=before_columns, beforeIndexes=before_indexes, outcome='unknown')
        write()
        start = re.search(r'^CREATE PROCEDURE ', source, re.M).start()
        end = source.index('END$$', start) + len('END')
        cursor.execute(source[start:end])
        cursor.execute('CALL locode_module_identity_capacity()')
        while cursor.nextset():
            pass
        cursor.execute('DROP PROCEDURE locode_module_identity_capacity')
        cursor.execute("SELECT TABLE_NAME,COLUMN_NAME,DATA_TYPE,CHARACTER_MAXIMUM_LENGTH,IS_NULLABLE,COLUMN_DEFAULT,CHARACTER_SET_NAME,COLLATION_NAME,COLUMN_COMMENT,EXTRA FROM information_schema.columns WHERE table_schema=DATABASE() AND UPPER(table_name)='F_MODULE_INFO' ORDER BY ORDINAL_POSITION")
        after_columns = cursor.fetchall()
        expected_columns = json.loads(json.dumps(before_columns))
        for row in expected_columns:
            if row['COLUMN_NAME'].upper() == 'APPLICATION_ID':
                row['CHARACTER_MAXIMUM_LENGTH'] = 32
        assert after_columns == expected_columns, 'Unexpected native column change'
        cursor.execute('SHOW INDEX FROM f_module_info')
        after_indexes = [{k:v for k,v in row.items() if k != 'Cardinality'} for row in cursor.fetchall()]
        assert after_indexes == before_indexes, 'Unexpected index change'
        cursor.execute('SELECT * FROM f_module_info ORDER BY MODULE_ID')
        after_rows = cursor.fetchall()
        assert after_rows == before_rows, 'Unexpected module rows or identities changed'
        intent.update(outcome='confirmed', observedAt=datetime.now(timezone.utc).isoformat(),
                      afterCapacity=32, afterModuleIdCapacity=32, afterRowCount=len(after_rows),
                      afterRowsSha256=digest(after_rows), afterColumns=after_columns, indexesPreserved=True,
                      rowsAndIdsPreserved=True)
write()
print(json.dumps({key:intent[key] for key in ('outcome','beforeCapacity','afterCapacity','afterModuleIdCapacity','afterRowCount','rowsAndIdsPreserved','indexesPreserved')}))
