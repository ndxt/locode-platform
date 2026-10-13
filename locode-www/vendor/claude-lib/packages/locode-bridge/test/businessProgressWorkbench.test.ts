import assert from 'node:assert/strict';
import test from 'node:test';
import { parseBusinessPlan } from '../../locode-mcp/src/businessProgressService.js';
import { progressFixture } from './fixtures/progressWorkbenchFixture.js';

async function reviewed(extra = 0, requirements = 0) {
  const f = await progressFixture(extra, requirements);
  await f.controller.initialize();
  assert.equal(
    f.controller.getSnapshot().plan,
    undefined,
    'Never select the first plan implicitly.',
  );
  await f.controller.selectPlan('plan1');
  f.controller.selectTargets([f.paths.output]);
  await f.controller.review();
  return f;
}
const writes = (f: Awaited<ReturnType<typeof progressFixture>>) =>
  f.calls.filter((call) => call.path.endsWith('/commit'));

test('public workflow invokes the real shared native verifier, previews one plan stage, commits once and reconciles only that plan', async () => {
  const f = await reviewed();
  const beforeOther = structuredClone(f.drafts.get('plan2'));
  assert.equal(f.controller.getSnapshot().review!.closurePaths.length, 3);
  assert.equal(writes(f).length, 0);
  await f.controller.verify();
  assert.equal(writes(f).length, 0);
  const staged = f.controller.getSnapshot();
  assert.ok(staged.stage!.beforeSource.includes('Keep the human notes.'));
  const plan = parseBusinessPlan({
    identity: staged.plan!.identity,
    name: staged.plan!.name,
    source: staged.stage!.source,
  })!;
  const selected = plan.targets.find((t) => t.path === f.paths.output)!;
  assert.equal(selected.layers.saved, 'passed');
  assert.notEqual(selected.layers.runtime, 'passed');
  assert.equal(plan.targets.length, 3);
  assert.ok(staged.stage!.diff);
  await f.controller.commit();
  assert.equal(writes(f).length, 1);
  assert.deepEqual(f.reconciled, [['plan1']]);
  assert.deepEqual(f.drafts.get('plan2'), beforeOther);
  assert.equal(f.controller.getSnapshot().committedReadback!.contentRevision, '6');
  await assert.rejects(f.controller.commit(), /already dispatched/);
  assert.equal(writes(f).length, 1);
  await f.controller.finish();
  assert.equal(f.journal.size, 0);
});

test('all registered targets and requirements survive pagination without a shortened denominator', async () => {
  const f = await reviewed(105, 105);
  assert.equal(f.controller.getSnapshot().plan!.targets.length, 108);
  assert.equal(f.controller.getSnapshot().plan!.targetTotal, 108);
  assert.equal(f.controller.getSnapshot().plan!.requirements.length, 106);
  assert.equal(f.controller.getSnapshot().plan!.requirementTotal, 106);
  await f.controller.verify();
  const state = f.controller.getSnapshot();
  const plan = parseBusinessPlan({
    identity: state.plan!.identity,
    name: state.plan!.name,
    source: state.stage!.source,
  })!;
  assert.equal(plan.targets.length, 108);
  assert.equal(plan.requirements!.knownIds.length, 106);
  assert.equal(
    plan.targets.filter((t) => t.path.includes('/extra')).every((t) => t.status === 'pending'),
    true,
  );
});

test('a changed reviewed target rejects verification without creating a plan stage or dispatching', async () => {
  const f = await reviewed();
  f.drafts.get('out1')!.docContent = 'changed';
  await assert.rejects(f.controller.verify(), /changed|review/i);
  assert.equal(f.controller.getSnapshot().stage, undefined);
  assert.equal(writes(f).length, 0);
});

test('inactive dirty plan is rejected before review or commit; unrelated dirty state is not a global blocker', async () => {
  const f = await reviewed();
  f.setDirty(true);
  await assert.rejects(f.controller.verify(), /dirty/);
  assert.equal(writes(f).length, 0);
  f.setDirty(false);
  await f.controller.review();
  await f.controller.verify();
  f.setDirty(true);
  await assert.rejects(f.controller.commit(), /dirty/);
  assert.equal(writes(f).length, 0);
});

test('owner change during preparation aborts before shared verifier or any native write', async () => {
  const f = await reviewed();
  let release!: () => void;
  f.holdPreparation(
    new Promise((resolve) => {
      release = resolve;
    }),
  );
  const pending = f.controller.verify();
  f.setOwner({ ...f.owner, userCode: 'other-user' });
  release();
  await assert.rejects(pending, /changed/);
  assert.equal(f.controller.getSnapshot().stage, undefined);
  assert.equal(writes(f).length, 0);
});

test('unknown acknowledgement is durable: reopen performs original receipt GET, never commit/stage/test replay', async () => {
  const f = await reviewed();
  await f.controller.verify();
  f.setUnknown(true);
  const stageId = f.controller.getSnapshot().stage!.stageId;
  await assert.rejects(f.controller.commit(), /acknowledgement|lost|Workspace/i);
  assert.equal(writes(f).length, 1);
  assert.equal(f.controller.getSnapshot().disposition, 'unknown');
  f.controller.dispose();
  const restored = f.createController();
  await restored.initialize();
  await assert.rejects(restored.commit(), /already dispatched/);
  await restored.readOriginalReceipt();
  assert.equal(restored.getSnapshot().committedReadback!.contentRevision, '6');
  assert.equal(writes(f).length, 1);
  assert.equal(f.calls.filter((call) => call.path.endsWith(`/operations/${stageId}`)).length, 1);
  assert.equal(
    (await f.stages.get(stageId))!.state,
    'failed',
    'Read-only recovery never rewrites the original stage record.',
  );
});

test('a foreign receipt or changed original stage is rejected without replay or reconcile', async () => {
  const f = await reviewed();
  await f.controller.verify();
  f.setUnknown(true);
  await assert.rejects(f.controller.commit());
  f.setReceipt({
    status: 'committed',
    applicationId: 'foreign',
    operationId: f.controller.getSnapshot().stage!.stageId,
    generation: '3',
    currentRevision: '6',
  });
  await assert.rejects(f.controller.readOriginalReceipt(), /identity/);
  assert.equal(f.reconciled.length, 0);
  assert.equal(writes(f).length, 1);
  const stage = (await f.stages.get(f.controller.getSnapshot().stage!.stageId))!;
  (stage.preparedRequest!.operations as Record<string, unknown>[])[0]!.remoteId = 'plan2';
  await f.stages.update(stage);
  await assert.rejects(f.controller.readOriginalReceipt(), /plan update|identity/);
  assert.equal(writes(f).length, 1);
});

test('a committed original receipt cannot hide a later native body change or unlock another dispatch', async () => {
  const f = await reviewed();
  await f.controller.verify();
  f.setUnknown(true);
  await assert.rejects(f.controller.commit());
  f.drafts.get('plan1')!.docContent += '\nLater native edit.\n';
  await assert.rejects(f.controller.readOriginalReceipt(), /current plan differs/);
  assert.equal(f.controller.getSnapshot().disposition, 'committed');
  assert.equal(f.controller.getSnapshot().committedReadback, undefined);
  await assert.rejects(f.controller.finish(), /readback/);
  await assert.rejects(f.controller.commit(), /already dispatched/);
  assert.equal(f.reconciled.length, 0);
  assert.equal(writes(f).length, 1);
});

test('journal failure before dispatch never sends a write; an unsubmitted stage can resume its exact preview or be abandoned', async () => {
  const f = await reviewed();
  await f.controller.verify();
  const stageId = f.controller.getSnapshot().stage!.stageId;
  const restored = f.createController();
  await restored.initialize();
  assert.equal(restored.getSnapshot().stage!.diff, undefined);
  await assert.rejects(restored.commit(), /preview/);
  await restored.previewRetainedStage();
  assert.equal(restored.getSnapshot().stage!.stageId, stageId);
  f.setJournalFailure(true);
  await assert.rejects(restored.commit(), /storage/);
  assert.equal(writes(f).length, 0);
  await assert.rejects(restored.discardUnsubmittedStage(), /dispatched/);
});

test('stale unsubmitted stage can be explicitly abandoned without changing its original record or saving the plan', async () => {
  const f = await reviewed();
  await f.controller.verify();
  const stageId = f.controller.getSnapshot().stage!.stageId;
  const original = await f.stages.get(stageId);
  f.drafts.get('plan1')!.docContent += '\nNew human notes.\n';
  await assert.rejects(f.controller.commit(), /baseline/);
  await f.controller.discardUnsubmittedStage();
  assert.deepEqual(await f.stages.get(stageId), original);
  assert.equal(f.journal.size, 0);
  assert.equal(writes(f).length, 0);
});

test('an expired but retained undispatched stage remains abandonable without treating expiry as a write receipt', async () => {
  const f = await reviewed();
  await f.controller.verify();
  const stageId = f.controller.getSnapshot().stage!.stageId;
  const stage = (await f.stages.get(stageId))!;
  stage.expiresAt = new Date(0).toISOString();
  await f.stages.update(stage);
  await assert.rejects(f.controller.commit(), /expired/);
  await f.controller.discardUnsubmittedStage();
  assert.deepEqual(await f.stages.get(stageId), stage);
  assert.equal(f.journal.size, 0);
  assert.equal(writes(f).length, 0);
});

test('a stage used by another authorized public caller switches this UI to original receipt-only without a second dispatch', async () => {
  const f = await reviewed();
  await f.controller.verify();
  const id = f.controller.getSnapshot().stage!.stageId;
  await f.service.commitStage(id);
  await assert.rejects(f.controller.commit(), /already dispatched/);
  assert.equal(f.controller.getSnapshot().disposition, 'unknown');
  assert.equal(writes(f).length, 1);
  await f.controller.readOriginalReceipt();
  assert.equal(f.controller.getSnapshot().committedReadback!.contentRevision, '6');
  assert.equal(writes(f).length, 1);
});
