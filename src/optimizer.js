/**
 * OffcutIQ's deterministic guillotine packing engine.
 * All dimensions must use the same unit (the UI uses millimetres).
 * This is a practical heuristic, not a mathematical proof of a global optimum.
 */

const EPSILON = 1e-7;


/** Polygon helpers for simple, non-self-intersecting sheet outlines. */
export function polygonArea(points = []) {
  if (!Array.isArray(points) || points.length < 3) return 0;
  let sum = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i], b = points[(i + 1) % points.length];
    sum += Number(a.x) * Number(b.y) - Number(b.x) * Number(a.y);
  }
  return Math.abs(sum) / 2;
}

function cross(a, b, c) {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}

function onSegment(a, b, p) {
  return Math.abs(cross(a, b, p)) < 1e-7 &&
    p.x >= Math.min(a.x, b.x) - 1e-7 && p.x <= Math.max(a.x, b.x) + 1e-7 &&
    p.y >= Math.min(a.y, b.y) - 1e-7 && p.y <= Math.max(a.y, b.y) + 1e-7;
}

function segmentsIntersect(a, b, c, d) {
  const abC = cross(a, b, c), abD = cross(a, b, d);
  const cdA = cross(c, d, a), cdB = cross(c, d, b);
  if (((abC > 0 && abD < 0) || (abC < 0 && abD > 0)) &&
      ((cdA > 0 && cdB < 0) || (cdA < 0 && cdB > 0))) return true;
  return onSegment(a, b, c) || onSegment(a, b, d) || onSegment(c, d, a) || onSegment(c, d, b);
}

export function validatePolygon(points, width, height) {
  const errors = [];
  if (!Array.isArray(points) || points.length < 3) return { ok: false, errors: ['Draw at least three corners.'], area: 0 };
  if (points.length > 60) errors.push('Use 60 corners or fewer for this version.');
  const clean = points.map(p => ({ x: Number(p.x), y: Number(p.y) }));
  if (clean.some(p => !Number.isFinite(p.x) || !Number.isFinite(p.y) || p.x < 0 || p.y < 0 || p.x > Number(width) || p.y > Number(height))) {
    errors.push('Every corner must be inside the material boundary.');
  }
  for (let i = 0; i < clean.length; i++) {
    const next = clean[(i + 1) % clean.length];
    if (Math.hypot(clean[i].x - next.x, clean[i].y - next.y) < 1) errors.push('Two neighbouring corners are too close together.');
  }
  if (polygonArea(clean) < 100) errors.push('The drawn usable area is too small.');
  for (let i = 0; i < clean.length; i++) {
    const a = clean[i], b = clean[(i + 1) % clean.length];
    for (let j = i + 1; j < clean.length; j++) {
      if (j === i || j === (i + 1) % clean.length || i === (j + 1) % clean.length) continue;
      const c = clean[j], d = clean[(j + 1) % clean.length];
      if (segmentsIntersect(a, b, c, d)) errors.push('The outline crosses itself. Draw a simple, non-crossing shape.');
    }
  }
  return { ok: errors.length === 0, errors: [...new Set(errors)], area: polygonArea(clean) };
}

function pointInPolygon(point, polygon) {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i], b = polygon[j];
    if (onSegment(a, b, point)) return true;
    const intersects = ((a.y > point.y) !== (b.y > point.y)) &&
      (point.x < ((b.x - a.x) * (point.y - a.y)) / ((b.y - a.y) || 1e-12) + a.x);
    if (intersects) inside = !inside;
  }
  return inside;
}

function segmentIntersectsOpenRect(a, b, rect) {
  const ix0 = rect.x + EPSILON, ix1 = rect.x + rect.w - EPSILON;
  const iy0 = rect.y + EPSILON, iy1 = rect.y + rect.h - EPSILON;
  if (ix0 >= ix1 || iy0 >= iy1) return false;
  const dx = b.x - a.x, dy = b.y - a.y;
  let t0 = 0, t1 = 1;
  const checks = [
    [-dx, a.x - ix0],
    [dx, ix1 - a.x],
    [-dy, a.y - iy0],
    [dy, iy1 - a.y]
  ];
  for (const [p, q] of checks) {
    if (Math.abs(p) < 1e-12) {
      if (q < 0) return false;
    } else {
      const r = q / p;
      if (p < 0) t0 = Math.max(t0, r);
      else t1 = Math.min(t1, r);
      if (t0 > t1) return false;
    }
  }
  return true;
}

/**
 * Check whether an axis-aligned rectangle fits inside (or flush on the boundary of)
 * a simple polygon without crossing into exterior notches.
 * Outer polygon edges do not incur kerf/2 shrinkage; internal kerf between placed parts
 * is enforced separately by overlapsWithKerf().
 */
export function canPlaceRectangleInPolygon(rect, points, _kerf = 0) {
  if (!Array.isArray(points) || points.length < 3 || !(rect.w > 0 && rect.h > 0)) return false;
  const corners = [
    { x: rect.x, y: rect.y }, { x: rect.x + rect.w, y: rect.y },
    { x: rect.x + rect.w, y: rect.y + rect.h }, { x: rect.x, y: rect.y + rect.h }
  ];
  if (!corners.every(point => pointInPolygon(point, points))) return false;
  if (!pointInPolygon({ x: rect.x + rect.w / 2, y: rect.y + rect.h / 2 }, points)) return false;
  // Reject any polygon edge entering the open interior of the rectangle (catches concave notches/slits).
  for (let i = 0; i < points.length; i++) {
    const a = points[i], b = points[(i + 1) % points.length];
    if (segmentIntersectsOpenRect(a, b, rect)) return false;
  }
  // Any outline vertex strictly inside the requested rectangle indicates an indentation crossing it.
  if (points.some(p => p.x > rect.x + EPSILON && p.x < rect.x + rect.w - EPSILON && p.y > rect.y + EPSILON && p.y < rect.y + rect.h - EPSILON)) return false;
  return true;
}

function overlapsWithKerf(a, b, kerf) {
  return !(a.x + a.w + kerf <= b.x + EPSILON || b.x + b.w + kerf <= a.x + EPSILON ||
    a.y + a.h + kerf <= b.y + EPSILON || b.y + b.h + kerf <= a.y + EPSILON);
}

function buildPolygonCandidateCoords(maxCoord, partSize, step, polygonPoints, placements, kerf, axis) {
  const raw = [0, maxCoord];
  for (let c = step; c < maxCoord; c += step) raw.push(c);
  for (const p of polygonPoints) {
    const v = p[axis];
    raw.push(v, v - partSize);
  }
  for (const placed of placements) {
    const pos = placed[axis];
    const size = axis === 'x' ? placed.w : placed.h;
    raw.push(pos, pos + size + kerf, pos - kerf - partSize, pos + size - partSize);
  }
  const valid = [];
  for (const v of raw) {
    if (v >= -EPSILON && v <= maxCoord + EPSILON) {
      valid.push(Math.max(0, Math.min(maxCoord, v)));
    }
  }
  valid.sort((a, b) => a - b);
  const deduped = [];
  for (const v of valid) {
    if (!deduped.length || v - deduped[deduped.length - 1] > 1e-6) deduped.push(v);
  }
  return deduped;
}

function bestPolygonPlacement(part, bins, kerf) {
  let best = null;
  for (const bin of bins) {
    const orientations = [{ w: part.w, h: part.h, rotated: false }];
    if (part.rotate && Math.abs(part.w - part.h) > EPSILON) orientations.push({ w: part.h, h: part.w, rotated: true });
    for (const orientation of orientations) {
      const maxX = bin.w - orientation.w, maxY = bin.h - orientation.h;
      if (maxX < -EPSILON || maxY < -EPSILON) continue;
      const step = Math.max(5, Math.min(20, Math.floor(Math.min(orientation.w, orientation.h) / 5) || 5));
      const xs = buildPolygonCandidateCoords(maxX, orientation.w, step, bin.polygonPoints, bin.placements, kerf, 'x');
      const ys = buildPolygonCandidateCoords(maxY, orientation.h, step, bin.polygonPoints, bin.placements, kerf, 'y');
      let foundForOrientation = false;
      for (const y of ys) {
        for (const x of xs) {
          const rect = { x, y, w: orientation.w, h: orientation.h };
          if (!canPlaceRectangleInPolygon(rect, bin.polygonPoints, kerf)) continue;
          if (bin.placements.some(placed => overlapsWithKerf(rect, placed, kerf))) continue;
          const score = y * (bin.w + 1) + x;
          if (!best || score < best.score) best = { bin, ...orientation, x, y, score };
          foundForOrientation = true;
          break;
        }
        if (foundForOrientation) break;
      }
    }
  }
  return best;
}

function placePolygonPart(part, candidate) {
  const { bin, x, y, w, h, rotated } = candidate;
  bin.placements.push({
    partId: part.partId, name: part.name, x, y, w, h, rotated,
    quantityIndex: part.quantityIndex, originalW: part.originalW, originalH: part.originalH
  });
  bin.used = true;
}

function number(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function area(rect) {
  return rect.w * rect.h;
}

function canFit(part, free, kerf) {
  const orientations = [{ w: part.w, h: part.h, rotated: false }];
  if (part.rotate && Math.abs(part.w - part.h) > EPSILON) {
    orientations.push({ w: part.h, h: part.w, rotated: true });
  }
  return orientations.filter(o => o.w + kerf <= free.w + EPSILON && o.h + kerf <= free.h + EPSILON);
}

function bestPlacement(part, bins, kerf) {
  let best = null;
  for (const bin of bins) {
    for (let freeIndex = 0; freeIndex < bin.free.length; freeIndex++) {
      const free = bin.free[freeIndex];
      for (const orientation of canFit(part, free, kerf)) {
        const usedW = orientation.w + kerf;
        const usedH = orientation.h + kerf;
        const leftoverArea = area(free) - usedW * usedH;
        const leftoverShortSide = Math.min(free.w - usedW, free.h - usedH);
        const score = leftoverArea + Math.max(0, leftoverShortSide) * 0.001;
        if (!best || score < best.score) {
          best = { bin, freeIndex, free, ...orientation, usedW, usedH, score };
        }
      }
    }
  }
  return best;
}

function createBin({ id, name, type, w, h, material, thickness, price = 0, stockId = null }) {
  return {
    id, name, type, w, h, material, thickness, price, stockId,
    free: [{ x: 0, y: 0, w, h }],
    placements: [],
    used: false
  };
}

function placePart(part, candidate, kerf) {
  const { bin, freeIndex, free, w, h, rotated, usedW, usedH } = candidate;
  bin.free.splice(freeIndex, 1);
  // Guillotine split: the two remaining rectangles do not overlap.
  const rightW = free.w - usedW;
  const bottomH = free.h - usedH;
  if (rightW > EPSILON && usedH > EPSILON) {
    bin.free.push({ x: free.x + usedW, y: free.y, w: rightW, h: usedH });
  }
  if (bottomH > EPSILON && free.w > EPSILON) {
    bin.free.push({ x: free.x, y: free.y + usedH, w: free.w, h: bottomH });
  }
  bin.placements.push({
    partId: part.partId,
    name: part.name,
    x: free.x,
    y: free.y,
    w,
    h,
    rotated,
    quantityIndex: part.quantityIndex,
    originalW: part.originalW,
    originalH: part.originalH
  });
  bin.used = true;
}

function flattenParts(parts) {
  const units = [];
  for (const part of parts) {
    const w = number(part.width);
    const h = number(part.height);
    const qty = Math.floor(number(part.quantity));
    for (let i = 0; i < qty; i++) {
      units.push({
        partId: part.id,
        name: part.name?.trim() || 'Part',
        w,
        h,
        originalW: w,
        originalH: h,
        rotate: Boolean(part.rotate),
        quantityIndex: i + 1
      });
    }
  }
  // Large parts first is a common and predictable heuristic for rectangle packing.
  units.sort((a, b) => (b.w * b.h) - (a.w * a.h) || Math.max(b.w, b.h) - Math.max(a.w, a.h));
  return units;
}

function makeFreeSummary(bin, minOffcutSide) {
  return bin.free
    .filter(rect => rect.w >= minOffcutSide && rect.h >= minOffcutSide)
    .map((rect, index) => ({
      id: `${bin.id}-remnant-${index + 1}`,
      x: rect.x,
      y: rect.y,
      width: round(rect.w),
      height: round(rect.h),
      area: round(area(rect))
    }));
}

function round(value) {
  return Math.round(value * 100) / 100;
}

function validateInput(input) {
  const errors = [];
  const material = String(input.material || '').trim();
  if (!material) errors.push('Enter a material name.');
  if (!Number.isFinite(number(input.thickness)) || number(input.thickness) < 0) errors.push('Thickness cannot be negative.');
  if (!Array.isArray(input.parts) || input.parts.length === 0) errors.push('Add at least one required piece.');
  for (const [index, part] of (input.parts || []).entries()) {
    const w = number(part.width), h = number(part.height), qty = number(part.quantity);
    if (!(w > 0 && h > 0 && Number.isInteger(qty) && qty > 0)) {
      errors.push(`Piece ${index + 1}: enter positive width, height and a whole-number quantity.`);
    }
  }
  if (!(number(input.newSheetWidth) > 0 && number(input.newSheetHeight) > 0)) errors.push('Enter valid new-sheet dimensions.');
  if (number(input.kerf) < 0) errors.push('Blade kerf cannot be negative.');
  if (number(input.newSheetPrice) < 0) errors.push('New-sheet price cannot be negative.');
  return errors;
}

/**
 * Optimizes a single material + thickness job.
 * Existing offcuts are tried first, then stocked full sheets, then new sheets.
 */
export function optimizeCuttingPlan(input) {
  const errors = validateInput(input);
  if (errors.length) return { ok: false, errors };

  const material = String(input.material).trim();
  const thickness = number(input.thickness);
  const kerf = number(input.kerf);
  const newW = number(input.newSheetWidth);
  const newH = number(input.newSheetHeight);
  const sheetPrice = number(input.newSheetPrice);
  const minOffcutSide = Math.max(0, number(input.minOffcutSide ?? 100));
  const units = flattenParts(input.parts);
  const oversize = units.filter(part => !canFit({ ...part, rotate: part.rotate }, { w: newW, h: newH }, kerf).length);

  const matching = (input.inventory || []).filter(item =>
    String(item.material).trim().toLowerCase() === material.toLowerCase() &&
    Math.abs(number(item.thickness) - thickness) < 0.01
  );
  const polygonOffcutBins = matching.filter(item => item.type === 'offcut' && Array.isArray(item.shapePoints) && item.shapePoints.length >= 3).map(item => {
    const bin = createBin({ id: `stock-${item.id}`, name: item.label || 'Irregular offcut', type: 'offcut', w: number(item.width), h: number(item.height), material, thickness, stockId: item.id });
    const validation = validatePolygon(item.shapePoints, bin.w, bin.h);
    if (!validation.ok) return null;
    bin.shape = 'polygon'; bin.polygonPoints = item.shapePoints.map(p => ({ x: number(p.x), y: number(p.y) })); bin.stockArea = validation.area; bin.free = [];
    return bin;
  }).filter(Boolean);
  const polygonSheetBins = matching.filter(item => item.type === 'sheet' && Array.isArray(item.shapePoints) && item.shapePoints.length >= 3).map(item => {
    const bin = createBin({ id: `stock-${item.id}`, name: item.label || 'Irregular full sheet', type: 'stock-sheet', w: number(item.width), h: number(item.height), material, thickness, stockId: item.id });
    const validation = validatePolygon(item.shapePoints, bin.w, bin.h);
    if (!validation.ok) return null;
    bin.shape = 'polygon'; bin.polygonPoints = item.shapePoints.map(p => ({ x: number(p.x), y: number(p.y) })); bin.stockArea = validation.area; bin.free = [];
    return bin;
  }).filter(Boolean);
  const offcutBins = matching.filter(item => item.type === 'offcut' && !(Array.isArray(item.shapePoints) && item.shapePoints.length >= 3)).map(item => createBin({
    id: `stock-${item.id}`, name: item.label || 'Existing offcut', type: 'offcut',
    w: number(item.width), h: number(item.height), material, thickness, stockId: item.id
  }));
  const sheetBins = matching.filter(item => item.type === 'sheet' && !(Array.isArray(item.shapePoints) && item.shapePoints.length >= 3)).map(item => createBin({
    id: `stock-${item.id}`, name: item.label || 'Existing full sheet', type: 'stock-sheet',
    w: number(item.width), h: number(item.height), material, thickness, stockId: item.id
  }));
  const newBins = [];
  const bins = [...offcutBins, ...polygonOffcutBins, ...polygonSheetBins, ...sheetBins];
  const unplaced = [];

  for (const part of units) {
    let candidate = bestPlacement(part, offcutBins.filter(bin => bin.free.length > 0), kerf);
    if (!candidate) candidate = bestPolygonPlacement(part, polygonOffcutBins.filter(bin => !bin.used || bin.placements.length > 0), kerf);
    if (!candidate) candidate = bestPolygonPlacement(part, polygonSheetBins, kerf);
    if (!candidate) candidate = bestPlacement(part, sheetBins.filter(bin => bin.free.length > 0), kerf);
    if (!candidate) candidate = bestPlacement(part, newBins.filter(bin => bin.free.length > 0), kerf);
    if (!candidate && !oversize.includes(part)) {
      const newBin = createBin({
        id: `new-${newBins.length + 1}`, name: `New sheet ${newBins.length + 1}`, type: 'new-sheet',
        w: newW, h: newH, material, thickness, price: sheetPrice
      });
      newBins.push(newBin);
      bins.push(newBin);
      candidate = bestPlacement(part, [newBin], kerf);
    }
    if (candidate?.bin?.shape === 'polygon') placePolygonPart(part, candidate);
    else if (candidate) placePart(part, candidate, kerf);
    else unplaced.push(part);
  }

  const usedBins = bins.filter(bin => bin.used);
  const usedStockIds = [...new Set(usedBins.filter(bin => bin.stockId !== null).map(bin => bin.stockId))];
  const newSheetOnlyBins = [];
  // Create baseline sheets lazily; a fresh sheet is added only when no current one fits.
  if (units.length) {
    newSheetOnlyBins.length = 0;
    for (const part of units) {
      let candidate = bestPlacement(part, newSheetOnlyBins.filter(bin => bin.free.length > 0), kerf);
      if (!candidate && !oversize.includes(part)) {
        const bin = createBin({ id: `baseline-${newSheetOnlyBins.length + 1}`, name: 'New sheet', type: 'baseline', w: newW, h: newH, material, thickness });
        newSheetOnlyBins.push(bin);
        candidate = bestPlacement(part, [bin], kerf);
      }
      if (candidate) placePart(part, candidate, kerf);
    }
  }

  const requestedPartArea = units.reduce((sum, part) => sum + part.w * part.h, 0);
  const placedPlacements = usedBins.flatMap(bin => bin.placements);
  const placedPieces = placedPlacements.length;
  const placedPartArea = placedPlacements.reduce((sum, part) => sum + part.w * part.h, 0);
  const unplacedPieces = unplaced.length;
  const unplacedPartArea = unplaced.reduce((sum, part) => sum + part.w * part.h, 0);
  const reusedOffcutArea = usedBins.filter(bin => bin.type === 'offcut').reduce((sum, bin) => sum + bin.placements.reduce((partSum, part) => partSum + part.w * part.h, 0), 0);
  const usedOffcutStockArea = usedBins.filter(bin => bin.type === 'offcut').reduce((sum, bin) => sum + (bin.stockArea ?? (bin.w * bin.h)), 0);
  const usedExistingSheetStockArea = usedBins.filter(bin => bin.type === 'stock-sheet').reduce((sum, bin) => sum + (bin.stockArea ?? (bin.w * bin.h)), 0);
  const usedNewSheetStockArea = usedBins.filter(bin => bin.type === 'new-sheet').reduce((sum, bin) => sum + (bin.stockArea ?? (bin.w * bin.h)), 0);
  const totalKerfAllowance = usedBins.reduce((sum, bin) => sum + bin.placements.reduce((s, p) => s + ((p.w + kerf) * (p.h + kerf) - p.w * p.h), 0), 0);
  const hasPolygonBins = usedBins.some(bin => bin.shape === 'polygon');
  const remnantRecords = usedBins.flatMap(bin => makeFreeSummary(bin, minOffcutSide).map(remnant => ({
    ...remnant, binId: bin.id, binName: bin.name, binType: bin.type,
    material, thickness
  })));
  const reusableArea = remnantRecords.reduce((sum, remnant) => sum + remnant.area, 0);
  const usedStockArea = usedBins.reduce((sum, bin) => sum + (bin.stockArea ?? (bin.w * bin.h)), 0);
  const wasteArea = hasPolygonBins
    ? null
    : Math.max(0, usedStockArea - placedPartArea - totalKerfAllowance - reusableArea);
  const nonReusableArea = Math.max(0, usedStockArea - placedPartArea - reusableArea);
  const utilization = usedStockArea > 0
    ? Math.min(100, Math.max(0, round((placedPartArea / usedStockArea) * 100)))
    : 0;
  const baselineNewSheets = newSheetOnlyBins.length;
  const newSheetsRequired = newBins.length;
  const avoidedSheets = placedPieces > 0 ? Math.max(0, baselineNewSheets - newSheetsRequired) : 0;
  const estimatedSavings = sheetPrice > 0 ? avoidedSheets * sheetPrice : 0;

  return {
    ok: unplaced.length === 0,
    errors: unplaced.length ? [`${unplaced.length} required piece(s) could not fit. Check the part dimensions, rotation setting and new-sheet size.`] : [],
    warnings: [
      ...(oversize.length ? [`${oversize.length} piece(s) are larger than the configured new sheet. They may fit existing stock, but cannot be purchased as configured.`] : []),
      ...(hasPolygonBins ? ['Irregular outlines use a conservative grid search for rectangular parts. After physical cutting, measure and redraw the actual remaining shape before adding it back to inventory.'] : [])
    ],
    jobName: String(input.jobName || 'Untitled job').trim(),
    material,
    thickness,
    kerf,
    newSheetWidth: newW,
    newSheetHeight: newH,
    newSheetPrice: sheetPrice,
    parts: input.parts.map(part => ({ ...part })),
    totalPieces: units.length,
    placedPieces,
    unplacedPieces,
    unplacedParts: unplaced.map(part => ({
      partId: part.partId,
      name: part.name,
      width: part.originalW,
      height: part.originalH,
      quantityIndex: part.quantityIndex
    })),
    requestedPartArea: round(requestedPartArea),
    placedPartArea: round(placedPartArea),
    unplacedPartArea: round(unplacedPartArea),
    totalPartArea: round(placedPartArea),
    usedStockArea: round(usedStockArea),
    reusedOffcutArea: round(reusedOffcutArea),
    usedOffcutStockArea: round(usedOffcutStockArea),
    usedExistingSheetStockArea: round(usedExistingSheetStockArea),
    usedNewSheetStockArea: round(usedNewSheetStockArea),
    totalKerfAllowance: round(totalKerfAllowance),
    usedStockCount: usedBins.filter(bin => bin.type !== 'new-sheet').length,
    offcutsUsed: usedBins.filter(bin => bin.type === 'offcut').length,
    existingSheetsUsed: usedBins.filter(bin => bin.type === 'stock-sheet').length,
    newSheetsRequired,
    baselineNewSheets,
    avoidedSheets,
    estimatedSavings: round(estimatedSavings),
    hasPolygonBins,
    reusableArea: round(reusableArea),
    wasteArea: wasteArea === null ? null : round(wasteArea),
    nonReusableArea: round(nonReusableArea),
    utilization,
    usedStockIds,
    bins: usedBins.map(bin => {
      const binStockArea = bin.stockArea ?? (bin.w * bin.h);
      const binPartArea = bin.placements.reduce((sum, p) => sum + p.w * p.h, 0);
      const binKerfAllowance = bin.placements.reduce((s, p) => s + ((p.w + kerf) * (p.h + kerf) - p.w * p.h), 0);
      const binRemnants = makeFreeSummary(bin, minOffcutSide);
      const binReusableArea = binRemnants.reduce((sum, remnant) => sum + remnant.area, 0);
      const binWasteArea = bin.shape === 'polygon'
        ? null
        : Math.max(0, binStockArea - binPartArea - binKerfAllowance - binReusableArea);
      return {
        id: bin.id, name: bin.name, type: bin.type, stockId: bin.stockId, shape: bin.shape || 'rectangle',
        polygonPoints: bin.polygonPoints || null, width: bin.w, height: bin.h, placements: bin.placements,
        stockArea: round(binStockArea), partArea: round(binPartArea),
        utilization: binStockArea > 0 ? Math.min(100, Math.max(0, round((binPartArea / binStockArea) * 100))) : 0,
        wasteArea: binWasteArea === null ? null : round(binWasteArea),
        remnants: binRemnants
      };
    }),
    remnants: remnantRecords,
    minOffcutSide
  };
}

/** Ensure a generated remnant is not smaller than the configured minimum side. */
export function getReusableRemnants(plan) {
  if (!plan?.ok) return [];
  return plan.remnants.map((remnant, index) => ({
    id: `remnant-${Date.now()}-${index}`,
    label: `${plan.material} offcut ${remnant.width} × ${remnant.height}`,
    material: plan.material,
    type: 'offcut',
    width: remnant.width,
    height: remnant.height,
    thickness: plan.thickness,
    note: `From ${plan.jobName}`,
    createdAt: new Date().toISOString()
  }));
}
