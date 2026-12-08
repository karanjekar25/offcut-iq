import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PLANNER_SESSION_KEY,
  PLANNER_SESSION_VERSION,
  loadPlannerSession,
  savePlannerSession,
  clearPlannerSession
} from '../src/sessionStorage.js';
import { optimizeCuttingPlan } from '../src/optimizer.js';

function createMemoryStorage() {
  const store = new Map();
  return {
    getItem: key => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: key => store.delete(key)
  };
}

test('savePlannerSession and loadPlannerSession round-trip draft, plan, and simulation state', () => {
  const storage = createMemoryStorage();
  const inventory = [
    { id: 'inv-1', material: 'Plywood', type: 'offcut', width: 800, height: 600, thickness: 18 }
  ];
  const input = {
    jobName: 'Cabinet',
    material: 'Plywood',
    thickness: 18,
    kerf: 3,
    newSheetWidth: 2440,
    newSheetHeight: 1220,
    newSheetPrice: 1800,
    minOffcutSide: 100,
    parts: [{ name: 'Door', width: 400, height: 500, qty: 1, allowRotate: true }],
    inventory
  };
  const plan = {
    ok: true,
    errors: [],
    bins: [{ id: 'inv-1', name: 'Plywood offcut', width: 800, height: 600, placements: [{ id: 'p1', name: 'Door', x: 0, y: 0, w: 400, h: 500 }] }],
    analytics: { utilization: 41.7, placedCount: 1, unplacedCount: 0 }
  };

  const saved = savePlannerSession(storage, {
    draft: {
      jobName: 'Cabinet',
      material: 'Plywood',
      thickness: '18',
      kerf: '3',
      newSheetWidth: '2440',
      newSheetHeight: '1220',
      newSheetPrice: '1800',
      minOffcutSide: '100',
      parts: [{ id: 'part-1', name: 'Door', width: '400', height: '500', qty: '1', allowRotate: true }]
    },
    plan,
    planInput: input,
    sim: { mode: 'static', step: 1, speed: 2 }
  });
  assert.equal(saved, true);

  const restored = loadPlannerSession(storage);
  assert.ok(restored);
  assert.equal(restored.version, PLANNER_SESSION_VERSION);
  assert.equal(restored.draft.jobName, 'Cabinet');
  assert.equal(restored.draft.parts.length, 1);
  assert.equal(restored.plan.bins.length, plan.bins.length);
  assert.equal(restored.sim.mode, 'static');
  assert.equal(restored.sim.step, 1);
  assert.equal(restored.sim.speed, 2);
  // Restoring does not mutate inventory
  assert.equal(inventory.length, 1);
});

test('loadPlannerSession handles invalid JSON, wrong version, and invalid sim values gracefully', () => {
  const storage = createMemoryStorage();
  storage.setItem(PLANNER_SESSION_KEY, '{bad json');
  assert.equal(loadPlannerSession(storage), null);

  storage.setItem(PLANNER_SESSION_KEY, JSON.stringify({ version: 999, draft: {} }));
  assert.equal(loadPlannerSession(storage), null);

  storage.setItem(PLANNER_SESSION_KEY, JSON.stringify({
    version: PLANNER_SESSION_VERSION,
    draft: { jobName: 'Test', parts: [] },
    sim: { mode: 'unknown', step: -5, speed: 99 }
  }));
  const sanitized = loadPlannerSession(storage);
  assert.ok(sanitized);
  assert.deepEqual(sanitized.sim, { mode: 'simulation', step: 0, speed: 1 });
});

test('clearPlannerSession removes stored session', () => {
  const storage = createMemoryStorage();
  savePlannerSession(storage, {
    draft: { jobName: 'Temp', parts: [] },
    plan: null,
    sim: { mode: 'simulation', step: 0, speed: 1 }
  });
  assert.ok(loadPlannerSession(storage));
  clearPlannerSession(storage);
  assert.equal(loadPlannerSession(storage), null);
});
