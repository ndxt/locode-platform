import json
from datetime import datetime, timezone
from pathlib import Path

rd = Path(__file__).resolve().parent
readback_ref = 'batch-01-recovery-plan-source-readback-1791013378412-a7116c6d.json'
readback = json.loads((rd / readback_ref).read_text(encoding='utf-8'))
assert readback['sourceIntegrityResult'] == 'failed'
source = readback['plans'][0]
assert source['remoteId'] == 'fcdaf1fbf5e247d683711fe3d4630467'
assert source['docType'] == 'requirement' and source['stableIdentityAndContentRevision']
at = datetime.now(timezone.utc).isoformat()
bp = rd / 'batch-01-recovery.json'
b = json.loads(bp.read_text(encoding='utf-8'))
assert b['status'] == 'running' and b['runIdNative'] == 'run_3dee3e81-86ae-4a9b-b710-c622c877343a'
b['status'] = 'stopped-at-wall-observation-budget'
b['stop'] = {
    'initiator': 'Codex', 'action': 'normal UI Stop, no process restart/replay',
    'reason': 'Frozen 7-minute observation reached; source generation remains incomplete.',
    'nativeStartedAt': '2026-10-03T07:31:34.136Z',
    'nativeEndedAt': '2026-10-03T07:38:52.765Z', 'nativeRunStatus': 'aborted',
    'nativeLastCheckpointPersistedAt': '2026-10-03T07:38:52.811Z',
    'wallBudgetReachedAt': '2026-10-03T07:38:34.136Z',
    'observationOverrunMs': 18629, 'budgetIsRuntimeHardLimit': False,
    'startedModelRequests': 8, 'completedModelRequests': 7,
    'failedModelRequests': 1, 'failedBreakdown': {'codexStopAbort': 1},
    'toolsInFlightAfterStop': 0, 'outstandingPermissionsAfterStop': 0,
    'todoWriteCheckpointObserved': False, 'batchLedgerObserved': False,
}
b['checkpoint'] = {'kind': 'runtime-aborted-session-persisted',
                   'at': '2026-10-03T07:38:52.811Z', 'isTodoWriteBatchCheckpoint': False}
b['allocatedPlan']['saveStatus'] = 'not-observed-as-native-saved-identity'
b['actualSavedSource'] = {
    'fileId': source['remoteId'], 'path': source['path'], 'docType': source['docType'],
    'moduleId': source['moduleId'], 'contentRevision': '4',
    'sourceSha256': source['sourceSha256'], 'sourceRef': source['sourceRef'],
    'status': 'native-saved-incomplete', 'unusedPreallocatedIdIsRecoveryTarget': False,
}
b['independentReadbackRef'] = readback_ref
b['independentReadbackSha256'] = '683de19da278502b752dadfe45fc5b683968bcc310c7d7abeec76852db1a2469'
b['sourceIntegrityResult'] = 'failed'
b['planBindingResult'] = 'unverified'
b['businessAcceptance'] = 'unverified'
b['uiPermitReviews'] = [
    {'tool': 'Write', 'path': source['path'], 'content': 'auxiliary plan introduction/identity/targets/dependencies', 'decision': 'allow this request'},
    {'tool': 'Edit', 'path': source['path'], 'content': 'frozen create/edit/terminal contracts and case clauses', 'decision': 'allow this request'},
    {'tool': 'Edit', 'path': source['path'], 'content': 'API/page/mapping acceptance clauses', 'decision': 'allow this request'},
]
b['independentUiEditFailure'] = {
    'toolUseId': 'call_ef6f2a41d8484120809327da',
    'modelRequestId': 'model_92632408-8b46-4465-b45f-75cf0594a644',
    'nativeFailedAt': '2026-10-03T07:38:30.513Z',
    'confirmedReason': 'old-string-not-found', 'nativeErrorCode': None,
    'rawUiMessage': 'String to replace not found in file. String: - 恢复规则：需求源不可读或未就绪时保留原计划身份，checkpoint 停止，不越过此身份再定动作。',
    'evidenceSource': 'original failed Edit tool card expanded in existing session',
}
b['diagnosticCorrection'] = {
    'hostBehavior': 'Write/Edit automatically save Markdown as requirement with actual host UUID32',
    'actualIdentityWins': source['remoteId'],
    'futureArtifactInput': 'read exact existing source first; paths use actual fileId and omit docType; stage retains existing requirement type',
    'reason': 'Host hydrates real ID; forcing plan onto existing requirement would be DOCUMENT_TYPE_IMMUTABLE. No such rejected stage was dispatched.',
    'nextEditRule': 'Use exact current readback anchor, never the failed guessed old_string.',
    'remainingSourceGate': 'complete unique task-requirements block with 12 R and 41 clauses, then actual source verification/ledger/checkpoint',
}
bp.write_text(json.dumps(b, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')

mp = rd / 'run-manifest.json'
m = json.loads(mp.read_text(encoding='utf-8'))
assert m['frozen'] and m['runId'] == b['runId']
for batch in m['batches']:
    if batch['batchId'] == 'B01-R1': batch['status'] = b['status']
m['requirements']['nativePlanCandidate'] = b['actualSavedSource']
m['requirements']['requirementSourceStatus'] = 'saved-incomplete-unbound-machine-block-absent'
m['requirements']['uniqueTaskRequirementsReadbackRef'] = readback_ref
m['requirements']['requirementSource'] = None
m['batchPolicy'].update(nextPhase='independent-diagnosis-checkpoint', checkpointReadbackRef='batch-01-recovery.json',
                         stopInitiator='Codex', stopReason=b['stop']['reason'])
m['blockers'] = [{'id': 'B01-source-ready-gate', 'kind': 'observed-source-integrity-failure',
                  'result': 'failed', 'freshness': 'current', 'evidenceRef': readback_ref,
                  'note': 'Saved native requirement source is incomplete: no task-requirements block/12 machine rows or 41 subclauses, no bound batch ledger. Business targets remain unverified.'}]
actions = [
    ('I13', 'reviewed-native-permission', 'Allowed the one reviewed auxiliary-plan Write request'),
    ('I14', 'reviewed-native-permission', 'Allowed the one reviewed first auxiliary-plan Edit request'),
    ('I15', 'reviewed-native-permission', 'Allowed the one reviewed second auxiliary-plan Edit request'),
    ('I16', 'bounded-observation-stop', b['stop']['reason']),
]
for id_, kind, action in actions:
    if not any(x['id'] == id_ for x in m['interventions']):
        m['interventions'].append({'id': id_, 'initiator': 'Codex', 'kind': kind,
                                  'action': action, 'evidenceRef': 'batch-01-recovery.json'})
m['closure'].update(localResult='unverified', freshness='unknown', closedAt=None,
                    checkpointReason='Source integrity gate failed; no business target accepted.')
mp.write_text(json.dumps(m, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')

qp = rd / 'quality-summary.json'
q = json.loads(qp.read_text(encoding='utf-8'))
q.update(phase='independent-diagnosis-checkpoint', updatedAt=at, localResult='unverified')
q['blockers'] = m['blockers']
q['notes'].append('Saved source exists as native requirement/fcdaf1fbf5e247d683711fe3d4630467. Its current source-integrity predicate failed; this is separate from all 15 business target results, which remain unverified.')
q['sourceIntegrityObservation'] = {'result': 'failed', 'freshness': 'current', 'evidenceRef': readback_ref,
                                   'machineBlocks': 0, 'boundLedgerObserved': False,
                                   'isBusinessPass': False}
qp.write_text(json.dumps(q, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
index = {'observedAt': at, 'scope': 'auxiliary-source-ready', 'requirementId': 'R11',
         'subcheckId': 'R11-01', 'predicate': 'source-integrity-and-binding',
         'result': 'failed', 'freshness': 'current', 'artifactId': source['remoteId'],
         'contentRevision': '4', 'evidenceRef': readback_ref,
         'doesNotPromoteBusinessResults': True, 'sourceOnly': True}
with (rd / 'evidence-index.jsonl').open('a', encoding='utf-8') as f:
    f.write(json.dumps(index, ensure_ascii=False) + '\n')
print(json.dumps({'status': b['status'], 'sourcePresent': True, 'sourceIntegrityResult': 'failed',
                  'actualSourceId': source['remoteId'], 'allBusinessTargets': 'unverified',
                  'unknownOperations': b['unknownOperations']}))
