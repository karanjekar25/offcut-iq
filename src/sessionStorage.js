export const PLANNER_SESSION_KEY = 'offcutiq-planner-session-v1';
export const PLANNER_SESSION_VERSION = 1;

function sanitizePart(part) {
  if (!part || typeof part !== 'object') return null;
  return {
    id: typeof part.id === 'string' && part.id ? part.id : undefined,
    name: typeof part.name === 'string' ? part.name : '',
    width: part.width ?? '',
    height: part.height ?? '',
    qty: part.qty ?? 1,
    allowRotate: part.allowRotate !== false
  };
}

function sanitizeDraft(draft) {
  if (!draft || typeof draft !== 'object') return null;
  const parts = Array.isArray(draft.parts) ? draft.parts.map(sanitizePart).filter(Boolean) : [];
  return {
    jobName: typeof draft.jobName === 'string' ? draft.jobName : '',
    material: typeof draft.material === 'string' ? draft.material : '',
    thickness: draft.thickness ?? '',
    kerf: draft.kerf ?? '',
    newSheetWidth: draft.newSheetWidth ?? '',
    newSheetHeight: draft.newSheetHeight ?? '',
    newSheetPrice: draft.newSheetPrice ?? '',
    minOffcutSide: draft.minOffcutSide ?? '100',
    parts
  };
}

function sanitizeSim(sim) {
  if (!sim || typeof sim !== 'object') {
    return { mode: 'simulation', step: 0, speed: 1 };
  }
  const mode = sim.mode === 'static' ? 'static' : 'simulation';
  const step = Number.isInteger(sim.step) && sim.step >= 0 ? sim.step : 0;
  const speed = [0.5, 1, 2, 4].includes(Number(sim.speed)) ? Number(sim.speed) : 1;
  return { mode, step, speed };
}

function isValidPlan(plan) {
  return Boolean(
    plan &&
    typeof plan === 'object' &&
    Array.isArray(plan.bins) &&
    plan.analytics &&
    typeof plan.analytics === 'object'
  );
}

export function loadPlannerSession(storage) {
  if (!storage || typeof storage.getItem !== 'function') return null;
  try {
    const raw = storage.getItem(PLANNER_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || parsed.version !== PLANNER_SESSION_VERSION) {
      return null;
    }
    const draft = sanitizeDraft(parsed.draft);
    const plan = isValidPlan(parsed.plan) ? parsed.plan : null;
    const planInput = parsed.planInput && typeof parsed.planInput === 'object' ? parsed.planInput : null;
    const sim = sanitizeSim(parsed.sim);
    if (!draft && !plan) return null;
    return {
      version: PLANNER_SESSION_VERSION,
      draft,
      plan,
      planInput,
      sim
    };
  } catch {
    return null;
  }
}

export function savePlannerSession(storage, session) {
  if (!storage || typeof storage.setItem !== 'function') return false;
  try {
    const payload = {
      version: PLANNER_SESSION_VERSION,
      draft: sanitizeDraft(session?.draft),
      plan: isValidPlan(session?.plan) ? session.plan : null,
      planInput: session?.planInput && typeof session.planInput === 'object' ? session.planInput : null,
      sim: sanitizeSim(session?.sim)
    };
    storage.setItem(PLANNER_SESSION_KEY, JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

export function clearPlannerSession(storage) {
  if (!storage || typeof storage.removeItem !== 'function') return;
  try {
    storage.removeItem(PLANNER_SESSION_KEY);
  } catch {
    // Ignore storage errors on clear
  }
}
