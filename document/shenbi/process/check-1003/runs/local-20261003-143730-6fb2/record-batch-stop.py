import json
from pathlib import Path

run_dir = Path(__file__).resolve().parent
manifest_path = run_dir / 'run-manifest.json'
manifest = json.loads(manifest_path.read_text(encoding='utf-8'))
assert manifest['runId'] == 'local-20261003-143730-6fb2' and manifest['frozen']
batch_path = run_dir / 'batch-01.json'
batch = json.loads(batch_path.read_text(encoding='utf-8'))
assert batch['actualAgentSessionId'] == 'session_807780bc-3751-4960-8a42-c8124ebbd9c6'
stop = {
    'initiator': 'Codex',
    'reason': 'Repeated ToolSearch input-schema failures after directed runtime recovery; source-ready gate still unmet, approaching frozen completed-request observation budget.',
    'action': 'normal Agent-panel Stop button; no process restart or request replay',
    'nativeEndedAt': '2026-10-03T07:26:08.042Z',
    'nativeRunStatus': 'aborted',
    'nativeLastCheckpointPersistedAt': '2026-10-03T07:26:08.287Z',
    'startedModelRequests': 31, 'completedModelRequests': 29,
    'failedModelRequests': 2,
    'failedBreakdown': {'malformedToolCall': 1, 'codexStopAbort': 1},
    'completedBudgetExhausted': False,
    'toolsInFlightAfterStop': 0,
    'runtimeCheckpointObserved': True,
    'todoWriteCheckpointObserved': False,
    'nativeBatchLedgerObserved': False,
    'independentReadbackRef': 'batch-01-independent-readback.json',
    'independentReadbackSha256': '1a690f93293460eef259152c86661e759ba30a68d8fc843ee6bbe517353c1b5f',
}
batch.update(status='stopped-for-independent-diagnosis', stop=stop,
             planBindingResult='unverified', businessAcceptance='unverified')
batch['checkpoint'] = {'kind': 'runtime-aborted-session-persisted',
                       'at': stop['nativeLastCheckpointPersistedAt'],
                       'isTodoWriteBatchCheckpoint': False}
batch['notes'].append('Independent GET readback: plan=0, ontology=0, tableDesign=1 preparation baseline; workspace revision1/generation0 unchanged.')
batch_path.write_text(json.dumps(batch, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
manifest['batchPolicy'].update(nextPhase='B01-directed-source-ready-recovery',
                              checkpointReadbackRef='batch-01.json',
                              stopInitiator='Codex', stopReason=stop['reason'])
for item in manifest['batches']:
    if item['batchId'] == 'B01':
        item['status'] = batch['status']
manifest['requirements']['requirementSourceStatus'] = 'unverified-native-plan-absent-after-B01'
manifest['blockers'] = [{'id': 'B01-source-ready-gate', 'kind': 'observed-agent-delivery-gap',
                         'result': 'unverified', 'evidenceRef': 'batch-01-independent-readback.json',
                         'note': 'No saved requirement plan or batch ledger; delivery remains unverified. Tool metadata alone does not prove a generic backend defect.'}]
if not any(item['id'] == 'I11' for item in manifest['interventions']):
    manifest['interventions'].append({'id': 'I11', 'initiator': 'Codex',
                                    'kind': 'bounded-observation-stop-and-independent-readback',
                                    'action': stop['reason'], 'evidenceRef': 'batch-01.json'})
manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
print(json.dumps({'batchStatus': batch['status'], 'unknownOperations': batch['unknownOperations'],
                  'todoWriteCheckpointObserved': False, 'allBusinessResults': 'unverified'}))
