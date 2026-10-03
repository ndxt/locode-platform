"""Execute reviewed new-schema preparation with user-designated local admin source."""
import hashlib
import json
import re
from datetime import datetime, timezone
from pathlib import Path
import pymysql

run = Path(__file__).resolve().parent
manifest_path = run / 'run-manifest.json'
manifest = json.loads(manifest_path.read_text(encoding='utf-8-sig'))
assert manifest['kind'] == 'local_acceptance_manifest'
assert manifest['resourceScope']['actualBusinessDatabaseSchema'] == 'shenbi_check_1003_6fb2'
def unformat(value):
    value = value.strip()
    for wrapper in ('**', '`'):
        if value.startswith(wrapper) and value.endswith(wrapper):
            value = value[len(wrapper):-len(wrapper)]
    return value
private_text = Path('C:/develop/MySql.md').read_text(encoding='utf-8-sig')
rows = [[unformat(cell) for cell in line.strip().strip('|').split('|')]
    for line in private_text.splitlines() if '|' in line and 'root' in line.lower()]
rows = [row for row in rows if re.fullmatch(r'root(?:\s*[@（(].*)?', row[0], re.I)]
assert len(rows) == 1 and len(rows[0]) >= 2, 'Cannot unambiguously parse designated admin credential table'
password = rows[0][1]
assert not re.search(r'未提供|placeholder', password, re.I)
if re.search(r'空密码|无密码|密码为空|没有密码', password):
    password = ''
else:
    assert password and password.isascii(), 'Credential table contains a description instead of a usable credential'
connection = pymysql.connect(host='localhost', port=3306, user='root', password=password,
    cursorclass=pymysql.cursors.DictCursor, connect_timeout=5, read_timeout=20, write_timeout=20)
evidence_path = run / 'schema-admin-preparation.json'
assert not evidence_path.exists(), 'Recover prior admin preparation by original schema, never replay it'
sql = (run / 'mysql-schema-preparation.sql').read_bytes()
intent = {'runId':manifest['runId'],'kind':'authorized-empty-schema-preparation',
    'schema':'shenbi_check_1003_6fb2','inputSha256':hashlib.sha256(sql).hexdigest(),
    'authorizationSource':'User explicitly designated C:/develop/MySql.md and requested script execution',
    'preparedAt':datetime.now(timezone.utc).isoformat(),'outcome':'prepared'}
def save():evidence_path.write_text(json.dumps(intent,indent=2)+'\n',encoding='utf-8')
save()
with connection:
    with connection.cursor() as cursor:
        cursor.execute('SELECT SCHEMA_NAME FROM information_schema.SCHEMATA WHERE SCHEMA_NAME IN (%s,%s)',('locotest','shenbi_check_1003_6fb2'))
        baseline = cursor.fetchall()
        assert baseline == [{'SCHEMA_NAME':'locotest'}], 'Unexpected database baseline; no DDL dispatched'
        intent['outcome']='unknown'
        save()
        cursor.execute('CREATE DATABASE `shenbi_check_1003_6fb2` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci')
        cursor.execute("GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, INDEX, REFERENCES ON `shenbi_check_1003_6fb2`.* TO 'locode'@'%'")
        cursor.execute('SELECT SCHEMA_NAME,DEFAULT_CHARACTER_SET_NAME,DEFAULT_COLLATION_NAME FROM information_schema.SCHEMATA WHERE SCHEMA_NAME=%s',('shenbi_check_1003_6fb2',))
        schema_readback = cursor.fetchall()
        cursor.execute('SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA=%s',('shenbi_check_1003_6fb2',))
        tables = cursor.fetchall()
        cursor.execute('SELECT PRIVILEGE_TYPE FROM information_schema.SCHEMA_PRIVILEGES WHERE TABLE_SCHEMA=%s AND GRANTEE=%s',('shenbi_check_1003_6fb2',"'locode'@'%'"))
        grants = sorted(row['PRIVILEGE_TYPE'] for row in cursor.fetchall())
        assert len(schema_readback)==1 and not tables
        assert grants == sorted(['SELECT','INSERT','UPDATE','DELETE','CREATE','ALTER','INDEX','REFERENCES'])
intent.update(outcome='confirmed',schemaReadback=schema_readback,tableCount=0,grants=grants,observedAt=datetime.now(timezone.utc).isoformat())
save()
manifest['resourceScope']['databasePreparation']={'result':'passed','schema':'shenbi_check_1003_6fb2','empty':True,'evidenceRef':evidence_path.name}
manifest['confirmedOperations'].append({'operationKind':intent['kind'],'targetIdentityRef':intent['schema'],'observedOutcome':'confirmed','readbackRef':evidence_path.name})
manifest['blockers']=[x for x in manifest['blockers'] if x.get('id')!='A01-MYSQL-CREATE-SCHEMA']
manifest_path.write_text(json.dumps(manifest,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
print(json.dumps({'schema':intent['schema'],'outcome':intent['outcome'],'tableCount':0,'grantCount':len(grants)}))
