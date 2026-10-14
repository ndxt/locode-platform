import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

// This checks test data and its oracle, not the platform's implementation.
export function validateFixture(fixture) {
  assert.equal(fixture.formatVersion, 1);
  assert.equal(fixture.synthetic, true);
  assert.equal(fixture.currency, 'CNY');
  assert.equal(fixture.timezone, 'Asia/Shanghai');
  assert.deepEqual(fixture.roles, ['D', 'A', 'B', 'U']);
  const money = (value) => {
    assert.match(value, /^(0|[1-9]\d*)\.\d{2}$/, 'Money must be a non-negative decimal string');
    return BigInt(value.replace('.', ''));
  };
  const unique = (rows) => {
    const ids = rows.map((row) => row.id);
    assert.ok(ids.every((id) => typeof id === 'string' && id.length > 0));
    assert.equal(new Set(ids).size, ids.length, 'Duplicate fixture ID');
  };
  const states = new Set(['draft', 'pending', 'approved', 'rejected']);
  for (const data of [fixture.business, fixture.analytics]) {
    unique(data.requests);
    unique(data.lines);
    const sums = new Map(data.requests.map((request) => [request.id, 0n]));
    for (const line of data.lines) {
      assert.ok(sums.has(line.requestId), 'Orphan line');
      assert.ok(Number.isSafeInteger(line.quantity) && line.quantity > 0, 'Invalid quantity');
      const subtotal = BigInt(line.quantity) * money(line.unitPrice);
      assert.equal(subtotal, money(line.subtotal), `Subtotal: ${line.id}`);
      sums.set(line.requestId, sums.get(line.requestId) + subtotal);
    }
    for (const request of data.requests) {
      assert.ok(states.has(request.state), 'Unknown state');
      assert.equal(request.applicant, 'A');
      assert.equal(sums.get(request.id), money(request.amount), `Amount: ${request.id}`);
      assert.ok(data.lines.some((line) => line.requestId === request.id));
    }
  }
  assert.deepEqual(fixture.stateMachine, {
    initial: 'draft', terminal: ['approved', 'rejected'], transitions: [
      { action: 'submit', from: 'draft', to: 'pending', role: 'A' },
      { action: 'approve', from: 'pending', to: 'approved', role: 'B' },
      { action: 'reject', from: 'pending', to: 'rejected', role: 'B' },
    ],
  });
  unique(fixture.business.journeys);
  for (const journey of fixture.business.journeys) {
    const request = fixture.business.requests.find((item) => item.id === journey.requestId);
    assert.ok(request, 'Unknown journey request');
    let state = request.state;
    const actualStates = journey.actions.map((action) => {
      const transition = fixture.stateMachine.transitions.find((item) => item.from === state && item.action === action);
      assert.ok(transition, 'Illegal journey transition');
      state = transition.to;
      return state;
    });
    assert.deepEqual(actualStates, journey.expectedStates);
    assert.equal(money(request.amount), money(journey.expectedAmount));
    assert.equal(journey.expectedFlowCount, 1);
  }
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: fixture.timezone, year: 'numeric', month: '2-digit', day: '2-digit',
  });
  const included = [], anomalies = [], daily = new Map();
  let total = 0n;
  for (const request of fixture.analytics.requests) {
    if (request.state !== 'approved') continue;
    if (request.submittedAt === null) { anomalies.push(request.id); continue; }
    assert.match(request.submittedAt, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/);
    const date = new Date(request.submittedAt);
    assert.ok(Number.isFinite(date.getTime()), 'Invalid submission date');
    assert.ok(date <= new Date(fixture.analytics.snapshotAt), 'Submission after snapshot');
    const parts = Object.fromEntries(formatter.formatToParts(date).map((part) => [part.type, part.value]));
    const day = `${parts.year}-${parts.month}-${parts.day}`;
    const amount = money(request.amount);
    daily.set(day, (daily.get(day) ?? 0n) + amount);
    included.push(request.id);
    total += amount;
  }
  const expected = fixture.analytics.expected;
  assert.deepEqual(included.sort(), [...expected.includedIds].sort());
  assert.deepEqual(anomalies.sort(), [...expected.anomalyIds].sort());
  assert.equal(total, money(expected.total));
  assert.deepEqual([...daily.keys()].sort(), Object.keys(expected.dailyTotals).sort());
  for (const [day, amount] of daily) assert.equal(amount, money(expected.dailyTotals[day]));
  unique(fixture.negativeInputs);
  return { fixtureId: fixture.fixtureId, validation: 'passed',
    requestCount: fixture.business.requests.length + fixture.analytics.requests.length,
    journeyCount: fixture.business.journeys.length,
    analyticsTotal: expected.total, anomalyIds: anomalies,
    boundary: 'Fixture consistency only; no platform calls or business acceptance performed.' };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const path = process.argv[2] ?? new URL('../../resources/ontology/acceptance/scenario.fixture.json', import.meta.url);
    const bytes = await readFile(path);
    const report = validateFixture(JSON.parse(bytes.toString('utf8')));
    console.log(JSON.stringify({ ...report, fixtureSha256: createHash('sha256').update(bytes).digest('hex') }, null, 2));
  } catch (error) {
    console.error(`Fixture validation failed: ${error.message}`);
    process.exitCode = 1;
  }
}
