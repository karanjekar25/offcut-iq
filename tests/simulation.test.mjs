import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPlacementSequence, getSimulationState } from '../src/simulation.js';

const samplePlan = {
  ok: false,
  utilization: 62.5,
  totalPieces: 4,
  placedPieces: 3,
  bins: [
    {
      name: 'Offcut A',
      type: 'offcut',
      width: 600,
      height: 400,
      shape: 'polygon',
      polygonPoints: [
        { x: 0, y: 0 },
        { x: 600, y: 0 },
        { x: 600, y: 200 },
        { x: 300, y: 200 },
        { x: 300, y: 400 },
        { x: 0, y: 400 }
      ],
      placements: [
        { partId: 'p1', name: 'Shelf', quantityIndex: 1, x: 0, y: 0, w: 200, h: 100, rotated: false },
        { partId: 'p2', name: 'Side', quantityIndex: 1, x: 205, y: 0, w: 100, h: 150, rotated: true }
      ],
      remnants: []
    },
    {
      name: 'New Sheet 1',
      type: 'new-sheet',
      width: 1200,
      height: 800,
      shape: 'rect',
      placements: [
        { partId: 'p3', name: 'Door', quantityIndex: 1, x: 0, y: 0, w: 400, h: 500, rotated: false }
      ],
      remnants: []
    }
  ]
};

test('buildPlacementSequence flattens multi-bin placements in order', () => {
  const seq = buildPlacementSequence(samplePlan);
  assert.equal(seq.length, 3);
  assert.equal(seq[0].binIndex, 0);
  assert.equal(seq[0].binShape, 'polygon');
  assert.equal(seq[0].part.name, 'Shelf');
  assert.equal(seq[1].part.rotated, true);
  assert.equal(seq[2].binIndex, 1);
  assert.equal(seq[2].binShape, 'rect');
  assert.equal(seq[2].totalSteps, 3);
});

test('getSimulationState handles start, intermediate, and complete states', () => {
  const start = getSimulationState(samplePlan, 0);
  assert.equal(start.isAtStart, true);
  assert.equal(start.isComplete, false);
  assert.equal(start.placedByBin.get(0).length, 0);
  assert.equal(start.activeStep, null);

  const mid = getSimulationState(samplePlan, 2);
  assert.equal(mid.currentStep, 2);
  assert.equal(mid.isComplete, false);
  assert.equal(mid.activeStep.part.name, 'Side');
  assert.equal(mid.placedByBin.get(0).length, 2);
  assert.equal(mid.placedByBin.get(0)[1].isLatest, true);
  assert.equal(mid.placedByBin.get(1).length, 0);

  const end = getSimulationState(samplePlan, 99);
  assert.equal(end.currentStep, 3);
  assert.equal(end.isComplete, true);
  assert.equal(end.utilization, 62.5);
  assert.equal(end.totalPlacedInPlan, 3);
  assert.equal(end.unplacedCount, 1);
});

test('getSimulationState handles plans with zero successful placements', () => {
  const emptyPlan = {
    ok: false,
    utilization: 0,
    totalPieces: 2,
    placedPieces: 0,
    bins: []
  };
  const state = getSimulationState(emptyPlan, 0);
  assert.equal(state.totalSteps, 0);
  assert.equal(state.isAtStart, true);
  assert.equal(state.isComplete, true);
  assert.equal(state.unplacedCount, 2);
});
