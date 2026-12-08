# OffcutIQ
### Material Reuse & Cutting Intelligence for Small Workshops

**Remember leftovers. Reuse intelligently. Waste less.**

[![Live Demo](https://img.shields.io/badge/Live-Demo-orange)](https://offcut-iq.vercel.app/)
[![GitHub](https://img.shields.io/badge/GitHub-Repository-black?logo=github)](https://github.com/buildwithatharva/OffCutIQ)

**Live application:** https://offcut-iq.vercel.app/  
**Source code:** https://github.com/buildwithatharva/OffCutIQ

---

## 1. The problem

When workshops cut sheet materials such as plywood, MDF, acrylic or sheet metal, usable pieces are often left behind. These offcuts may be stored without clear labels, measurements or records.

When another order arrives, workers may not know which leftovers are available or whether a piece is suitable for the new job. A workshop can end up purchasing fresh material while usable stock remains overlooked.

The challenge is not only how to cut a new sheet efficiently. It is also how to keep track of the material that remains after each job and make it available for future work.

For small workshops, better visibility of existing stock can support better purchasing decisions, reduce avoidable material use and make day-to-day planning more organised.

## 2. The solution: OffcutIQ

**OffcutIQ is a browser-based material management and cutting-planning tool that helps workshops track their available sheet stock, prioritise suitable offcuts and plan cutting jobs visually.**

It connects three stages of the workshop process:

1. **Record what is available** — maintain a digital inventory of full sheets and leftover pieces.
2. **Plan what is needed** — enter a job and check compatible existing stock before relying on new sheets.
3. **Carry leftovers forward** — save a completed job and record qualifying remnants for possible use in future jobs.

The central idea is simple:

> **Before buying more material, check what is already available. Before treating a leftover as waste, check whether it can be used again.**

## 3. Key features

### Digital Material Bank
- Add, search, filter and remove stock records.
- Record material type, thickness, dimensions and stock category.
- Track both full sheets and offcuts.
- Add simple irregular stock pieces by drawing their polygon outline.
- Keep different materials and thicknesses separate.

### Reuse-first cutting planner
- Create jobs with multiple rectangular components and quantities.
- Set material, thickness, kerf and standard new-sheet dimensions.
- Allow rotation for individual parts where appropriate.
- Check compatible existing offcuts first, then stored full sheets, before recommending new sheets.
- Prevent incompatible materials or thicknesses from being mixed in a job.

### Visual cutting layouts
- View how requested parts are placed on each selected stock piece.
- Review the layouts before taking a plan to the workshop floor.
- View rectangular parts placed within supported irregular stock outlines.

### Step-by-step cutting simulation
- Play, pause, restart and move through the placement sequence.
- Use previous and next controls to inspect individual placement steps.
- Adjust simulation speed.
- Switch between static layout and simulation views.

### Remnant tracking and job history
- Save a completed plan.
- Update inventory by consuming stock used in the saved job.
- Add qualifying rectangular remnants back to the Material Bank.
- Review previously saved jobs in Job History.
- Print or save a plan as PDF.

### Workspace backup and session continuity
- Export and import a JSON workspace backup.
- Keep inventory and saved job records in the current browser.
- Restore the active planner session after a page refresh using browser storage.

### Planning insights
- View material-use and cutting-plan information.
- Estimate how many new sheets may be avoided compared with a new-sheet-only baseline.
- Estimate avoided purchase cost when a new-sheet price is entered.

*These figures are planning estimates based on the entered inventory, dimensions and price. They are not verified financial savings or a guarantee of reduced waste.*

## 4. How it works

```text
Add full sheets and offcuts to the Material Bank
                     |
                     v
        Create a job and enter components
                     |
                     v
     Match material and thickness requirements
                     |
                     v
       Check existing offcuts first
                     |
                     v
       Check stored full sheets next
                     |
                     v
   Recommend new sheets if existing stock is
                 insufficient
                     |
                     v
       Generate visual cutting layouts
                     |
                     v
       Review the plan and simulation
                     |
                     v
           Complete the physical job
                     |
                     v
      Save the job and record remnants
                     |
                     v
       Make usable remnants available
              for future planning
```

### Typical workflow

1. Open **Material Bank** and enter the stock physically available in the workshop. Measure dimensions carefully and select the correct material and thickness.
2. For an irregular offcut, use the outline tool to draw its usable boundary.
3. Open **Cutting Planner** and enter the job name, material, thickness, kerf and required components.
4. Enter the dimensions of a standard new sheet and its price if a cost estimate is required.
5. Generate the plan and inspect each cutting layout, stock selection and warning.
6. Use the simulation to review the placement sequence.
7. Verify the plan independently before physical cutting.
8. After completing the job, save the plan and qualifying offcuts.
9. Review the updated inventory and use the saved remnants as candidates for later jobs.

## 5. Planning logic and algorithm

OffcutIQ uses a **reuse-first allocation strategy**:

1. It filters available stock by matching material and thickness.
2. It checks compatible offcuts before stored full sheets.
3. It considers new sheets when the existing compatible stock cannot accommodate the remaining parts.
4. It accounts for the entered blade kerf when calculating placement dimensions.
5. It considers rotation only when rotation is enabled for a part.

For rectangular stock, the planner uses a deterministic guillotine-style placement heuristic. Requested parts are ordered by area, and the planner selects a suitable available area and splits the remaining space into rectangular sections.

For irregular stock, the application supports simple user-drawn polygon outlines and uses a conservative grid-search fit check to test rectangular part placement.

This approach is intended to provide a practical visual planning aid. It is **not a guaranteed globally optimal nesting algorithm**. Another algorithm may find a layout with fewer sheets or less unused area.

## 6. Technology

- **HTML** — application structure.
- **CSS** — interface styling and responsive presentation.
- **JavaScript (ES modules)** — inventory, planning, validation and simulation logic.
- **Browser `localStorage`** — local workspace and planner-session persistence.
- **Node.js built-in test runner** — automated tests.

The application is designed as a lightweight static web app and does not require a backend service or user account.

## 7. Run locally

### Requirements
- A modern web browser.
- Node.js for running the automated tests.
- Python or a static file server for serving the application locally.

### Start the application

1. Clone or download this repository.
2. Open a terminal in the project folder.
3. Start a local server.

Using Python:

```bash
python -m http.server 8000
```

Or using a static server such as `serve`:

```bash
npx serve .
```

4. Open the local address shown by the server. With Python, visit:

```text
http://localhost:8000
```

Use a local server instead of opening `index.html` directly with `file://`, because browsers may restrict JavaScript modules when a page is opened directly from the file system.

### Run automated tests

```bash
npm test
```

The test command uses Node.js's built-in test runner. The suite covers areas such as invalid inputs, reuse-first allocation, material and thickness matching, rotation, oversized parts, remnant generation, polygon validation and placement checks, as well as planner and simulation behaviour.

## 8. Data storage and privacy

- Workspace data is stored in the browser's `localStorage` on the current device.
- The current prototype does not upload workshop inventory or job data to a remote application server.
- There is no account-based access, multi-device synchronisation or shared team workspace.
- Clearing browser site data may remove locally stored records.
- Use the JSON export feature to create a backup and store it somewhere safe.

## 9. Current scope and limitations

OffcutIQ is a working prototype. It is intended to support planning and material visibility, not to replace workshop measurement, operator judgement or machine-specific safety checks.

Current limitations include:

- Stock dimensions and material details must be entered manually.
- The planner handles one material and one thickness per job.
- Requested components are rectangular.
- Irregular stock support is limited to simple, user-drawn polygon outlines.
- Polygon placement uses a conservative grid search and may miss placements that another nesting method could find.
- Irregular leftover shapes are not automatically reconstructed after cutting. The remaining piece must be physically measured and redrawn before it is added to inventory.
- The rectangular-stock heuristic is not guaranteed to produce an optimal layout.
- The planner does not model every workshop condition, such as grain direction, material defects, clamps, edge trimming, saw access or machine-specific cutting restrictions.
- Plans are not CNC/G-code and are not certified machine-ready instructions.
- Cost and avoided-sheet figures are estimates based on user-entered values, not audited savings.

**Always verify material measurements, usable boundaries, defects, grain direction, cutting clearances and machine requirements before production. A qualified operator must review every plan.**

## 10. Intended users and use cases

OffcutIQ is designed with small workshops in mind, particularly businesses that regularly cut sheet materials for:

- Furniture and cabinet making.
- Modular interiors and storage units.
- Plywood and MDF fabrication.
- Acrylic and plastic sheet work.
- Other sheet-based fabrication workflows, where the material and cutting requirements are compatible with the current planner.

The prototype focuses on helping users answer two practical questions:

- **What usable material do we already have?**
- **Can any of it be used for the job we need to complete?**

## 11. Why OffcutIQ matters

A leftover piece may look insignificant after one job. But when usable pieces are repeatedly unrecorded or overlooked, workshops lose the opportunity to use material they have already paid for.

OffcutIQ aims to make those pieces visible and searchable, bring reuse into the cutting-planning process, and help workshops make more informed decisions before purchasing additional stock.

It is a practical step towards more organised material management and more resource-conscious workshop operations.

## 12. Project links

- **Live application:** https://offcut-iq.vercel.app/
- **GitHub repository:** https://github.com/buildwithatharva/OffCutIQ

---

**OffcutIQ — Remember leftovers. Reuse intelligently. Waste less.**
