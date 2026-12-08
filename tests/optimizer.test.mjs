import test from 'node:test';
import assert from 'node:assert/strict';
import { optimizeCuttingPlan, getReusableRemnants } from '../src/optimizer.js';

const base = {
  jobName: 'Test cabinet', material: 'Plywood', thickness: 18, kerf: 3,
  newSheetWidth: 2440, newSheetHeight: 1220, newSheetPrice: 1500,
  minOffcutSide: 100,
  inventory: [],
  parts: [{ id: 'p1', name: 'Side panel', width: 500, height: 300, quantity: 2, rotate: false }]
};

test('rejects missing or invalid dimensions', () => {
  const result = optimizeCuttingPlan({ ...base, parts: [{ width: 0, height: 20, quantity: 1 }] });
  assert.equal(result.ok, false);
  assert.ok(result.errors.length > 0);
});

test('uses a matching offcut before buying a new sheet', () => {
  const result = optimizeCuttingPlan({
    ...base,
    inventory: [{ id: 'o1', material: 'Plywood', thickness: 18, type: 'offcut', width: 1100, height: 700, label: 'Offcut A' }]
  });
  assert.equal(result.ok, true);
  assert.equal(result.offcutsUsed, 1);
  assert.equal(result.newSheetsRequired, 0);
  assert.ok(result.estimatedSavings > 0);
});

test('does not mix different materials or thicknesses', () => {
  const result = optimizeCuttingPlan({
    ...base,
    inventory: [{ id: 'o1', material: 'Acrylic', thickness: 18, type: 'offcut', width: 1100, height: 700 }]
  });
  assert.equal(result.ok, true);
  assert.equal(result.offcutsUsed, 0);
  assert.equal(result.newSheetsRequired, 1);
});

test('respects rotation setting', () => {
  const rotated = optimizeCuttingPlan({
    ...base,
    newSheetWidth: 300, newSheetHeight: 600,
    parts: [{ id: 'p1', width: 500, height: 250, quantity: 1, rotate: true }]
  });
  assert.equal(rotated.ok, true);
  assert.equal(rotated.bins[0].placements[0].rotated, true);
});

test('does not claim a piece fits if it exceeds all available sheets', () => {
  const result = optimizeCuttingPlan({
    ...base,
    newSheetWidth: 300, newSheetHeight: 300,
    parts: [{ id: 'p1', width: 500, height: 400, quantity: 1, rotate: false }]
  });
  assert.equal(result.ok, false);
});

test('generated remnants are converted to reusable inventory records', () => {
  const result = optimizeCuttingPlan(base);
  assert.equal(result.ok, true);
  const remnants = getReusableRemnants(result);
  assert.ok(Array.isArray(remnants));
  assert.ok(remnants.every(item => item.type === 'offcut' && item.material === 'Plywood'));
});

test('kerf allowance is respected at the sheet boundary', () => {
  const fitsExactly = optimizeCuttingPlan({
    ...base,
    newSheetWidth: 103, newSheetHeight: 103, kerf: 3,
    parts: [{ id: 'p1', width: 100, height: 100, quantity: 1, rotate: false }]
  });
  const doesNotFit = optimizeCuttingPlan({
    ...base,
    newSheetWidth: 102.9, newSheetHeight: 103, kerf: 3,
    parts: [{ id: 'p1', width: 100, height: 100, quantity: 1, rotate: false }]
  });
  assert.equal(fitsExactly.ok, true);
  assert.equal(doesNotFit.ok, false);
});

test('placements stay inside stock and do not overlap', () => {
  const result = optimizeCuttingPlan({
    ...base,
    newSheetWidth: 1000, newSheetHeight: 700, kerf: 4,
    parts: [
      { id: 'a', name: 'A', width: 410, height: 310, quantity: 2, rotate: true },
      { id: 'b', name: 'B', width: 270, height: 190, quantity: 3, rotate: false },
      { id: 'c', name: 'C', width: 150, height: 120, quantity: 2, rotate: true }
    ]
  });
  assert.equal(result.ok, true);
  for (const bin of result.bins) {
    for (const p of bin.placements) {
      assert.ok(p.x >= 0 && p.y >= 0);
      assert.ok(p.x + p.w + result.kerf <= bin.width + 1e-7);
      assert.ok(p.y + p.h + result.kerf <= bin.height + 1e-7);
    }
    for (let i = 0; i < bin.placements.length; i++) {
      for (let j = i + 1; j < bin.placements.length; j++) {
        const a = bin.placements[i], b = bin.placements[j];
        const separated = a.x + a.w + result.kerf <= b.x + 1e-7 ||
          b.x + b.w + result.kerf <= a.x + 1e-7 ||
          a.y + a.h + result.kerf <= b.y + 1e-7 ||
          b.y + b.h + result.kerf <= a.y + 1e-7;
        assert.ok(separated, `overlap in ${bin.name}`);
      }
    }
  }
});

test('matches material case-insensitively and keeps thickness separate', () => {
  const result = optimizeCuttingPlan({
    ...base,
    inventory: [
      { id: 'o1', material: 'PLYWOOD', thickness: 18, type: 'offcut', width: 1100, height: 700 },
      { id: 'o2', material: 'Plywood', thickness: 12, type: 'offcut', width: 1100, height: 700 }
    ]
  });
  assert.equal(result.offcutsUsed, 1);
  assert.deepEqual(result.usedStockIds, ['o1']);
});

test('validates a simple irregular polygon and calculates its area', async () => {
  const { validatePolygon } = await import('../src/optimizer.js');
  const shape = [{ x: 0, y: 0 }, { x: 600, y: 0 }, { x: 600, y: 250 }, { x: 300, y: 250 }, { x: 300, y: 500 }, { x: 0, y: 500 }];
  const result = validatePolygon(shape, 600, 500);
  assert.equal(result.ok, true);
  assert.equal(result.area, 225000);
});

test('rejects a self-crossing irregular outline', async () => {
  const { validatePolygon } = await import('../src/optimizer.js');
  const bowTie = [{ x: 0, y: 0 }, { x: 500, y: 300 }, { x: 0, y: 300 }, { x: 500, y: 0 }];
  assert.equal(validatePolygon(bowTie, 500, 300).ok, false);
});

test('places rectangular parts inside an L-shaped offcut and displays its outline', () => {
  const shapePoints = [
    { x: 0, y: 0 }, { x: 600, y: 0 }, { x: 600, y: 250 },
    { x: 300, y: 250 }, { x: 300, y: 500 }, { x: 0, y: 500 }
  ];
  const result = optimizeCuttingPlan({
    ...base,
    kerf: 0,
    newSheetWidth: 600,
    newSheetHeight: 500,
    parts: [{ id: 'p1', name: 'Panel', width: 250, height: 200, quantity: 1, rotate: false }],
    inventory: [{ id: 'odd1', material: 'Plywood', thickness: 18, type: 'offcut', width: 600, height: 500, shapePoints }]
  });
  assert.equal(result.ok, true);
  assert.equal(result.offcutsUsed, 1);
  assert.equal(result.newSheetsRequired, 0);
  assert.equal(result.bins[0].shape, 'polygon');
  assert.deepEqual(result.bins[0].polygonPoints, shapePoints);
});

test('does not place a part in the empty notch of an L-shaped offcut', async () => {
  const { canPlaceRectangleInPolygon } = await import('../src/optimizer.js');
  const shape = [
    { x: 0, y: 0 }, { x: 600, y: 0 }, { x: 600, y: 250 },
    { x: 300, y: 250 }, { x: 300, y: 500 }, { x: 0, y: 500 }
  ];
  assert.equal(canPlaceRectangleInPolygon({ x: 350, y: 300, w: 200, h: 150 }, shape, 0), false);
  assert.equal(canPlaceRectangleInPolygon({ x: 200, y: 200, w: 150, h: 150 }, shape, 3), false);
});

test('allows polygon placements touching outer stock boundaries when kerf > 0', async () => {
  const { canPlaceRectangleInPolygon } = await import('../src/optimizer.js');
  const shape = [
    { x: 0, y: 0 }, { x: 600, y: 0 }, { x: 600, y: 250 },
    { x: 300, y: 250 }, { x: 300, y: 500 }, { x: 0, y: 500 }
  ];
  // Flush against left, top, bottom, and reflex notch boundaries with kerf > 0
  assert.equal(canPlaceRectangleInPolygon({ x: 0, y: 0, w: 300, h: 500 }, shape, 3), true);
  assert.equal(canPlaceRectangleInPolygon({ x: 300, y: 0, w: 300, h: 250 }, shape, 3), true);
  // Crossing into the empty notch is still rejected
  assert.equal(canPlaceRectangleInPolygon({ x: 0, y: 0, w: 301, h: 500 }, shape, 3), false);
});

test('polygon placement with kerf > 0 places flush at outer boundary and preserves internal kerf separation', () => {
  const shapePoints = [
    { x: 0, y: 0 }, { x: 600, y: 0 }, { x: 600, y: 250 },
    { x: 300, y: 250 }, { x: 300, y: 500 }, { x: 0, y: 500 }
  ];
  const result = optimizeCuttingPlan({
    ...base,
    kerf: 3,
    newSheetWidth: 600,
    newSheetHeight: 500,
    parts: [
      { id: 'p1', name: 'A', width: 250, height: 250, quantity: 1, rotate: false },
      { id: 'p2', name: 'B', width: 347, height: 250, quantity: 1, rotate: false },
      { id: 'p3', name: 'C', width: 300, height: 247, quantity: 1, rotate: false }
    ],
    inventory: [{ id: 'odd1', material: 'Plywood', thickness: 18, type: 'offcut', width: 600, height: 500, shapePoints }]
  });
  assert.equal(result.ok, true);
  assert.equal(result.offcutsUsed, 1);
  assert.equal(result.newSheetsRequired, 0);
  const placements = result.bins[0].placements;
  assert.equal(placements.length, 3);
  // First part starts flush at (0, 0)
  assert.equal(placements[0].x, 0);
  assert.equal(placements[0].y, 0);
  // All pairs of placements are separated by at least kerf (3mm)
  for (let i = 0; i < placements.length; i++) {
    for (let j = i + 1; j < placements.length; j++) {
      const a = placements[i], b = placements[j];
      const separated = a.x + a.w + 3 <= b.x + 1e-7 ||
        b.x + b.w + 3 <= a.x + 1e-7 ||
        a.y + a.h + 3 <= b.y + 1e-7 ||
        b.y + b.h + 3 <= a.y + 1e-7;
      assert.ok(separated, `expected kerf separation between ${a.name} and ${b.name}`);
    }
  }
});

test('polygon candidate generation finds exact non-grid-aligned kerf placements', () => {
  // 203x100 polygon with kerf=3 fits two 100x100 parts at x=0 and x=103 (off a 20mm grid)
  const shapePoints = [
    { x: 0, y: 0 }, { x: 203, y: 0 }, { x: 203, y: 100 }, { x: 0, y: 100 }
  ];
  const result = optimizeCuttingPlan({
    ...base,
    kerf: 3,
    newSheetWidth: 203,
    newSheetHeight: 100,
    parts: [{ id: 'p1', name: 'Square', width: 100, height: 100, quantity: 2, rotate: false }],
    inventory: [{ id: 'poly-exact', material: 'Plywood', thickness: 18, type: 'offcut', width: 203, height: 100, shapePoints }]
  });
  assert.equal(result.ok, true);
  assert.equal(result.offcutsUsed, 1);
  assert.equal(result.newSheetsRequired, 0);
  assert.deepEqual(
    result.bins[0].placements.map(p => ({ x: p.x, y: p.y })),
    [{ x: 0, y: 0 }, { x: 103, y: 0 }]
  );
});

test('rejects rectangle spanning across a U-shaped polygon gap even if corners touch boundary', async () => {
  const { canPlaceRectangleInPolygon } = await import('../src/optimizer.js');
  const uShape = [
    { x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 200 }, { x: 300, y: 200 },
    { x: 300, y: 0 }, { x: 400, y: 0 }, { x: 400, y: 300 }, { x: 0, y: 300 }
  ];
  // Corners (100,0), (300,0), (300,200), (100,200) all lie on the polygon boundary,
  // but the rectangle spans the empty U-gap.
  assert.equal(canPlaceRectangleInPolygon({ x: 100, y: 0, w: 200, h: 200 }, uShape, 3), false);
});

test('incomplete plan calculates placed-only part area and keeps utilization <= 100%', () => {
  const result = optimizeCuttingPlan({
    ...base,
    kerf: 0,
    newSheetWidth: 500,
    newSheetHeight: 500,
    inventory: [
      { id: 'o1', material: 'Plywood', thickness: 18, type: 'offcut', width: 500, height: 250, label: 'Small offcut' }
    ],
    parts: [
      { id: 'p1', name: 'Fits', width: 200, height: 200, quantity: 1, rotate: false },
      { id: 'p2', name: 'Too big', width: 600, height: 600, quantity: 1, rotate: false }
    ]
  });
  assert.equal(result.ok, false);
  assert.equal(result.totalPieces, 2);
  assert.equal(result.placedPieces, 1);
  assert.equal(result.unplacedPieces, 1);
  assert.equal(result.unplacedParts.length, 1);
  assert.equal(result.placedPartArea, 40000);
  assert.equal(result.requestedPartArea, 400000);
  assert.equal(result.unplacedPartArea, 360000);
  assert.equal(result.usedStockArea, 125000);
  assert.equal(result.utilization, 32);
  assert.ok(result.utilization <= 100);
});

test('all-unplaced plan reports 0 utilization, 0 stock consumed, and 0 savings', () => {
  const result = optimizeCuttingPlan({
    ...base,
    newSheetWidth: 300,
    newSheetHeight: 300,
    newSheetPrice: 1500,
    parts: [{ id: 'p1', name: 'Oversize', width: 600, height: 600, quantity: 1, rotate: false }]
  });
  assert.equal(result.ok, false);
  assert.equal(result.placedPieces, 0);
  assert.equal(result.unplacedPieces, 1);
  assert.equal(result.placedPartArea, 0);
  assert.equal(result.usedStockArea, 0);
  assert.equal(result.utilization, 0);
  assert.equal(result.estimatedSavings, 0);
});

test('utilization reaches 100% on exact fit without exceeding 100%', () => {
  const result = optimizeCuttingPlan({
    ...base,
    kerf: 0,
    inventory: [
      { id: 'o1', material: 'Plywood', thickness: 18, type: 'offcut', width: 500, height: 300 }
    ],
    parts: [{ id: 'p1', name: 'Exact', width: 500, height: 300, quantity: 1, rotate: false }]
  });
  assert.equal(result.ok, true);
  assert.equal(result.utilization, 100);
  assert.equal(result.wasteArea, 0);
  assert.equal(result.reusableArea, 0);
  assert.equal(result.bins[0].utilization, 100);
});

test('rectangular plan conserves stock area across placed parts, kerf, remnants, and waste', () => {
  const result = optimizeCuttingPlan({
    ...base,
    kerf: 3,
    newSheetWidth: 1000,
    newSheetHeight: 700,
    minOffcutSide: 100,
    parts: [
      { id: 'a', name: 'A', width: 410, height: 310, quantity: 2, rotate: true },
      { id: 'b', name: 'B', width: 270, height: 190, quantity: 2, rotate: false }
    ]
  });
  assert.equal(result.ok, true);
  assert.equal(result.hasPolygonBins, false);
  assert.ok(result.wasteArea !== null);
  const accounted = result.placedPartArea + result.totalKerfAllowance + result.reusableArea + result.wasteArea;
  assert.ok(Math.abs(accounted - result.usedStockArea) <= 0.05, `expected ${accounted} ≈ ${result.usedStockArea}`);
});

test('polygon plan does not fabricate wasteArea and reports accurate placed utilization', () => {
  const shapePoints = [
    { x: 0, y: 0 }, { x: 600, y: 0 }, { x: 600, y: 250 },
    { x: 300, y: 250 }, { x: 300, y: 500 }, { x: 0, y: 500 }
  ];
  const result = optimizeCuttingPlan({
    ...base,
    kerf: 3,
    newSheetWidth: 600,
    newSheetHeight: 500,
    parts: [{ id: 'p1', name: 'Panel', width: 250, height: 200, quantity: 1, rotate: false }],
    inventory: [{ id: 'odd1', material: 'Plywood', thickness: 18, type: 'offcut', width: 600, height: 500, shapePoints }]
  });
  assert.equal(result.ok, true);
  assert.equal(result.hasPolygonBins, true);
  assert.equal(result.wasteArea, null);
  assert.equal(result.placedPartArea, 50000);
  assert.equal(result.usedStockArea, 225000);
  assert.ok(result.utilization > 0 && result.utilization <= 100);
});

test('does not fabricate savings when newSheetPrice is 0', () => {
  const result = optimizeCuttingPlan({
    ...base,
    newSheetPrice: 0,
    inventory: [{ id: 'o1', material: 'Plywood', thickness: 18, type: 'offcut', width: 1100, height: 700 }]
  });
  assert.equal(result.ok, true);
  assert.ok(result.avoidedSheets >= 1);
  assert.equal(result.estimatedSavings, 0);
});

test('uses 900x600 offcut for at least one fitting part before remaining sheets', () => {
  const result = optimizeCuttingPlan({
    jobName: 'Reuse-first regression',
    material: 'Plywood',
    thickness: 18,
    kerf: 3,
    newSheetWidth: 2440,
    newSheetHeight: 1220,
    newSheetPrice: 50,
    inventory: [
      { id: 'offcut-900x600', type: 'offcut', material: 'Plywood', thickness: 18, width: 900, height: 600, label: 'Offcut 900x600' },
      { id: 'sheet-2440x1220', type: 'sheet', material: 'Plywood', thickness: 18, width: 2440, height: 1220, label: 'Full sheet 2440x1220' }
    ],
    parts: [
      { partId: 'p1', name: 'Part 1', width: 500, height: 400, quantity: 1, rotate: true },
      { partId: 'p2', name: 'Part 2', width: 500, height: 400, quantity: 1, rotate: true },
      { partId: 'p3', name: 'Part 3', width: 400, height: 300, quantity: 1, rotate: true },
      { partId: 'p4', name: 'Part 4', width: 300, height: 200, quantity: 1, rotate: true }
    ]
  });

  assert.equal(result.ok, true);
  assert.equal(result.placedPieces, 4);
  assert.equal(result.offcutsUsed, 1);
  assert.equal(result.existingSheetsUsed, 1);
  assert.equal(result.newSheetsRequired, 0);
  assert.ok(result.usedStockIds.includes('offcut-900x600'));
  assert.ok(result.usedStockIds.includes('sheet-2440x1220'));
  const offcutBin = result.bins.find(bin => bin.stockId === 'offcut-900x600');
  assert.ok(offcutBin);
  assert.equal(offcutBin.type, 'offcut');
  assert.ok(offcutBin.placements.length >= 1);
});
