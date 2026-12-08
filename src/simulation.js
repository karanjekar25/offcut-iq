export function buildPlacementSequence(plan) {
  if (!plan || !Array.isArray(plan.bins)) return [];
  const steps = [];
  plan.bins.forEach((bin, binIndex) => {
    const placements = Array.isArray(bin?.placements) ? bin.placements : [];
    placements.forEach((placement, placementIndexInBin) => {
      if (!placement || typeof placement.x !== 'number' || typeof placement.y !== 'number') return;
      steps.push({
        stepIndex: steps.length,
        binIndex,
        binName: bin.name || `Stock ${binIndex + 1}`,
        binType: bin.type || 'new-sheet',
        binWidth: Number(bin.width) || 0,
        binHeight: Number(bin.height) || 0,
        binShape: bin.shape === 'polygon' ? 'polygon' : 'rect',
        polygonPoints: Array.isArray(bin.polygonPoints) ? bin.polygonPoints : null,
        placementIndexInBin,
        part: {
          ...placement,
          name: placement.name || 'Piece',
          rotated: Boolean(placement.rotated)
        }
      });
    });
  });
  return steps.map((step, idx) => ({
    ...step,
    stepIndex: idx,
    totalSteps: steps.length
  }));
}

export function getSimulationState(plan, stepCount = 0) {
  const sequence = buildPlacementSequence(plan);
  const totalSteps = sequence.length;
  const clampedStep = Math.max(0, Math.min(totalSteps, Math.floor(Number(stepCount) || 0)));

  const placedByBin = new Map();
  const bins = Array.isArray(plan?.bins) ? plan.bins : [];
  bins.forEach((_, idx) => placedByBin.set(idx, []));

  for (let i = 0; i < clampedStep; i++) {
    const step = sequence[i];
    if (!placedByBin.has(step.binIndex)) placedByBin.set(step.binIndex, []);
    placedByBin.get(step.binIndex).push({
      ...step.part,
      isLatest: i === clampedStep - 1
    });
  }

  const activeStep = clampedStep > 0 ? sequence[clampedStep - 1] : null;
  const totalPieces = Number(plan?.totalPieces) || totalSteps;
  const placedTotal = Number(plan?.placedPieces ?? totalSteps);
  const unplacedCount = Math.max(0, totalPieces - placedTotal);

  return {
    sequence,
    currentStep: clampedStep,
    totalSteps,
    isAtStart: clampedStep === 0,
    isComplete: totalSteps === 0 || clampedStep >= totalSteps,
    activeStep,
    placedByBin,
    placedCount: clampedStep,
    totalPlacedInPlan: placedTotal,
    unplacedCount,
    utilization: Number(plan?.utilization) || 0
  };
}
