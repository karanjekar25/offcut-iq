# OffcutIQ — Hackathon pitch

## One-line explanation
OffcutIQ helps small sheet-material workshops use the offcuts they already own before purchasing new sheets for the next order.

## Problem statement
Small furniture, plywood, acrylic and sheet-fabrication workshops often keep leftover rectangular and oddly shaped pieces informally. When a new order arrives, workers may not know which leftovers are available or whether they can fit the required parts. Useful material can remain forgotten while new sheets are purchased.

## Proposed solution
OffcutIQ is a reuse-first material bank and cutting planner. A workshop records the material, thickness and dimensions of its full sheets and offcuts. Rectangular pieces are entered by dimensions; simple irregular offcuts can be drawn by clicking their outline corners. For a new job, the workshop enters the required rectangular parts. OffcutIQ checks matching offcuts first, then stocked full sheets, then new sheets. It produces a visual cutting layout and records qualifying rectangular remnants for future jobs.

## What is different in this prototype
The product links three steps into one workflow:
1. Searchable dimensions of existing offcuts.
2. Reuse-first cutting allocation for a new order.
3. Carry-forward of reusable remnants into the next job's inventory.

The project does not claim that rectangle nesting is a new invention. Its focus is a simple closed-loop reuse workflow for small workshops that may not have integrated scrap inventory tools.

## Core logic
- Match material name and thickness before stock can be reused.
- Expand each part's dimensions by the entered saw kerf allowance.
- Sort requested pieces from larger area to smaller area.
- Use a deterministic best-area-fit guillotine-splitting heuristic.
- Allocate from offcuts first, stocked full sheets second and new sheets last.
- Keep only free rectangular remnants above the user's minimum side length. Polygon remnants must be remeasured and redrawn after physical cutting.
- Compare new-sheet purchases with a new-sheet-only baseline to estimate avoided purchase cost.

## Demo flow
1. Add the workshop's measured offcuts and full sheets to the Material bank.
2. If an offcut is irregular, choose the irregular outline editor and draw its corners. Create a cutting job and enter the required part sizes and quantities.
3. Set the actual sheet size, kerf and new-sheet price.
4. Generate the plan and inspect the cutting layouts.
5. Save the job so used stock is consumed and reusable remnants are recorded.
6. Start another job and show how the newly recorded remnants are considered.

Use real measurements from a workshop or a clearly identified set of measurements collected for testing. The application starts with an empty material bank and contains no seeded inventory records.

## Technology
- HTML, CSS and modern JavaScript modules.
- Deterministic client-side cutting heuristic.
- Browser localStorage for the current device's workshop data.
- Node.js built-in test runner for automated algorithm tests.

## Important limitations
The current prototype is a local single-device application. It supports rectangular parts on rectangular stock and simple user-drawn polygon stock outlines for one material/thickness per job. Polygon placement uses a conservative grid search, not a full irregular nesting solver; it may miss valid placements. Polygon leftovers are not automatically decomposed after cutting and must be measured and redrawn. The cutting layout is a planning aid, not certified CNC/G-code. Operators must verify grain direction, defects, clamps, edge margins, machine constraints and measurements before cutting.

## 45-second pitch
"Small workshops often have useful plywood, acrylic or sheet-metal offcuts lying around, but those leftovers are hard to find and match to the next customer order. OffcutIQ gives the workshop a digital material bank, including a simple outline editor for irregular offcuts. When a new job arrives, the workshop enters the required part sizes. OffcutIQ checks existing offcuts first, creates a visual cutting plan, and records reusable rectangular remnants for the next job. It helps make leftover material searchable and turns reuse into part of the normal cutting workflow."
