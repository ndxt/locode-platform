"""Read original rejected application identities; never retry application POST."""
import json
from datetime import datetime, timezone
from pathlib import Path
import pymysql

run = Path(__file__).resolve().parent
path = run / 'run-manifest.json'
manifest = json.loads(path.read_text(encoding='utf-8-sig'))
private = json.loads(Path('C:/Users/codef/.locode/version-work/2026-10-02-local-mysql/connection-private.json').read_text())
assert private['host'] == '127.0.0.1' and private['developmentDatabase'] == 'locotest'
old = 'SHENBI_CHECK1003_6FB2'
assert manifest['resourceScope']['applicationId'] == old and not manifest['frozen']
connection = pymysql.connect(host=private['host'], port=private['port'], user=private['user'], password=private['password'], database='locotest', cursorclass=pymysql.cursors.DictCursor)
checks = []
with connection:
    with connection.cursor() as cursor:
        for table, column in [('f_application_info','APPLICATION_ID'),('f_module_info','APPLICATION_ID'),('f_work_group','group_id'),('f_file_library_info','library_id'),('f_im_group','GROUP_ID'),('f_im_group_member','GROUP_ID')]:
            cursor.execute(f'SELECT COUNT(*) AS rowCount FROM `{table}` WHERE `{column}`=%s', (old,))
            count = cursor.fetchone()['rowCount']
            checks.append({'table': table, 'column': column, 'originalIdentity': old, 'rowCount': count})
        cursor.execute('SELECT TABLE_NAME,COLUMN_NAME,CHARACTER_MAXIMUM_LENGTH FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=%s AND TABLE_NAME=%s AND COLUMN_NAME=%s', ('locotest','f_module_info','APPLICATION_ID'))
        capacity = cursor.fetchall()
        cursor.execute('SELECT COUNT(*) AS rowCount FROM f_application_info WHERE APPLICATION_ID=%s', ('SC6FB2',))
        new_baseline = cursor.fetchone()['rowCount']
assert all(c['rowCount'] == 0 for c in checks) and new_baseline == 0
observed = datetime.now(timezone.utc).isoformat()
evidence = {'runId':manifest['runId'],'observedAt':observed,'originalApplicationId':old,'checks':checks,'capacity':capacity,'newNativeApplicationId':'SC6FB2','newIdentityBaselineRows':new_baseline,'originalTransactionOutcome':'failed-and-rolled-back','sourceFailure':{'httpStatus':200,'businessCode':601,'databaseError':'Data too long for F_MODULE_INFO.APPLICATION_ID','evidenceSource':'current backend startup log'},'noPOSTInRecovery':True}
(run/'application-create-recovery.json').write_text(json.dumps(evidence,indent=2)+'\n',encoding='utf-8')
operations = manifest['unknownOperations']
entry = next(x for x in operations if x.get('preparationKey') == 'application-create')
operations.remove(entry)
entry.update(observedOutcome='rejected', recoveryReadOutcome='zero-original-application-and-dependent-rows', readbackRef='application-create-recovery.json', observedAt=observed)
manifest['rejectedOperations'].append(entry)
event = {'eventId':'S01','observedAt':observed,'kind':'unfrozen-native-resource-identity-adjustment','oldValue':{'applicationId':old},'newValue':{'applicationId':'SC6FB2'},'reason':'Native module APPLICATION_ID capacity is 8; original create failed and original six domain identities independently read as absent','impact':['A01 resource preparation','future application bindings'],'approvalSource':'User authorized independent new fixture; actual applicationId per native contract; original run/case/namespace unchanged','denominatorChange':False,'evidenceRef':'application-create-recovery.json'}
manifest['resourceScope']['applicationId']='SC6FB2'
manifest['resourceScope']['allowedWriteTargets']=[x.replace('application:'+old,'application:SC6FB2') for x in manifest['resourceScope']['allowedWriteTargets']]
for permission in manifest['resourceScope']['allowedPermissionChanges']:
    permission['applicationId']='SC6FB2'
manifest['scopeEvents'].append(event)
with (run/'scope-events.jsonl').open('a',encoding='utf-8') as stream:stream.write(json.dumps(event,ensure_ascii=False)+'\n')
manifest['interventions'].append({'id':'I05','initiator':'Codex','kind':'test-preparation-contract-correction','action':'Audited original application failure and zero rows; switched unfrozen native applicationId to match existing capacity; did not replay original POST'})
path.write_text(json.dumps(manifest,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
print(json.dumps({'originalOutcome':'rejected','unknownOperationsRemaining':len(operations),'newApplicationId':'SC6FB2','businessRowsWritten':0}))
