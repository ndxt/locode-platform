import assert from 'node:assert/strict';
import test from 'node:test';
import {
  armLocodeAgentExecutionPolicy,
  clearLocodeAgentExecutionPolicy,
  consumeLocodeAgentExecutionPolicy,
  getLocodeAgentExecutionPolicyState,
  isLocodeAgentDebugCommand,
  type ArmLocodeExecutionPolicyCommand,
} from '../src/agentDebugCommands.js';

const command = {
  type: 'arm-execution-policy' as const,
  sessionId: 'original-session',
  maxCompletedModelRequests: 15,
  maxRunMs: 600_000,
  stopOnOutputTokenLimit: true as const,
};

test('one-shot policy is bound to the active session and exposes armed/consumed evidence', () => {
  assert.equal(isLocodeAgentDebugCommand(command), true);
  assert.equal(armLocodeAgentExecutionPolicy(command, 'original-session', false, 'claude'), true);
  assert.equal(getLocodeAgentExecutionPolicyState().status, 'armed');
  assert.equal(consumeLocodeAgentExecutionPolicy('other-session'), undefined);
  assert.deepEqual(consumeLocodeAgentExecutionPolicy('original-session'), {
    maxCompletedModelRequests: 15,
    maxRunMs: 600_000,
    stopOnOutputTokenLimit: true,
  });
  assert.equal(getLocodeAgentExecutionPolicyState().status, 'consumed');
  assert.equal(typeof getLocodeAgentExecutionPolicyState().consumedAt, 'number');
  assert.equal(consumeLocodeAgentExecutionPolicy('original-session'), undefined);
});

test('wrong session, active run, unsupported engine and invalid limits reject without arming', () => {
  for (const [sessionId, running, engineId, cap, reason] of [
    ['other-session', false, 'claude', 15, 'session_mismatch'],
    ['original-session', true, 'claude', 15, 'session_running'],
    ['original-session', false, 'pi', 15, 'unsupported_execution_policy'],
    ['original-session', false, 'claude', 0, 'invalid_execution_policy'],
  ] as const) {
    assert.equal(
      armLocodeAgentExecutionPolicy(
        { ...command, maxCompletedModelRequests: cap },
        sessionId,
        running,
        engineId,
      ),
      false,
    );
    assert.equal(getLocodeAgentExecutionPolicyState().reason, reason);
    assert.equal(consumeLocodeAgentExecutionPolicy('original-session'), undefined);
  }
});

test('safe evidence projection cannot mutate the armed policy', () => {
  armLocodeAgentExecutionPolicy(command, 'original-session', false, 'claude');
  const view = getLocodeAgentExecutionPolicyState();
  view.policy!.maxCompletedModelRequests = 999;
  assert.equal(
    consumeLocodeAgentExecutionPolicy('original-session')?.maxCompletedModelRequests,
    15,
  );
});

test('host replacement clears an unconsumed budget instead of carrying it into a later host', () => {
  armLocodeAgentExecutionPolicy(
    { ...command, maxConsecutiveUnchangedToolResults: 3 },
    'original-session',
    false,
    'claude',
  );
  clearLocodeAgentExecutionPolicy('other-session');
  assert.equal(getLocodeAgentExecutionPolicyState().status, 'armed');
  clearLocodeAgentExecutionPolicy('original-session');
  assert.equal(getLocodeAgentExecutionPolicyState().status, 'cleared');
  assert.equal(consumeLocodeAgentExecutionPolicy('original-session'), undefined);
});

test('optional unchanged-result limit is copied, session-bound and consumed exactly once', () => {
  const bounded = { ...command, maxConsecutiveUnchangedToolResults: 3 };
  assert.equal(isLocodeAgentDebugCommand(bounded), true);
  assert.equal(armLocodeAgentExecutionPolicy(bounded, 'original-session', false, 'claude'), true);
  const view = getLocodeAgentExecutionPolicyState();
  assert.equal(view.policy?.maxConsecutiveUnchangedToolResults, 3);
  view.policy!.maxConsecutiveUnchangedToolResults = 99;
  assert.equal(consumeLocodeAgentExecutionPolicy('other-session'), undefined);
  assert.deepEqual(consumeLocodeAgentExecutionPolicy('original-session'), {
    maxCompletedModelRequests: 15,
    maxRunMs: 600_000,
    stopOnOutputTokenLimit: true,
    maxConsecutiveUnchangedToolResults: 3,
  });
  assert.equal(consumeLocodeAgentExecutionPolicy('original-session'), undefined);
});

test('invalid unchanged-result limits reject and undefined preserves the ordinary arm contract', () => {
  for (const value of [0, -1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1, null, '3']) {
    assert.equal(
      armLocodeAgentExecutionPolicy(
        {
          ...command,
          maxConsecutiveUnchangedToolResults: value,
        } as unknown as ArmLocodeExecutionPolicyCommand,
        'original-session',
        false,
        'claude',
      ),
      false,
    );
    assert.equal(getLocodeAgentExecutionPolicyState().reason, 'invalid_execution_policy');
    assert.equal(consumeLocodeAgentExecutionPolicy('original-session'), undefined);
  }
  assert.equal(
    isLocodeAgentDebugCommand({ ...command, maxConsecutiveUnchangedToolResults: '3' }),
    false,
  );
  assert.equal(
    armLocodeAgentExecutionPolicy(
      { ...command, maxConsecutiveUnchangedToolResults: undefined },
      'original-session',
      false,
      'claude',
    ),
    true,
  );
  assert.deepEqual(consumeLocodeAgentExecutionPolicy('original-session'), {
    maxCompletedModelRequests: 15,
    maxRunMs: 600_000,
    stopOnOutputTokenLimit: true,
  });
});
