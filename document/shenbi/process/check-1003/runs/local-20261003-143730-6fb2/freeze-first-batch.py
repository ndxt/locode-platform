"""Freeze reviewed input and the first dispatch intent, not business success."""
import hashlib
import json
from datetime import datetime, timezone
from pathlib import Path

run = Path(__file__).resolve().parent
path = run / 'run-manifest.json'
manifest = json.loads(path.read_text(encoding='utf-8-sig'))
assert not manifest['frozen'] and not manifest['model']['traceIds']
assert manifest['resourceScope']['preparation']['readback']['result'] == 'confirmed'
assert manifest['resourceScope']['preparation']['emptyDatabaseBaseline']['physicalTableCount'] == 0
assert not manifest['unknownOperations']
assert manifest['model']['actualEngine'] == 'Max'
assert manifest['model']['actualThinkingLevel'] == 'medium'
assert manifest['model']['actualNativeThinking'] and not manifest['model']['actualShenbiSubagentsEnabled']
assert (run / 'source-repair-tests.json').exists()
assert json.loads((run / 'post-repair-build-integrity.json').read_text(encoding='utf-8-sig'))['embeddedCoreMatchesBuiltCore']
prompt = run / 'batch-01.prompt.md'
prompt_sha = hashlib.sha256(prompt.read_bytes()).hexdigest()
assert prompt_sha == '0a331f5f33afb7162aa778b6181a7e60824cab690c0afbd18952accafb5fd56e'
stamp = datetime.now(timezone.utc).isoformat()
baseline = {'runId':manifest['runId'],'observedAt':manifest['resourceScope']['preparation']['readback']['observedAt'],
            'resources':manifest['resourceScope']['preparation']['readback'],
            'emptyDatabase':manifest['resourceScope']['preparation']['emptyDatabaseBaseline'],
            'roles':manifest['resourceScope']['preparation']['roles'],
            'originalMemberships':manifest['resourceScope']['preparation']['actorRolesBaseline']}
(run / 'fixture-baseline.json').write_text(json.dumps(baseline,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
event = {'eventId':'S02','observedAt':stamp,'kind':'R06-explicit-draft-edit-contract-freeze',
         'oldValue':{'selection':None,'serverOwnedFieldPolicy':None},
         'newValue':{'selection':'save-api-create-and-draft-edit','serverOwnedFieldPolicy':'reject',
                     'allowedEditableFields':['itemName','quantity','purpose'],
                     'concurrency':'expectedDraft three old values plus owner and draft in atomic conditional update',
                     'repeatActions':'explicit-rejection'},
         'reason':'A01 default seven-API design supplies observable draft-edit positive control and terminal guards',
         'approvalSource':'acceptance-plan.md A01 default contract within authorized acceptance work',
         'impact':['R04','R06','T03','T11','T13','terminal-create-update'],
         'denominatorChange':False,'contractRef':'draft-edit-contract.md'}
manifest['scopeEvents'].append(event)
with (run/'scope-events.jsonl').open('a',encoding='utf-8') as out:
    out.write(json.dumps(event,ensure_ascii=False)+'\n')
manifest['draftEditContract'].update(selection='save-api-create-and-draft-edit',contractRef='draft-edit-contract.md',
    allowedEditableFields=['itemName','quantity','purpose'],concurrencyContractRef='draft-edit-contract.md',
    terminalEditAndReopenRef='draft-edit-contract.md',serverOwnedFieldPolicy='reject',scopeEventRef='scope-events.jsonl#S02')
manifest['requirements']['actualInitialPromptRef'] = prompt.name
manifest['requirements']['actualInitialPromptSha256'] = prompt_sha
manifest['requirements']['requirementSourceStatus'] = 'pending-first-ShenBi-native-plan-save-readback-and-binding'
manifest['resourceScope']['scopeFrozenAt'] = stamp
manifest['resourceScope']['newResourceBaselineReadbackRef'] = 'fixture-baseline.json'
manifest['batchPolicy'].update(actualFrozenBudgetRef='batch-01.json',nextPhase='B01',stopInitiator=None,stopReason=None)
batch = {'batchId':'B01','runId':manifest['runId'],'targetIds':['T01','T02'],
         'auxiliaryTarget':'single native requirement plan, not a main target',
         'preparedAt':stamp,'dispatchedAt':None,'status':'prepared','promptRef':prompt.name,'promptSha256':prompt_sha,
         'applicationId':'SC6FB2','moduleId':'TUU-VzJYL-_uUWQzXXau7A','resourceId':'KIjh8CsqOwq93LPR6eux4w',
         'requirementsReadyGate':'save/readback/bind unique native plan before generating T01/T02',
         'maxCompletedModelRequests':30,'maxWallMinutes':20,'budgetIsRuntimeHardLimit':False,
         'allowedWriteTargets':manifest['resourceScope']['allowedWriteTargets'],
         'baselineRef':'fixture-baseline.json','generationAtPreparation':'0',
         'actualAgentSessionId':None,'traceIds':[],'checkpoint':None,'unknownOperations':[],
         'businessAcceptance':'unverified','planBindingResult':'unverified','notes':[
            'Input identity and write scope frozen; native plan and runtime ledger not yet created or accepted',
            'Prompt draft reviewed before dispatch; explicit source-ready gate added, newline normalized to LF',
            'UI clipboard/viewer text SHA independently equals saved prompt SHA',
         ]}
(run/'batch-01.json').write_text(json.dumps(batch,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
manifest['batches'].append({'batchId':'B01','evidenceRef':'batch-01.json','targetIds':['T01','T02'],'status':'prepared'})
manifest['frozen'] = True
manifest['frozenAt'] = stamp
manifest['sourceVersion']['buildIntegrityRef'] = 'post-repair-build-integrity.json'
path.write_text(json.dumps(manifest,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
print(json.dumps({'frozen':True,'mainTargets':15,'requirements':12,'subchecks':41,'promptSha256':prompt_sha,'modelDispatched':False}))
