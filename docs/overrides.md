# Override System — How Regional Changes Work

> Everything that happens from the moment a Regional Manager edits a value to the moment the resolved document is produced.

---

## 1 — The Big Picture

The national template (master scheme) is **never modified** by regional edits.
Every change a region makes is stored separately as an **override row**, then layered on top of the master blocks at read time by the Resolver.

```
master_schemes.blocks  (frozen national template)
        │
        │   +   regional_overrides  (every edit ever made by/to this region)
        │
        ▼
   ResolverService.resolveDocument()
        │
        ▼
   Resolved blocks  (what the region actually sees / what goes into the PDF)
```

---

## 2 — The `regional_overrides` Table

One row = one change operation on one element (block / row / cell).

```sql
regional_overrides
─────────────────────────────────────────────────────────────────
id                  UUID        PK
regional_scheme_id  UUID        FK → regional_schemes.id
override_type       TEXT        what kind of change (see Section 3)
block_id            UUID        which block this targets
row_id              UUID        which row  (NULL for block-level ops)
cell_id             UUID        which cell (NULL for row/block-level ops)
prev_value          JSONB       value before the change (audit trail)
curr_value          JSONB       new value to apply
change_source       TEXT        'regional' | 'master_propagated' | 'master_forced'
changed_by          TEXT        username / actor
changed_at          TIMESTAMPTZ when the change was made
created_at          TIMESTAMPTZ
updated_at          TIMESTAMPTZ (auto-updated by trigger)
```

### Key Constraint

There is a **partial unique index** on `(regional_scheme_id, block_id, row_id, cell_id) WHERE override_type = 'CELL_CHANGED'`.

This means for any given cell, only **one** `CELL_CHANGED` row exists per regional scheme — re-editing the same cell does an UPDATE, not a second INSERT.

---

## 3 — Override Types

| override_type | Targets | What it Does |
|---|---|---|
| `CELL_CHANGED` | block + row + cell | Replaces a cell's value (e.g. in-bill %, slab benefit) |
| `ROW_ADDED` | block + row | Injects a new row into a block's rows array |
| `ROW_REMOVED` | block + row | Removes a row from a block |
| `ROW_REGIONS_CHANGED` | block + row | Updates which regions a row is visible to |
| `BLOCK_ADDED` | block | Adds an entirely new block to the document |
| `BLOCK_REMOVED` | block | Hides a block (`visible = false`) |
| `BLOCK_REORDERED` | block | Changes the display order of blocks |
| `BLOCK_REGIONS_CHANGED` | block | Updates which regions a block is visible to |
| `COL_ADDED` | block | Adds a product column to a matrix block |
| `COL_REMOVED` | block | Removes a product column from a matrix block |

---

## 4 — Making a Change: The API Call

**Endpoint:** `PATCH /regional-schemes/:id/overrides`

**Request body:**
```json
{
  "changedBy": "ravi.sharma",
  "operations": [
    {
      "operation": "CELL_CHANGED",
      "blockId":   "b1a2c3d4-...",
      "rowId":     "r9e8f7a6-...",
      "cellId":    "c5d4e3f2-...",
      "prevValue": { "value": "3%", "type": "benefit" },
      "currValue": { "value": "4%", "type": "benefit" }
    }
  ]
}
```

You can send **multiple operations in one call** (a batch). All operations in one request share the same `changedBy` actor.

---

## 5 — What Happens Inside the API

```
PATCH /regional-schemes/:id/overrides
        │
        ▼
1. Validate regional scheme exists
        │
        ▼
2. Open Knex transaction
   For each operation in the batch:
     CELL_CHANGED        → upsertCellChange()
     ROW_ADDED/REMOVED   → insertRowOverride()
     BLOCK_*             → insertBlockOverride()
     BLOCK/ROW_REGIONS_CHANGED → upsertRegionApplicability()
   Commit transaction
        │
        ▼
3. Reload master blocks + all overrides for this scheme
        │
        ▼
4. Run ResolverService → get resolved blocks (full document, no region filter)
        │
        ▼
5. If a regional_snapshot exists:
     DeltaEngineService.computeDelta(resolved, snapshot)
     INSERT delta_logs row
        │
        ▼
6. INSERT audit_logs  action='OVERRIDES_SAVED'
        │
        ▼
7. Return { resolvedBlocks, delta }
```

---

## 6 — How `CELL_CHANGED` is Stored (UPSERT Logic)

```sql
INSERT INTO regional_overrides (... override_type = 'CELL_CHANGED' ...)
ON CONFLICT (regional_scheme_id, block_id, row_id, cell_id)
  WHERE override_type = 'CELL_CHANGED'
DO UPDATE SET
  curr_value    = EXCLUDED.curr_value,
  change_source = EXCLUDED.change_source,
  changed_by    = EXCLUDED.changed_by,
  changed_at    = EXCLUDED.changed_at,
  updated_at    = now()
WHERE regional_overrides.change_source <> 'master_forced'
```

**The critical line:** `WHERE regional_overrides.change_source <> 'master_forced'`

If an admin has force-locked a cell, the `DO UPDATE` clause silently does nothing — the regional user's edit is discarded at the database level without throwing an error.

### Example DB Row (after a regional edit)

```
id                  = a1b2c3d4-e5f6-...
regional_scheme_id  = 9f8e7d6c-...
override_type       = CELL_CHANGED
block_id            = b1a2c3d4-...
row_id              = r9e8f7a6-...
cell_id             = c5d4e3f2-...
prev_value          = {"value": "3%", "type": "benefit"}
curr_value          = {"value": "4%", "type": "benefit"}
change_source       = regional
changed_by          = ravi.sharma
changed_at          = 2026-04-30T10:22:00Z
```

---

## 7 — `change_source` Values

| Value | Who Sets It | Can Be Overwritten? |
|---|---|---|
| `regional` | Regional Manager via `PATCH /overrides` | Yes — by another regional edit (upsert replaces it) |
| `master_propagated` | Master propagation job (pushed from HO) | Yes — regional user can override it |
| `master_forced` | Admin via `masterForceOverride()` | **No** — protected at DB level by the `WHERE change_source <> 'master_forced'` guard |

---

## 8 — Admin Force Override

When an admin needs to lock a cell for a specific region:

**Endpoint:** (internal service call via `RegionalOverridesRepository.masterForceOverride()`)

```
masterForceOverride() — atomic transaction:
  Step 1: DELETE regional_overrides
            WHERE regional_scheme_id = ?
              AND block_id = ?
              AND row_id   = ?
              AND cell_id  = ?
              AND change_source = 'regional'        ← only removes regional edits

  Step 2: INSERT regional_overrides
            change_source = 'master_forced'         ← locked
```

The DELETE + INSERT happen in **one transaction** — there is no window where the cell is temporarily unset.

After this, if the regional user re-edits the same cell, the UPSERT's `WHERE change_source <> 'master_forced'` guard prevents the update, leaving the forced value intact.

---

## 9 — How Overrides Are Applied: The 5-Pass Resolver

`GET /regional-schemes/:id/resolve` triggers `ResolverService.resolveDocument()`.

```
Inputs:
  masterBlocks  — deep copy of master_schemes.blocks JSONB
  overrides     — all regional_overrides rows, sorted by updated_at ASC
  regionCode    — optional; enables Pass 5 region filter

Pass 1 — Block-level
  BLOCK_REMOVED / BLOCK_HIDDEN  → set block.visible = false
  BLOCK_ADDED                   → push new block into array
  BLOCK_REORDERED               → sort blocks by order array
  BLOCK_REGIONS_CHANGED         → update block.applicableRegions

Pass 2 — Row / Column level  (only on visible blocks)
  ROW_REMOVED         → filter row out of config.rows
  ROW_ADDED           → push new row into config.rows
  ROW_REGIONS_CHANGED → update row.applicableRegions
  COL_REMOVED         → remove column + strip from all row.benefits
  COL_ADDED           → add column + extend all row.benefits

Pass 3 — Cell level
  CELL_CHANGED → find the row → find the cell → Object.assign(cell, curr_value)
               → for slab rows (no cellId): Object.assign(row, curr_value)

Pass 4 — Source tagging
  LEGACY blocks (config.rows — InBill / Slab / Matrix):
    Every benefit cell / slab row starts tagged as _source = 'master'
    Then CELL_CHANGED overrides re-tag their cells:
      _source = change_source  ('regional' | 'master_forced' | 'master_propagated')
    ROW_ADDED rows get _isRegional = true

  FRONTEND blocks (config.frontendSection — new editor format):
    CELL_CHANGED overrides write _meta.changedCells[cellId] = change_source on the row
    ROW_ADDED overrides write _meta = { isAdded: true, changeSource } on the row
    No _source on individual cells — use _meta for all highlighting logic

Pass 5 — Region applicability filter  (only if regionCode provided)
  Hides blocks where applicableRegions does not include this region or 'ALL'
  Hides rows  where applicableRegions does not include this region or 'ALL'
```

---

## 10 — Worked Example: Regional Manager Changes In-Bill %

**Scenario:** Maharashtra Regional Manager changes Luxury Emulsions in-bill from 3% to 4%.

### Step 1 — API Call
```
PATCH /regional-schemes/9f8e7d6c-.../overrides
{
  "changedBy": "ravi.sharma",
  "operations": [{
    "operation": "CELL_CHANGED",
    "blockId":   "inbill-block-uuid",
    "rowId":     "luxury-emulsions-row-uuid",
    "cellId":    "inbill-percent-cell-uuid",
    "prevValue": { "value": "3%", "type": "benefit" },
    "currValue": { "value": "4%", "type": "benefit" }
  }]
}
```

### Step 2 — DB State After Save
```
regional_overrides:
  override_type  = CELL_CHANGED
  block_id       = inbill-block-uuid
  row_id         = luxury-emulsions-row-uuid
  cell_id        = inbill-percent-cell-uuid
  prev_value     = {"value": "3%", "type": "benefit"}
  curr_value     = {"value": "4%", "type": "benefit"}
  change_source  = regional
  changed_by     = ravi.sharma
```

**Master blocks are untouched. All other regions still see 3%.**

### Step 3 — When the Document is Resolved
Pass 3 finds this override and patches the in-memory copy:
```
master block (in-memory copy):
  row: Luxury Emulsions
    cell: inbill-percent-cell-uuid
      value: "3%" → "4%"   ← patched
      _source: "regional"  ← tagged in Pass 4
```

### Step 4 — Delta Log
```
delta_logs:
  scheme_id   = 9f8e7d6c-...
  scheme_type = regional
  changes     = [{
    type:       "CELL_CHANGED",
    blockId:    "inbill-block-uuid",
    rowId:      "luxury-emulsions-row-uuid",
    cellId:     "inbill-percent-cell-uuid",
    prevValue:  {"value": "3%"},
    currValue:  {"value": "4%"},
    changedBy:  "ravi.sharma",
    changedAt:  "2026-04-30T10:22:00Z"
  }]
```

---

## 11 — Re-editing the Same Cell

Because of the partial unique index, editing the same cell a second time does an UPDATE:

```
Before:  curr_value = {"value": "4%"}   change_source = regional
Edit 2:  curr_value = {"value": "5%"}   change_source = regional

Result:  one row, curr_value = {"value": "5%"}
         prev_value is preserved from the first edit (original master value)
```

The `prev_value` always holds the **first recorded value** — the original master value — so the audit trail always shows what changed versus the national baseline.

---

## 12 — What the Frontend Receives

### Legacy blocks (InBill / Slab / Matrix — `config.rows`)

`GET /regional-schemes/:id/resolve?regionCode=REG08-MHS`

Returns the full resolved blocks array. Every benefit cell that was overridden has `_source` set:

```json
{
  "blockId": "inbill-block-uuid",
  "blockType": "inbill_table",
  "config": {
    "rows": [
      {
        "rowId": "luxury-emulsions-row-uuid",
        "label": "Luxury Emulsions",
        "cells": [
          {
            "cellId": "inbill-percent-cell-uuid",
            "type": "benefit",
            "value": "4%",
            "_source": "regional"
          }
        ]
      }
    ]
  }
}
```

`_source` values on cells:
| Value | Meaning |
|---|---|
| `master` | National value, no override |
| `regional` | Changed by this region's manager |
| `master_forced` | Locked by admin, shown as read-only |
| `master_propagated` | Pushed down from HO |

---

### Frontend blocks (`config.frontendSection` — new editor format)

`GET /master-schemes/:id/frontend-view?regionId=REG08-MHS`

Returns resolved sections. Changed cells and added rows are marked via `_meta` on each row:

```json
{
  "id": "row-luxury-uuid",
  "values": { "col-inbill": "4%" },
  "_meta": {
    "changedCells": {
      "col-inbill": "regional"
    }
  }
}
```

```json
{
  "id": "row-new-uuid",
  "values": { "col-inbill": "5%" },
  "_meta": {
    "isAdded": true,
    "changeSource": "regional"
  }
}
```

Frontend highlighting logic:
```ts
const isChanged      = (row, cellId) => !!row._meta?.changedCells?.[cellId];
const isPropagated   = (row, cellId) => row._meta?.changedCells?.[cellId] === 'master_propagated';
const isAddedRow     = (row)         => row._meta?.isAdded === true;
```

**When is `_meta` fresh?** `PATCH /regional-schemes/:id/overrides` deletes the cached regional scheme document (lines 163–164 in `regional-schemes.service.ts`) before returning. The next `frontend-view` call recomputes the document with `_meta` injected by the resolver.

---

## 13 — Delta Exception Framing

`GET /master-schemes/:id/delta/summary` and `GET /master-schemes/:id/delta/full` return `DeltaItem[]`.

When a change only applies to a **subset** of regions, the response includes `exceptRegions` — the regions that keep the base value:

```json
{
  "kind": "modified",
  "label": "Value changed",
  "sectionTitle": "In-Bill — Emulsions",
  "scope": ["MUM", "MP", "BH"],
  "exceptRegions": ["REG06-GJN", "REG12-UPE", "REG26-DEL", "..."],
  "fields": [{ "field": "Value", "from": "10%", "to": "20%" }],
  "changedBy": "ravi.sharma",
  "changeSource": "regional"
}
```

Reading this: *"10% → 20% for MUM, MP, BH. The base value (10%) is unchanged for all other regions."*

`exceptRegions` is omitted when `scope` is empty or includes `'ALL'` (change applies everywhere).

---

## 14 — Multi-Region View

`GET /master-schemes/:id/frontend-view?regionId=A,B,C`

Comma-separate multiple region UUIDs or codes. The backend:
1. Resolves each to a region record
2. Filters blocks where `applicableRegions` overlaps **any** of the provided codes (or `'ALL'`)
3. Filters rows within those blocks by the same union
4. Returns filtered sections **without** creating a regional scheme document

Response shape:
```json
{
  "scope": "multi-region",
  "regionIds": ["uuid-a", "uuid-b", "uuid-c"],
  "regionCodes": ["MUM", "MP", "BH"],
  "sections": [ ... ]
}
```

Single-region behavior (`?regionId=<single-value>`) is unchanged — returns the full regional scheme document with `_meta` markers.

---

## 15 — Summary Table: What Gets Written Where

| Action | Table Written | Method |
|---|---|---|
| Regional user edits a cell | `regional_overrides` (UPSERT) | `upsertCellChange()` |
| Regional user adds/removes a row | `regional_overrides` (INSERT) | `insertRowOverride()` |
| Regional user adds/removes a block | `regional_overrides` (INSERT) | `insertBlockOverride()` |
| Regional user changes region scope | `regional_overrides` (UPSERT) | `upsertRegionApplicability()` |
| Admin force-locks a cell | `regional_overrides` (DELETE + INSERT in txn) | `masterForceOverride()` |
| After any override save | `delta_logs` | `DeltaEngineService` |
| After any override save | `audit_logs` action=`OVERRIDES_SAVED` | `AuditLogsRepository` |
| PDF generated successfully | `regional_snapshots` (frozen resolved blocks) | Bull PDF worker |
