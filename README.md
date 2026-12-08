# OffcutIQ — Material Reuse & Cutting Planner

OffcutIQ is a lightweight browser-based planning tool for small workshops that cut sheet materials such as plywood, MDF, acrylic and sheet metal. It plans rectangular parts on rectangular stock and supports simple drawn polygon outlines for irregular stock pieces.

**Core idea:** check existing offcuts first, then already-stocked full sheets, and recommend buying new sheets only when current stock cannot fit the required parts.

## What works in this prototype

- Add, search, filter and remove actual workshop stock records (offcuts and full sheets).
- Create a job with multiple rectangular part sizes, quantities and optional rotation.
- Record rectangular stock or draw a simple irregular polygon outline (for example, an L-shaped offcut) by clicking its corners.
- Validate polygon outlines so self-crossing shapes and points outside the bounding box are rejected.
- Match stock by material name and thickness; unlike materials are never mixed.
- Generate a reuse-first cutting layout using a deterministic guillotine heuristic for rectangular stock and a conservative grid-search fit check for polygon stock.
- Include a blade-kerf allowance in placement dimensions.
- Show each used stock sheet as a visual cutting layout.
- Estimate how many new sheets are avoided against a new-sheet-only baseline.
- Identify leftover rectangles above a configurable minimum side length when rectangular stock is used.
- Show polygon outlines and the rectangular parts placed inside them on the cutting map.
- Save a job, consume the stock pieces used by that job, and add calculated rectangular remnants to inventory.
- Review saved plans in job history, print/save a plan as PDF, and export/import a JSON workspace backup.
- Store records in the current browser using `localStorage`. No account or external API is required.

## Run locally

Requirements: a modern browser and Node.js (only needed to run the automated tests).

1. Extract the project folder.
2. Open a terminal in the `OffcutIQ` folder.
3. Start a static web server:

   ```bash
   npx serve .
   ```

   Or use Python:

   ```bash
   python -m http.server 8000
   ```

4. Open the local URL printed by the server (for Python, `http://localhost:8000`).

Do not open `index.html` directly with `file://`; the browser may block JavaScript modules. Use a local server.

## Automated tests

```bash
npm test
```

The tests cover invalid input, reuse-first allocation, material/thickness matching, rotation, oversized parts, offcut generation, polygon validation, self-crossing outline rejection and placements inside/away from concave polygon notches.

## First-use workflow

1. Open **Material bank** and add the sheets and offcuts physically available in the workshop. Enter the measured width, height, material and thickness accurately. For an irregular piece, choose **Irregular outline**, click its corners in order on the drawing grid and save. The width and height fields are the outline's bounding box; draw within that box.
2. Open **Cutting planner** and enter a job name, material, thickness, kerf and each required piece's dimensions and quantity.
3. Enter the standard new-sheet dimensions. Add its price to estimate avoided purchase cost; without a price, the planner still calculates a layout but does not show a currency estimate.
4. Generate the plan. Review every cutting map and warning.
5. Before production, independently verify measurements, grain direction, defects, edge margins, clamps and machine-specific constraints.
6. After the job is completed, choose **Save plan & offcuts**. Used stock records are consumed and qualifying rectangular remnants are added to the material bank. For a polygon-shaped stock piece, physically measure and redraw the actual remaining outline before adding it back; polygon remnant decomposition is not automatic in this version.
7. Export a workspace backup regularly. Data is stored in the current browser on the current device.

## Algorithm and assumptions

OffcutIQ expands each requested part by the entered kerf allowance, sorts pieces from larger area to smaller area, and places them using a best-area-fit guillotine split. It searches matching offcuts before matching stored full sheets and newly purchased sheets. Rotation is considered only for parts whose rotate option is enabled.

This is a practical heuristic. It is **not** guaranteed to find the globally optimal layout, and it may fail to find a layout that another nesting algorithm could find. The layout is a planning aid, not CNC/G-code and not a substitute for a qualified operator's review. The simple two-rectangle guillotine split is intended to produce non-overlapping rectangular remnants; it does not model saw access, clamps, grain direction, defects, edge trim, blade entry/exit, cutting sequence certification or machine-specific restrictions.

All dimensions must use the same unit. The interface is labelled in millimetres. Material names and thicknesses must match to be considered compatible. The current version cuts rectangular parts from rectangular stock and from simple, user-drawn polygon stock outlines. Polygon placement uses a conservative grid search and is not a full irregular-nesting solver; it may miss valid placements. It rejects self-crossing outlines and checks that part edges remain inside the polygon, but does not model polygon holes, curved boundaries, automatic decomposition of irregular leftover fragments, or precise machine-specific toolpaths. Defects can only be excluded by drawing the usable boundary around them. It also does not perform shared-kerf optimisation, multi-stage cutting constraints, or nesting across different materials/thicknesses in one job.

Estimated purchase avoided is calculated by comparing the number of new sheets in the generated plan with a simple new-sheet-only plan, multiplied by the entered new-sheet price. It is a scenario estimate, not a verified accounting saving or a quote.

## Data and privacy

The app runs in the browser and saves its workspace in `localStorage`. It does not upload workshop data to a server. Clearing browser site data can remove the workspace, so use the JSON backup feature.

## Deployment

This is a static site and can be deployed to GitHub Pages, Netlify or Vercel without a backend. Publish the contents of this folder as the site root. For a public hackathon submission, make sure the deployed link is reachable in a private/incognito browser session.

## Hackathon positioning

**Problem:** Smaller workshops may track leftover sheet material informally, making reusable offcuts hard to find when the next order arrives.

**Solution:** A reuse-first material bank plus a cutting planner that makes existing rectangular and simple irregular stock searchable and produces a visual layout for a new job.

**Primary user:** A small furniture, plywood, acrylic or sheet-fabrication workshop.

**Differentiation to demonstrate:** not just arranging cuts on a fresh sheet, but checking measured offcuts already in the workshop, including simple irregular outlines, and carrying calculated rectangular remnants forward into the next job. Polygon remnants must be remeasured and redrawn after physical cutting.

## Current limitations

- Single-device/local-browser storage; there is no multi-user sync or authentication.
- Stock records are manually entered; no barcode, camera measurement or ERP integration yet.
- Only one material and one thickness are planned per job.
- The heuristic may use more sheets or produce more waste than a commercial optimiser.
- Irregular stock support is limited to simple polygons and rectangular requested parts; the polygon grid search may miss some possible fits.
- Irregular remnant shapes are not automatically reconstructed after a cut; users must measure and redraw the actual leftover.
- The app does not certify a cut plan as safe or machine-ready.
