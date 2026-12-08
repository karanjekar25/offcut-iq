import { optimizeCuttingPlan, getReusableRemnants, validatePolygon } from './optimizer.js';
import { getSimulationState } from './simulation.js';
import { loadPlannerSession, savePlannerSession, clearPlannerSession } from './sessionStorage.js';

const STORAGE_KEY = 'offcutiq-workspace-v1';
const LEGACY_STORAGE_KEY = 'resheet-workspace-v1';
const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

const state = loadState();
let currentPlan = null;
let currentPlanInput = null;
let partCounter = 0;
let editingHistoryPlan = false;
let shapeDraft = [];
const simState = {
  mode: 'simulation',
  step: 0,
  playing: false,
  speed: 1,
  timer: null
};

function stopSimulation() {
  if (simState.timer) {
    clearInterval(simState.timer);
    simState.timer = null;
  }
  simState.playing = false;
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY) ?? localStorage.getItem(LEGACY_STORAGE_KEY) ?? '{}';
    const saved = JSON.parse(raw);
    return {
      inventory: Array.isArray(saved.inventory) ? saved.inventory : [],
      history: Array.isArray(saved.history) ? saved.history : []
    };
  } catch {
    return { inventory: [], history: [] };
  }
}

function persist() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    toast('Could not save. Export a backup and check available browser storage.', 'error');
  }
  renderAll();
}

function id() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
}

function fmtNumber(value, digits = 0) {
  return Number(value || 0).toLocaleString('en-IN', { maximumFractionDigits: digits, minimumFractionDigits: digits });
}

function fmtMoney(value) {
  if (!Number.isFinite(Number(value))) return '—';
  return `₹${fmtNumber(value, 2)}`;
}

function dateLabel(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

function toast(message, type = 'success') {
  const region = $('#toast-region');
  const item = document.createElement('div');
  item.className = `toast ${type}`;
  item.textContent = message;
  region.append(item);
  setTimeout(() => item.remove(), 3600);
}

function switchView(view) {
  $$('.view').forEach(el => el.classList.toggle('active', el.id === `view-${view}`));
  $$('.nav-item').forEach(el => el.classList.toggle('active', el.dataset.view === view));
  const labels = { planner: 'Cutting planner', inventory: 'Material bank', history: 'Job history' };
  $('#breadcrumb-current').textContent = labels[view] || 'Workspace';
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function addPartRow(values = {}) {
  const row = document.createElement('tr');
  const rowId = values.id || `part-${++partCounter}`;
  row.dataset.partId = rowId;
  row.innerHTML = `
    <td><input class="part-name" aria-label="Piece name" maxlength="40" placeholder="e.g. Side panel" value="${esc(values.name || '')}"></td>
    <td><input class="part-width" aria-label="Width in millimetres" type="number" min="1" step="0.1" placeholder="W" value="${values.width ?? ''}"></td>
    <td><input class="part-height" aria-label="Height in millimetres" type="number" min="1" step="0.1" placeholder="H" value="${values.height ?? ''}"></td>
    <td><input class="part-quantity" aria-label="Quantity" type="number" min="1" step="1" value="${values.quantity ?? values.qty ?? 1}"></td>
    <td class="rotate-cell"><label class="switch-label"><input class="part-rotate" type="checkbox" ${(values.rotate ?? values.allowRotate) ? 'checked' : ''}><span></span></label></td>
    <td><button class="row-remove" type="button" aria-label="Remove piece" title="Remove piece">×</button></td>`;
  $('.row-remove', row).addEventListener('click', () => {
    row.remove();
    if (!$('#parts-body').children.length) addPartRow();
  });
  $('#parts-body').append(row);
}

function getPartInput() {
  return $$('#parts-body tr').map(row => ({
    id: row.dataset.partId,
    name: $('.part-name', row).value.trim(),
    width: Number($('.part-width', row).value),
    height: Number($('.part-height', row).value),
    quantity: Number($('.part-quantity', row).value),
    rotate: $('.part-rotate', row).checked
  }));
}

function renderAll() {
  renderStockSummary();
  renderMaterialOptions();
  renderInventory();
  renderHistory();
}

function renderStockSummary() {
  const offcuts = state.inventory.filter(item => item.type === 'offcut').length;
  const sheets = state.inventory.filter(item => item.type === 'sheet').length;
  $('#stock-total').innerHTML = `${state.inventory.length} <small>pieces</small>`;
  $('#stock-offcuts').textContent = offcuts;
  $('#stock-sheets').textContent = sheets;
  $('#nav-stock-count').textContent = state.inventory.length;
  $('#stock-empty').hidden = state.inventory.length > 0;
}

function renderMaterialOptions() {
  const unique = [...new Set(state.inventory.map(item => item.material).filter(Boolean))];
  $('#material-options').innerHTML = unique.map(value => `<option value="${esc(value)}"></option>`).join('');
}

function renderInventory() {
  const search = ($('#inventory-search')?.value || '').trim().toLowerCase();
  const filter = $('#inventory-filter')?.value || 'all';
  const filtered = state.inventory.filter(item => {
    const matchesSearch = [item.material, item.label, item.note, item.width, item.height].join(' ').toLowerCase().includes(search);
    const matchesFilter = filter === 'all' || item.type === filter;
    return matchesSearch && matchesFilter;
  });
  $('#inventory-body').innerHTML = filtered.map(item => `
    <tr>
      <td><div class="material-cell"><span class="material-thumb ${item.type === 'offcut' ? 'thumb-offcut' : 'thumb-sheet'}">▱</span><div><strong>${esc(item.material)}</strong><small>${esc(item.label || (item.type === 'offcut' ? 'Reusable offcut' : 'Full sheet'))}</small></div></div></td>
      <td><span class="type-pill ${item.type === 'offcut' ? 'type-offcut' : 'type-sheet'}">${item.type === 'offcut' ? 'Offcut' : 'Full sheet'}</span></td>
      <td class="dimension-cell">${fmtNumber(item.width, 1)} × ${fmtNumber(item.height, 1)} <small>mm · ${Array.isArray(item.shapePoints) ? 'irregular outline' : 'rectangle'}</small></td>
      <td>${fmtNumber(item.thickness, 1)} mm</td>
      <td class="note-cell">${esc(item.note || '—')}</td>
      <td>${dateLabel(item.createdAt)}</td>
      <td><button class="table-action delete-stock" data-id="${esc(item.id)}" title="Remove material" aria-label="Remove material">×</button></td>
    </tr>`).join('');
  $$('.delete-stock').forEach(button => button.addEventListener('click', () => deleteStock(button.dataset.id)));
  $('#inventory-empty').hidden = filtered.length > 0;
  $('.table-scroll', $('#view-inventory')).hidden = filtered.length === 0;
  $('#inventory-subtitle').textContent = `${state.inventory.length} ${state.inventory.length === 1 ? 'piece' : 'pieces'} recorded`;
  $('#inv-total').textContent = state.inventory.length;
  $('#inv-offcuts').textContent = state.inventory.filter(item => item.type === 'offcut').length;
  $('#inv-sheets').textContent = state.inventory.filter(item => item.type === 'sheet').length;
}

function renderHistory() {
  const tbody = $('#history-body');
  tbody.innerHTML = state.history.map((job, index) => `
    <tr>
      <td><strong>${esc(job.jobName)}</strong><small class="table-subline">${esc(job.id.slice(-7).toUpperCase())}</small></td>
      <td>${esc(job.material)} <small class="table-subline">${fmtNumber(job.thickness, 1)} mm</small></td>
      <td>${job.totalPieces}</td>
      <td>${job.usedStockCount}</td>
      <td>${job.newSheetsRequired}</td>
      <td>${dateLabel(job.createdAt)}</td>
      <td><button class="text-button history-view" data-index="${index}">View plan ↗</button></td>
    </tr>`).join('');
  $$('.history-view').forEach(button => button.addEventListener('click', () => showHistoryPlan(Number(button.dataset.index))));
  $('#history-empty').hidden = state.history.length > 0;
  $('.table-scroll', $('#view-history')).hidden = state.history.length === 0;
  $('#history-subtitle').textContent = state.history.length ? `${state.history.length} saved ${state.history.length === 1 ? 'job' : 'jobs'}` : 'No jobs optimized yet';
}

function openStockModal() {
  $('#stock-modal').hidden = false;
  $('#stock-material').focus();
  drawShapeCanvas();
}
function closeStockModal() {
  $('#stock-modal').hidden = true;
  $('#stock-form').reset();
  $('#stock-thickness').value = '';
  shapeDraft = [];
  toggleShapeEditor();
  drawShapeCanvas();
}

function toggleShapeEditor() {
  const polygonMode = $('#stock-shape').value === 'polygon';
  $('#shape-editor').hidden = !polygonMode;
  $('#stock-width').placeholder = polygonMode ? 'Bounding width e.g. 600' : 'e.g. 600';
  $('#stock-height').placeholder = polygonMode ? 'Bounding height e.g. 400' : 'e.g. 400';
  drawShapeCanvas();
}

function drawShapeCanvas() {
  const canvas = $('#shape-canvas');
  if (!canvas) return;
  const context = canvas.getContext('2d');
  context.clearRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = '#f7f9fb'; context.fillRect(0, 0, canvas.width, canvas.height);
  context.strokeStyle = '#dbe2e8'; context.lineWidth = 1;
  for (let x = 20; x < canvas.width; x += 20) { context.beginPath(); context.moveTo(x, 0); context.lineTo(x, canvas.height); context.stroke(); }
  for (let y = 20; y < canvas.height; y += 20) { context.beginPath(); context.moveTo(0, y); context.lineTo(canvas.width, y); context.stroke(); }
  context.strokeStyle = '#82909c'; context.lineWidth = 2; context.strokeRect(1, 1, canvas.width - 2, canvas.height - 2);
  if (shapeDraft.length) {
    context.beginPath(); context.moveTo(shapeDraft[0].x, shapeDraft[0].y);
    shapeDraft.slice(1).forEach(point => context.lineTo(point.x, point.y));
    if (shapeDraft.length >= 3) context.closePath();
    context.fillStyle = 'rgba(39, 128, 91, 0.16)'; context.fill();
    context.strokeStyle = '#21835e'; context.lineWidth = 3; context.stroke();
    shapeDraft.forEach((point, index) => {
      context.beginPath(); context.arc(point.x, point.y, 5, 0, Math.PI * 2);
      context.fillStyle = '#176b4c'; context.fill();
      context.fillStyle = '#ffffff'; context.font = '11px sans-serif'; context.textAlign = 'center'; context.textBaseline = 'middle';
      context.fillText(String(index + 1), point.x, point.y);
    });
  }
  $('#shape-point-count').textContent = `${shapeDraft.length} corner${shapeDraft.length === 1 ? '' : 's'}`;
}

function addShapePoint(event) {
  if ($('#stock-shape').value !== 'polygon') return;
  const canvas = $('#shape-canvas');
  const rect = canvas.getBoundingClientRect();
  const scaleX = canvas.width / rect.width, scaleY = canvas.height / rect.height;
  const point = { x: Math.max(0, Math.min(canvas.width, (event.clientX - rect.left) * scaleX)), y: Math.max(0, Math.min(canvas.height, (event.clientY - rect.top) * scaleY)) };
  shapeDraft.push(point);
  drawShapeCanvas();
}

function saveStock(event) {
  event.preventDefault();
  const material = $('#stock-material').value.trim();
  const width = Number($('#stock-width').value);
  const height = Number($('#stock-height').value);
  const thicknessText = $('#stock-thickness').value;
  const thickness = Number(thicknessText);
  if (!material || !(width > 0 && height > 0) || thicknessText === '' || !Number.isFinite(thickness) || thickness < 0) {
    toast('Enter a material name and valid dimensions.', 'error'); return;
  }
  const shapeType = $('#stock-shape').value;
  let shapePoints = null;
  if (shapeType === 'polygon') {
    shapePoints = shapeDraft.map(point => ({ x: (point.x / 520) * width, y: (point.y / 300) * height }));
    const validation = validatePolygon(shapePoints, width, height);
    if (!validation.ok) { toast(validation.errors[0] || 'Draw a valid outline.', 'error'); return; }
  }
  state.inventory.unshift({
    id: id(), material, type: $('#stock-type').value,
    width, height, thickness, shapePoints,
    label: `${$('#stock-type').value === 'offcut' ? 'Reusable offcut' : 'Full sheet'}${shapeType === 'polygon' ? ' · irregular' : ''}`,
    note: $('#stock-note').value.trim(), createdAt: new Date().toISOString()
  });
  closeStockModal();
  persist();
  toast('Material added to your bank.');
}

function deleteStock(stockId) {
  const item = state.inventory.find(record => record.id === stockId);
  if (!item) return;
  if (!window.confirm(`Remove ${item.material} (${item.width} × ${item.height} mm) from your material bank?`)) return;
  state.inventory = state.inventory.filter(record => record.id !== stockId);
  persist();
  toast('Material removed.');
}

function collectPlannerInput() {
  return {
    jobName: $('#job-name').value.trim(),
    material: $('#job-material').value.trim(),
    thickness: Number($('#job-thickness').value),
    kerf: Number($('#job-kerf').value || 0),
    newSheetWidth: Number($('#new-width').value),
    newSheetHeight: Number($('#new-height').value),
    newSheetPrice: Number($('#new-price').value || 0),
    minOffcutSide: Number($('#min-offcut').value || 100),
    parts: getPartInput(),
    inventory: state.inventory.map(item => ({ ...item }))
  };
}

function collectPlannerDraft() {
  const parts = $$('#parts-body tr').map(row => ({
    id: row.dataset.partId,
    name: $('.part-name', row).value,
    width: $('.part-width', row).value,
    height: $('.part-height', row).value,
    qty: $('.part-quantity', row).value,
    allowRotate: $('.part-rotate', row).checked
  }));
  return {
    jobName: $('#job-name').value,
    material: $('#job-material').value,
    thickness: $('#job-thickness').value,
    kerf: $('#job-kerf').value,
    newSheetWidth: $('#new-width').value,
    newSheetHeight: $('#new-height').value,
    newSheetPrice: $('#new-price').value,
    minOffcutSide: $('#min-offcut').value,
    parts
  };
}

function persistPlannerSession() {
  savePlannerSession(localStorage, {
    draft: collectPlannerDraft(),
    plan: currentPlan,
    planInput: currentPlanInput,
    sim: {
      mode: simState.mode,
      step: simState.step,
      speed: simState.speed
    }
  });
}

function generatePlan() {
  const input = collectPlannerInput();
  if (!input.jobName) { toast('Give this job a name.', 'error'); $('#job-name').focus(); return; }
  if (!input.material) { toast('Enter the material for this job.', 'error'); $('#job-material').focus(); return; }
  if ($('#job-thickness').value === '' || !Number.isFinite(input.thickness) || input.thickness < 0) { toast('Enter the material thickness (use 0 if it does not apply).', 'error'); return; }
  if ($('#job-kerf').value === '' || !Number.isFinite(input.kerf) || input.kerf < 0) { toast('Enter the blade kerf (use 0 if no allowance is needed).', 'error'); return; }
  if (!(input.newSheetWidth > 0 && input.newSheetHeight > 0)) { toast('Enter the dimensions of a new sheet.', 'error'); return; }
  const result = optimizeCuttingPlan(input);
  currentPlan = result;
  currentPlanInput = input;
  editingHistoryPlan = false;
  renderResults(result);
  persistPlannerSession();
  $('#results-section').hidden = false;
  $('#results-section').scrollIntoView({ behavior: 'smooth', block: 'start' });
  if (result.ok) toast('Cutting plan generated. Review the layouts before saving.');
  else toast(result.errors[0] || 'Could not complete the cutting plan.', 'error');
}

function renderResults(plan, options = {}) {
  const section = $('#results-section');
  if (!plan || !plan.bins) {
    section.innerHTML = `<div class="panel result-error"><h2>Plan could not be generated</h2><p>${esc((plan?.errors || ['Check your inputs.']).join(' '))}</p></div>`;
    return;
  }
  const totalPieces = plan.totalPieces ?? 0;
  const placedPieces = plan.placedPieces ?? (plan.ok ? totalPieces : plan.bins.reduce((sum, bin) => sum + (bin.placements?.length || 0), 0));
  const unplacedPieces = plan.unplacedPieces ?? Math.max(0, totalPieces - placedPieces);
  const placedPartArea = plan.placedPartArea ?? plan.totalPartArea ?? 0;
  const requestedPartArea = plan.requestedPartArea ?? plan.totalPartArea ?? placedPartArea;
  const unplacedPartArea = plan.unplacedPartArea ?? Math.max(0, requestedPartArea - placedPartArea);
  const usedStockArea = plan.usedStockArea ?? plan.bins.reduce((sum, bin) => sum + (bin.stockArea ?? (bin.width * bin.height)), 0);
  const usedOffcutStockArea = plan.usedOffcutStockArea ?? plan.bins.filter(bin => bin.type === 'offcut').reduce((sum, bin) => sum + (bin.stockArea ?? (bin.width * bin.height)), 0);
  const usedNewSheetStockArea = plan.usedNewSheetStockArea ?? plan.bins.filter(bin => bin.type === 'new-sheet').reduce((sum, bin) => sum + (bin.stockArea ?? (bin.width * bin.height)), 0);
  const utilization = Math.min(100, Math.max(0, plan.utilization ?? (usedStockArea > 0 ? Math.round((placedPartArea / usedStockArea) * 10000) / 100 : 0)));
  const hasPolygonBins = plan.hasPolygonBins ?? plan.bins.some(bin => bin.shape === 'polygon');
  const wasteArea = plan.wasteArea !== undefined ? plan.wasteArea : (hasPolygonBins ? null : Math.max(0, usedStockArea - placedPartArea - (plan.totalKerfAllowance || 0) - (plan.reusableArea || 0)));
  const avoidedSheets = plan.avoidedSheets ?? Math.max(0, (plan.baselineNewSheets || 0) - (plan.newSheetsRequired || 0));
  const canShowSavings = plan.newSheetPrice > 0 && placedPieces > 0;
  const priceLabel = canShowSavings ? fmtMoney(plan.estimatedSavings) : (plan.newSheetPrice > 0 ? fmtMoney(0) : 'Add price');
  const savingsNote = canShowSavings
    ? `${avoidedSheets} new sheet(s) avoided vs new-sheet-only plan`
    : (plan.newSheetPrice > 0 ? 'No parts placed to compare savings' : 'Enter a sheet price to calculate savings');

  const unplacedList = Array.isArray(plan.unplacedParts) && plan.unplacedParts.length
    ? `<div class="unplaced-summary">Unplaced: ${plan.unplacedParts.slice(0, 6).map(p => `${esc(p.name)} #${p.quantityIndex} (${fmtNumber(p.width)} × ${fmtNumber(p.height)} mm)`).join(', ')}${plan.unplacedParts.length > 6 ? ` +${plan.unplacedParts.length - 6} more` : ''}</div>`
    : '';

  const pct = area => usedStockArea > 0 ? Math.min(100, Math.max(0, (area / usedStockArea) * 100)) : 0;
  const partPct = pct(placedPartArea);
  const kerfPct = hasPolygonBins ? 0 : Math.min(Math.max(0, 100 - partPct), pct(plan.totalKerfAllowance || 0));
  const remnantPct = hasPolygonBins ? 0 : Math.min(Math.max(0, 100 - partPct - kerfPct), pct(plan.reusableArea || 0));
  const wastePct = Math.max(0, 100 - partPct - kerfPct - remnantPct);

  const utilizationBar = usedStockArea > 0 ? `
    <div class="panel utilization-bar-panel">
      <div class="utilization-bar-head">
        <strong>Stock area breakdown</strong>
        <span>${fmtNumber(placedPartArea)} mm² used of ${fmtNumber(usedStockArea)} mm² consumed (${fmtNumber(utilization, 1)}%)</span>
      </div>
      <div class="utilization-bar" role="img" aria-label="Material utilization breakdown">
        <span class="seg-parts" style="width:${partPct.toFixed(2)}%" title="Placed parts: ${fmtNumber(placedPartArea)} mm²"></span>
        ${!hasPolygonBins && kerfPct > 0 ? `<span class="seg-kerf" style="width:${kerfPct.toFixed(2)}%" title="Blade kerf: ${fmtNumber(plan.totalKerfAllowance)} mm²"></span>` : ''}
        ${!hasPolygonBins && remnantPct > 0 ? `<span class="seg-remnant" style="width:${remnantPct.toFixed(2)}%" title="Reusable remnants: ${fmtNumber(plan.reusableArea)} mm²"></span>` : ''}
        ${wastePct > 0 ? `<span class="seg-waste" style="width:${wastePct.toFixed(2)}%" title="${hasPolygonBins ? 'Remaining irregular stock' : 'Unusable waste'}: ${fmtNumber(hasPolygonBins ? Math.max(0, usedStockArea - placedPartArea) : (wasteArea ?? 0))} mm²"></span>` : ''}
      </div>
      <div class="utilization-legend">
        <span><i class="dot-parts"></i>Placed parts (${fmtNumber(partPct, 1)}%)</span>
        ${!hasPolygonBins ? `<span><i class="dot-kerf"></i>Kerf allowance (${fmtNumber(kerfPct, 1)}%)</span>` : ''}
        ${!hasPolygonBins ? `<span><i class="dot-remnant"></i>Reusable remnants (${fmtNumber(remnantPct, 1)}%)</span>` : ''}
        <span><i class="dot-waste"></i>${hasPolygonBins ? 'Irregular remainder (measure after cut)' : `Unusable waste (${fmtNumber(wastePct, 1)}%)`}</span>
      </div>
    </div>` : '';

  stopSimulation();
  if (!options.preserveSimStep) simState.step = 0;

  const simPreview = getSimulationState(plan, simState.mode === 'static' ? Infinity : simState.step);
  const hasBins = plan.bins.length > 0;
  const simToolbar = hasBins ? `
    <div class="panel sim-panel" id="sim-panel">
      <div class="sim-top">
        <div class="sim-title-group">
          <strong>Placement Simulation</strong>
          <span class="sim-progress" id="sim-progress"></span>
        </div>
        <div class="sim-mode-toggle" role="group" aria-label="Layout view mode">
          <button type="button" class="button button-small ${simState.mode === 'simulation' ? 'button-primary' : 'button-outline'}" id="sim-mode-sim">Simulation</button>
          <button type="button" class="button button-small ${simState.mode === 'static' ? 'button-primary' : 'button-outline'}" id="sim-mode-static">Static layout</button>
          <button type="button" class="button button-small button-outline" id="sim-expand" aria-pressed="false" title="Expand simulation view">⛶ Expand</button>
        </div>
      </div>
      <div class="sim-controls" id="sim-controls" ${simState.mode === 'static' ? 'hidden' : ''}>
        <div class="sim-buttons">
          <button type="button" class="button button-primary button-small" id="sim-play">▶ Play</button>
          <button type="button" class="button button-outline button-small" id="sim-pause" disabled>⏸ Pause</button>
          <button type="button" class="button button-outline button-small" id="sim-prev" disabled>◀ Prev</button>
          <button type="button" class="button button-outline button-small" id="sim-next">Next ▶</button>
          <button type="button" class="button button-outline button-small" id="sim-restart" disabled>↺ Restart</button>
        </div>
        <label class="sim-speed">
          <span>Speed</span>
          <select id="sim-speed">
            <option value="0.5" ${simState.speed === 0.5 ? 'selected' : ''}>0.5×</option>
            <option value="1" ${simState.speed === 1 ? 'selected' : ''}>1×</option>
            <option value="2" ${simState.speed === 2 ? 'selected' : ''}>2×</option>
            <option value="4" ${simState.speed === 4 ? 'selected' : ''}>4×</option>
          </select>
        </label>
      </div>
      <div class="sim-readout" id="sim-readout" ${simState.mode === 'static' ? 'hidden' : ''}></div>
    </div>` : '';

  const summary = `
    <div class="results-heading"><div><div class="eyebrow">OPTIMIZATION RESULT</div><h2>${esc(plan.jobName)}</h2><p>${esc(plan.material)} · ${fmtNumber(plan.thickness, 1)} mm · ${placedPieces} of ${totalPieces} parts placed${unplacedPieces > 0 ? ` · ${unplacedPieces} unplaced` : ''}</p></div><div class="result-heading-actions"><button class="button button-outline" id="print-plan">Print / save PDF</button><button class="button button-primary" id="save-plan" ${!plan.ok || editingHistoryPlan ? 'disabled' : ''}>Save plan & offcuts</button></div></div>
    ${plan.ok ? '' : `<div class="alert alert-error"><strong>Plan incomplete.</strong> ${esc(plan.errors.join(' '))} Add larger stock or revise the new-sheet dimensions.${unplacedList}</div>`}
    ${plan.warnings?.length ? `<div class="alert alert-warning">${plan.warnings.map(esc).join(' ')}</div>` : ''}
    <div class="result-metrics">
      <div class="result-metric highlight-metric"><span>MATERIAL UTILIZATION</span><strong>${fmtNumber(utilization, 1)}<small>%</small></strong><small>${usedStockArea > 0 ? `${fmtNumber(placedPartArea)} / ${fmtNumber(usedStockArea)} mm² stock consumed` : 'No stock consumed'}</small></div>
      <div class="result-metric"><span>PARTS PLACED</span><strong>${placedPieces} <small>/ ${totalPieces}</small></strong><small>${unplacedPieces > 0 ? `${unplacedPieces} unplaced (${fmtNumber(unplacedPartArea)} mm²)` : `All ${totalPieces} requested parts placed`}</small></div>
      <div class="result-metric"><span>REUSE-FIRST STOCK</span><strong>${plan.offcutsUsed} <small>offcut${plan.offcutsUsed === 1 ? '' : 's'}</small></strong><small>${fmtNumber(plan.reusedOffcutArea)} mm² cut from offcuts · ${plan.newSheetsRequired} new sheet${plan.newSheetsRequired === 1 ? '' : 's'} needed</small></div>
      <div class="result-metric"><span>EST. PURCHASE AVOIDED</span><strong>${priceLabel}</strong><small>${savingsNote}</small></div>
    </div>
    ${utilizationBar}
    <div class="result-section-title"><div><h3>Cutting layouts</h3><p>Each coloured rectangle is one required piece. Grey areas are remaining material.</p></div><span class="layout-tag">Guillotine layout · ${fmtNumber(plan.kerf, 1)} mm kerf allowance</span></div>
    ${simToolbar}
    <div class="layout-grid" id="layout-grid">${plan.bins.length ? plan.bins.map((bin, index) => renderBin(bin, index, {
      placementsOverride: simState.mode === 'simulation' ? (simPreview.placedByBin.get(index) || []) : null,
      showRemnants: simState.mode === 'static' || simPreview.isComplete
    })).join('') : '<div class="panel">No stock pieces could fit any of the requested parts.</div>'}</div>
    <div class="result-bottom-grid">
      <div class="panel result-detail-panel"><h3>Material &amp; reuse breakdown</h3>
        <div class="breakdown-row"><span>Requested parts</span><strong>${totalPieces} (${fmtNumber(requestedPartArea)} mm²)</strong></div>
        <div class="breakdown-row"><span>Placed parts</span><strong>${placedPieces} (${fmtNumber(placedPartArea)} mm²)</strong></div>
        ${unplacedPieces > 0 ? `<div class="breakdown-row breakdown-warn"><span>Unplaced parts</span><strong>${unplacedPieces} (${fmtNumber(unplacedPartArea)} mm²)</strong></div>` : ''}
        <div class="breakdown-row"><span>Material area consumed</span><strong>${fmtNumber(usedStockArea)} mm²</strong></div>
        <div class="breakdown-row"><span>Existing offcut stock used</span><strong>${plan.offcutsUsed} (${fmtNumber(usedOffcutStockArea)} mm²)</strong></div>
        <div class="breakdown-row"><span>New sheet material required</span><strong>${plan.newSheetsRequired} (${fmtNumber(usedNewSheetStockArea)} mm²)</strong></div>
        ${plan.existingSheetsUsed > 0 ? `<div class="breakdown-row"><span>Stocked full sheets used</span><strong>${plan.existingSheetsUsed}</strong></div>` : ''}
        <div class="breakdown-row"><span>Estimated blade kerf allowance</span><strong>${fmtNumber(plan.totalKerfAllowance)} mm²</strong></div>
        <div class="breakdown-row"><span>Estimated reusable remnant area</span><strong>${hasPolygonBins ? 'Measure after cut' : `${fmtNumber(plan.reusableArea)} mm²`}</strong></div>
        <div class="breakdown-row"><span>Estimated unusable waste</span><strong>${wasteArea !== null ? `${fmtNumber(wasteArea)} mm²` : 'Measure after cut'}</strong></div>
        <div class="breakdown-footnote">Utilization and waste figures are computed strictly from placed parts and consumed stock.${hasPolygonBins ? ' Irregular polygon remnants are excluded until measured.' : ''}</div>
      </div>
      <div class="panel result-detail-panel"><h3>Reusable offcuts created</h3>${plan.remnants.length ? `<div class="remnant-list">${plan.remnants.map(remnant => `<div class="remnant-row"><span class="remnant-icon">▱</span><div><strong>${fmtNumber(remnant.width, 1)} × ${fmtNumber(remnant.height, 1)} mm</strong><small>${esc(remnant.binName)} · ${fmtNumber(remnant.area)} mm²</small></div></div>`).join('')}</div>` : `<div class="no-remnants">${hasPolygonBins ? 'Irregular polygon remnants are not auto-estimated; measure and add them manually after cutting.' : 'No remaining rectangles meet your minimum save size. Small scraps are not added to inventory.'}</div>`}<div class="save-note">Saving this plan consumes the used stock records and adds these reusable remnants to your material bank.</div></div>
    </div>
    <div class="result-disclaimer">Important: This is a heuristic planning aid, not machine-ready CNC/G-code. Verify grain direction, clamping margins, blade path, edge defects and every measurement before cutting.</div>`;
  section.innerHTML = summary;
  $('#save-plan')?.addEventListener('click', saveCurrentPlan);
  $('#print-plan')?.addEventListener('click', () => window.print());
  if (hasBins) {
    bindSimulationControls(plan);
    updateSimulationView(plan);
  }
}

function bindSimulationControls(plan) {
  $('#sim-mode-sim')?.addEventListener('click', () => {
    simState.mode = 'simulation';
    stopSimulation();
    renderResults(plan, { preserveSimStep: true });
    persistPlannerSession();
  });
  $('#sim-mode-static')?.addEventListener('click', () => {
    simState.mode = 'static';
    stopSimulation();
    renderResults(plan, { preserveSimStep: true });
    persistPlannerSession();
  });
  $('#sim-play')?.addEventListener('click', () => startSimulationPlayback(plan));
  $('#sim-pause')?.addEventListener('click', () => {
    stopSimulation();
    updateSimulationView(plan);
    persistPlannerSession();
  });
  $('#sim-prev')?.addEventListener('click', () => {
    stopSimulation();
    simState.step = Math.max(0, simState.step - 1);
    updateSimulationView(plan);
    persistPlannerSession();
  });
  $('#sim-next')?.addEventListener('click', () => {
    stopSimulation();
    const total = getSimulationState(plan, 0).totalSteps;
    simState.step = Math.min(total, simState.step + 1);
    updateSimulationView(plan);
    persistPlannerSession();
  });
  $('#sim-restart')?.addEventListener('click', () => {
    stopSimulation();
    simState.step = 0;
    updateSimulationView(plan);
    persistPlannerSession();
  });
  $('#sim-speed')?.addEventListener('change', event => {
    simState.speed = Number(event.target.value) || 1;
    persistPlannerSession();
    if (simState.playing) {
      stopSimulation();
      startSimulationPlayback(plan);
    }
  });
  $('#sim-expand')?.addEventListener('click', () => {
    const section = $('#results-section');
    if (!section) return;
    const expanded = section.classList.toggle('sim-expanded');
    const btn = $('#sim-expand');
    if (btn) {
      btn.setAttribute('aria-pressed', String(expanded));
      btn.textContent = expanded ? '✕ Exit expand' : '⛶ Expand';
    }
    document.body.classList.toggle('sim-expanded-lock', expanded);
  });
}

function startSimulationPlayback(plan) {
  const initial = getSimulationState(plan, simState.step);
  if (initial.totalSteps === 0) return;
  if (initial.isComplete) simState.step = 0;
  stopSimulation();
  simState.playing = true;
  updateSimulationView(plan);
  const intervalMs = Math.max(180, Math.round(900 / (simState.speed || 1)));
  simState.timer = setInterval(() => {
    const stateNow = getSimulationState(plan, simState.step + 1);
    simState.step = stateNow.currentStep;
    if (stateNow.isComplete) {
      stopSimulation();
      persistPlannerSession();
    }
    updateSimulationView(plan);
  }, intervalMs);
}

function updateSimulationView(plan) {
  if (!plan || !Array.isArray(plan.bins)) return;
  const sim = getSimulationState(plan, simState.mode === 'static' ? Infinity : simState.step);
  const progressEl = $('#sim-progress');
  const readoutEl = $('#sim-readout');
  const gridEl = $('#layout-grid');

  if (progressEl) {
    if (simState.mode === 'static') {
      progressEl.textContent = `Static layout · ${sim.totalSteps} placement${sim.totalSteps === 1 ? '' : 's'}`;
    } else if (sim.totalSteps === 0) {
      progressEl.textContent = '0 placements';
    } else if (sim.isAtStart) {
      progressEl.textContent = `Ready · 0 of ${sim.totalSteps}`;
    } else if (sim.isComplete) {
      progressEl.textContent = `Complete · ${sim.totalSteps} of ${sim.totalSteps}`;
    } else {
      progressEl.textContent = `Placement ${sim.currentStep} of ${sim.totalSteps}`;
    }
  }

  if (simState.mode === 'simulation') {
    const playBtn = $('#sim-play');
    const pauseBtn = $('#sim-pause');
    const prevBtn = $('#sim-prev');
    const nextBtn = $('#sim-next');
    const restartBtn = $('#sim-restart');
    if (playBtn) playBtn.disabled = simState.playing || sim.totalSteps === 0;
    if (pauseBtn) pauseBtn.disabled = !simState.playing;
    if (prevBtn) prevBtn.disabled = sim.isAtStart || sim.totalSteps === 0;
    if (nextBtn) nextBtn.disabled = sim.isComplete || sim.totalSteps === 0;
    if (restartBtn) restartBtn.disabled = sim.isAtStart || sim.totalSteps === 0;

    if (readoutEl) {
      if (sim.totalSteps === 0) {
        readoutEl.innerHTML = `<span class="sim-empty">No successful placements in this plan (${sim.unplacedCount} unplaced part${sim.unplacedCount === 1 ? '' : 's'}).</span>`;
      } else if (sim.isComplete) {
        readoutEl.innerHTML = `<span class="sim-complete-badge">Completed layout</span> <strong>${fmtNumber(sim.utilization, 1)}%</strong> utilization · <strong>${sim.totalPlacedInPlan}</strong> placed${sim.unplacedCount > 0 ? ` · <strong>${sim.unplacedCount}</strong> unplaced` : ''}`;
      } else if (sim.activeStep) {
        const p = sim.activeStep.part;
        const label = `${p.name}${p.quantityIndex ? ` #${p.quantityIndex}` : ''}`;
        readoutEl.innerHTML = `<span class="sim-active-badge">Active</span> <strong>${esc(label)}</strong> · ${fmtNumber(p.w, 0)} × ${fmtNumber(p.h, 0)} mm${p.rotated ? ' <span class="sim-rotated-tag">Rotated 90°</span>' : ''} · on <em>${esc(sim.activeStep.binName)}</em>`;
      } else {
        readoutEl.innerHTML = `<span>Stock ready. Press <strong>Play</strong> or <strong>Next</strong> to step through ${sim.totalSteps} placement${sim.totalSteps === 1 ? '' : 's'}.</span>`;
      }
    }
  }

  if (gridEl) {
    gridEl.innerHTML = plan.bins.map((bin, index) => renderBin(bin, index, {
      placementsOverride: simState.mode === 'simulation' ? (sim.placedByBin.get(index) || []) : null,
      showRemnants: simState.mode === 'static' || sim.isComplete
    })).join('');
  }
}

function renderBin(bin, index, options = {}) {
  const width = bin.width, height = bin.height;
  const colors = ['#a8c7a0', '#8fb6c9', '#c5b18a', '#a5b8a5', '#d2b28c', '#9bb8ae', '#b5c4d1', '#c4b59a'];
  const placements = Array.isArray(options.placementsOverride) ? options.placementsOverride : bin.placements;
  const showRemnants = options.showRemnants !== false;
  const parts = placements.map((part, i) => {
    const color = colors[i % colors.length];
    const minFont = Math.max(10, Math.min(20, Math.min(part.w, part.h) / 9));
    const label = `${part.name || 'Piece'} ${part.quantityIndex ? `#${part.quantityIndex}` : ''}`.trim();
    const activeClass = part.isLatest ? ' sim-part-active sim-part-reveal' : '';
    const stroke = part.isLatest ? '#f08c28' : '#52616e';
    const strokeWidth = part.isLatest ? '4' : '2';
    return `<g class="sim-part${activeClass}"><rect x="${part.x}" y="${part.y}" width="${part.w}" height="${part.h}" fill="${color}" stroke="${stroke}" stroke-width="${strokeWidth}"/><text x="${part.x + part.w / 2}" y="${part.y + part.h / 2 - 2}" font-size="${minFont}" text-anchor="middle" dominant-baseline="middle" fill="#182536">${esc(label.length > 22 ? `${label.slice(0, 20)}…` : label)}</text><text x="${part.x + part.w / 2}" y="${part.y + part.h / 2 + minFont + 3}" font-size="${Math.max(9, minFont * .75)}" text-anchor="middle" dominant-baseline="middle" fill="#40505d">${fmtNumber(part.w, 0)} × ${fmtNumber(part.h, 0)}</text></g>`;
  }).join('');
        const activePart = placements.find(part => part.isLatest);
    const edgePath = activePart
      ? `M0 0 H${activePart.w} V${activePart.h} H0 Z`
      : '';

    const sawPass = activePart
      ? `<g class="sim-saw-pass" transform="translate(${activePart.x} ${activePart.y})">
          <path d="${edgePath}" class="sim-cut-line" fill="none"/>
          <g class="sim-saw-carriage">
            <circle cx="0" cy="0" r="13" fill="#263746" stroke="#f0a83b" stroke-width="4"/>
            <circle cx="0" cy="0" r="4" fill="#e7edf1"/>
            <path d="M-9 0 H9 M0 -9 V9 M-6 -6 L6 6 M6 -6 L-6 6"
              stroke="#dce5eb" stroke-width="2"/>
            <animateMotion path="${edgePath}" dur="3.2s" rotate="auto" fill="freeze"/>
          </g>
        </g>`
      : '';  const remnantShapes = showRemnants ? bin.remnants.map(remnant => `<rect x="${remnant.x}" y="${remnant.y}" width="${remnant.width}" height="${remnant.height}" fill="#e9edf0" stroke="#9ba9b3" stroke-width="1.5" stroke-dasharray="7 5"/>`).join('') : '';
  const typeLabel = bin.type === 'offcut' ? 'EXISTING OFFCUT' : bin.type === 'stock-sheet' ? 'STOCKED FULL SHEET' : 'NEW SHEET TO BUY';
  const stockOutline = bin.shape === 'polygon' && Array.isArray(bin.polygonPoints)
    ? `<polygon points="${bin.polygonPoints.map(point => `${point.x},${point.y}`).join(' ')}" fill="#c49a6c" stroke="#697984" stroke-width="4" stroke-linejoin="round"/>`
    : `<rect x="0" y="0" width="${width}" height="${height}" fill="#f8fafb" stroke="#697984" stroke-width="3"/>`;
  const shapeNote = bin.shape === 'polygon' ? '<span>Irregular outline · conservative fit</span>' : '';
  const binStockArea = bin.stockArea ?? (width * height);
  const binPartArea = bin.partArea ?? bin.placements.reduce((sum, p) => sum + p.w * p.h, 0);
  const binUtil = bin.utilization ?? (binStockArea > 0 ? Math.min(100, Math.max(0, Math.round((binPartArea / binStockArea) * 1000) / 10)) : 0);
  return `<article class="layout-card"><div class="layout-card-head"><div><span class="layout-index">${String(index + 1).padStart(2, '0')}</span><strong>${esc(bin.name)}</strong></div><span class="type-pill ${bin.type === 'new-sheet' ? 'type-new' : bin.type === 'offcut' ? 'type-offcut' : 'type-sheet'}">${typeLabel}</span></div><div class="svg-wrap"><svg viewBox="0 0 ${width} ${height}" role="img" aria-label="Cutting layout for ${esc(bin.name)}" preserveAspectRatio="xMidYMid meet">${stockOutline}${remnantShapes}${parts}${sawPass}</svg></div><div class="layout-card-foot"><span>${fmtNumber(width)} × ${fmtNumber(height)} mm</span><span>${bin.placements.length} piece(s) · ${fmtNumber(binUtil, 1)}% used</span>${shapeNote}</div></article>`;
}

function saveCurrentPlan() {
  if (!currentPlan?.ok || editingHistoryPlan) return;
  if (!window.confirm('Save this job, consume the used stock pieces and add reusable remnants to your material bank?')) return;
  const remnants = getReusableRemnants(currentPlan);
  const used = new Set(currentPlan.usedStockIds);
  state.inventory = state.inventory.filter(item => !used.has(item.id));
  state.inventory.unshift(...remnants);
  const historyRecord = {
    id: id(), createdAt: new Date().toISOString(),
    jobName: currentPlan.jobName, material: currentPlan.material,
    thickness: currentPlan.thickness, totalPieces: currentPlan.totalPieces,
    usedStockCount: currentPlan.usedStockCount, newSheetsRequired: currentPlan.newSheetsRequired,
    offcutsUsed: currentPlan.offcutsUsed, estimatedSavings: currentPlan.estimatedSavings,
    plan: currentPlan, input: { ...currentPlanInput, inventory: [] }
  };
  state.history.unshift(historyRecord);
  persist();
  editingHistoryPlan = true;
  renderResults(currentPlan);
  $('#save-plan')?.setAttribute('disabled', 'disabled');
  $('#save-plan')?.replaceWith(Object.assign(document.createElement('span'), { className: 'saved-indicator', textContent: '✓ Saved to history' }));
  toast(`Job saved. ${remnants.length} reusable offcut(s) added to stock.`);
}

function showHistoryPlan(index) {
  const job = state.history[index];
  if (!job?.plan) { toast('Saved layout details are unavailable for this older record.', 'error'); return; }
  switchView('planner');
  currentPlan = job.plan;
  currentPlanInput = job.input;
  editingHistoryPlan = true;
  renderResults(currentPlan);
  $('#results-section').hidden = false;
  $('#results-section').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function resetPlanner() {
  stopSimulation();
  $('#job-name').value = '';
  $('#job-material').value = '';
  $('#job-thickness').value = '';
  $('#job-kerf').value = '';
  $('#new-width').value = '';
  $('#new-height').value = '';
  $('#new-price').value = '';
  $('#min-offcut').value = '100';
  $('#parts-body').innerHTML = '';
  addPartRow();
  $('#results-section').hidden = true;
  currentPlan = null;
  currentPlanInput = null;
  editingHistoryPlan = false;
  simState.step = 0;
  simState.mode = 'simulation';
  clearPlannerSession(localStorage);
}

function downloadFile(filename, content, type) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url; anchor.download = filename; anchor.click();
  URL.revokeObjectURL(url);
}

function exportBackup() {
  const backup = { app: 'OffcutIQ', version: 1, exportedAt: new Date().toISOString(), inventory: state.inventory, history: state.history };
  downloadFile(`offcutiq-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(backup, null, 2), 'application/json');
  toast('Workspace backup downloaded.');
}

async function importBackup(event) {
  const file = event.target.files?.[0];
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    if (!data || !Array.isArray(data.inventory) || !Array.isArray(data.history)) throw new Error('Invalid backup structure');
    if (!window.confirm('Replace the current OffcutIQ workspace with the data in this backup? Export your current data first if you need it.')) return;
    state.inventory = data.inventory;
    state.history = data.history;
    persist();
    toast('Workspace backup imported.');
  } catch {
    toast('Could not import this file. Select a valid OffcutIQ JSON backup.', 'error');
  } finally {
    event.target.value = '';
  }
}

function exportHistory() {
  const rows = [['Job', 'Material', 'Thickness mm', 'Pieces', 'Existing stock used', 'Offcuts used', 'New sheets', 'Estimated purchase avoided INR', 'Date']];
  state.history.forEach(job => rows.push([job.jobName, job.material, job.thickness, job.totalPieces, job.usedStockCount, job.offcutsUsed, job.newSheetsRequired, job.estimatedSavings, job.createdAt]));
  const csv = rows.map(row => row.map(value => `"${String(value ?? '').replaceAll('"', '""')}"`).join(',')).join('\n');
  downloadFile('offcutiq-job-history.csv', csv, 'text/csv;charset=utf-8');
}

// Navigation and controls
$$('.nav-item').forEach(button => button.addEventListener('click', () => switchView(button.dataset.view)));
$$('[data-go-planner]').forEach(button => button.addEventListener('click', () => switchView('planner')));
$('#add-part').addEventListener('click', () => { addPartRow(); persistPlannerSession(); });
$('#run-optimizer').addEventListener('click', generatePlan);
$('#run-optimizer-bottom').addEventListener('click', generatePlan);
$('#clear-planner').addEventListener('click', resetPlanner);
$('#open-stock-modal').addEventListener('click', openStockModal);
$('#empty-add-stock').addEventListener('click', openStockModal);
$('#add-first-stock').addEventListener('click', () => { switchView('inventory'); openStockModal(); });
$('#go-inventory').addEventListener('click', () => switchView('inventory'));
$('#stock-form').addEventListener('submit', saveStock);
$('#stock-shape').addEventListener('change', toggleShapeEditor);
$('#shape-canvas').addEventListener('click', addShapePoint);
$('#undo-shape-point').addEventListener('click', () => { shapeDraft.pop(); drawShapeCanvas(); });
$('#clear-shape-points').addEventListener('click', () => { shapeDraft = []; drawShapeCanvas(); });
$$('.close-modal').forEach(button => button.addEventListener('click', closeStockModal));
$('#stock-modal').addEventListener('click', event => { if (event.target === $('#stock-modal')) closeStockModal(); });
$('#inventory-search').addEventListener('input', renderInventory);
$('#inventory-filter').addEventListener('change', renderInventory);
$('#export-backup').addEventListener('click', exportBackup);
$('#import-backup-trigger').addEventListener('click', () => $('#import-backup-file').click());
$('#import-backup-file').addEventListener('change', importBackup);
$('#export-history').addEventListener('click', exportHistory);

// Expose keyboard escape for modal and expanded simulation.
document.addEventListener('keydown', event => {
  if (event.key === 'Escape') {
    if (!$('#stock-modal').hidden) closeStockModal();
    const section = $('#results-section');
    if (section?.classList.contains('sim-expanded')) {
      section.classList.remove('sim-expanded');
      document.body.classList.remove('sim-expanded-lock');
      const btn = $('#sim-expand');
      if (btn) {
        btn.setAttribute('aria-pressed', 'false');
        btn.textContent = '⛶ Expand';
      }
    }
  }
});

function restorePlannerSession() {
  const session = loadPlannerSession(localStorage);
  if (!session) {
    addPartRow();
    return;
  }
  const { draft, plan, planInput, sim } = session;
  if (draft) {
    $('#job-name').value = draft.jobName;
    $('#job-material').value = draft.material;
    $('#job-thickness').value = draft.thickness;
    $('#job-kerf').value = draft.kerf;
    $('#new-width').value = draft.newSheetWidth;
    $('#new-height').value = draft.newSheetHeight;
    $('#new-price').value = draft.newSheetPrice;
    $('#min-offcut').value = draft.minOffcutSide;
    $('#parts-body').innerHTML = '';
    if (draft.parts.length > 0) {
      draft.parts.forEach(part => addPartRow(part));
    } else {
      addPartRow();
    }
  } else {
    addPartRow();
  }

  if (plan) {
    currentPlan = plan;
    currentPlanInput = planInput;
    editingHistoryPlan = false;
    simState.mode = sim.mode;
    simState.speed = sim.speed;
    simState.playing = false;
    const totalSteps = getSimulationState(plan, 0).totalSteps;
    simState.step = Math.min(sim.step, totalSteps);
    renderResults(plan, { preserveSimStep: true });
    $('#results-section').hidden = false;
  }
}

['#job-name', '#job-material', '#job-thickness', '#job-kerf', '#new-width', '#new-height', '#new-price', '#min-offcut'].forEach(selector => {
  $(selector)?.addEventListener('input', persistPlannerSession);
  $(selector)?.addEventListener('change', persistPlannerSession);
});
$('#parts-body')?.addEventListener('input', persistPlannerSession);
$('#parts-body')?.addEventListener('change', persistPlannerSession);
$('#parts-body')?.addEventListener('click', event => {
  if (event.target.closest('.row-remove')) {
    setTimeout(persistPlannerSession, 0);
  }
});

restorePlannerSession();
renderAll();
