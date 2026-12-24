# Acme Paints Scheme Letter — Delta Logic: Technical Perspective

## Architecture Overview

The delta system is composed of four tightly coupled but independently testable layers:

```
┌─────────────────────────────────────────────────────────────────────┐
│                         API Layer                                   │
│  PATCH /regional-schemes/:id/overrides                              │
│  GET   /regional-schemes/:id/delta/summary                          │
└───────────────────┬─────────────────────────────────────────────────┘
                    │
┌───────────────────▼─────────────────────────────────────────────────┐
│               Regional Schemes Service                              │
│  upsertOverrides()  →  getDeltaSummary()                            │
└───────────┬─────────────────────────────────────────────────────────┘
            │
     ┌──────▼──────────────────────────────────────────────────┐
     │         DeltaEngineService                              │
     │  computeDelta(resolvedBlocks, snapshotBlocks)           │
     │  → ChangeRecord[]                                       │
     └──────┬──────────────────────────────────────────────────┘
            │
     ┌──────▼──────────────────────────────────────────────────┐
     │         DeltaTransformerService                         │
     │  transform(changes, overrides, allRegions)              │
     │  → DeltaItem[]  (with scope / exceptRegions framing)    │
     └──────┬──────────────────────────────────────────────────┘
            │
     ┌──────▼──────────────────────────────────────────────────┐
     │         DeltaLogsRepository                             │
     │  create()  /  findLatestByScheme()  /  findHistory()   │
     │  Write-once append log in PostgreSQL JSONB              │
     └─────────────────────────────────────────────────────────┘
```

---

## Data Models

### `regional_snapshots` (write-once)

Created once when the regional scheme is first instantiated. Never updated.

```sql
CREATE TABLE regional_snapshots (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  regional_scheme_id  UUID UNIQUE NOT NULL REFERENCES regional_schemes(id),
  resolved_blocks     JSONB NOT NULL,   -- master blocks at creation time
  frozen_at           TIMESTAMPTZ NOT NULL DEFAULT now()
);
```

### `regional_overrides`

Stores the sparse diff between the snapshot and the current regional state. One row per override operation.

```sql
CREATE TABLE regional_overrides (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  regional_scheme_id   UUID NOT NULL REFERENCES regional_schemes(id) ON DELETE CASCADE,
  override_type        TEXT NOT NULL,   -- CELL_CHANGED | ROW_ADDED | ROW_REMOVED |
                                        -- BLOCK_ADDED | BLOCK_REMOVED | BLOCK_REORDERED |
                                        -- COL_ADDED | COL_REMOVED |
                                        -- BLOCK_REGIONS_CHANGED | ROW_REGIONS_CHANGED
  block_id             UUID NOT NULL,
  row_id               UUID,
  col_id               UUID,
  cell_id              UUID,
  prev_value           JSONB,
  curr_value           JSONB,
  change_source        TEXT NOT NULL DEFAULT 'regional',  -- 'regional' | 'master_propagated'
  changed_by           TEXT,
  updated_at           TIMESTAMPTZ DEFAULT now()
);

-- NULLS NOT DISTINCT ensures upsert works when row_id/cell_id are NULL
CREATE UNIQUE INDEX idx_ro_cell_upsert
  ON regional_overrides (regional_scheme_id, block_id, row_id, cell_id) NULLS NOT DISTINCT
  WHERE override_type = 'CELL_CHANGED';

CREATE UNIQUE INDEX idx_ro_block_regions_upsert
  ON regional_overrides (regional_scheme_id, block_id) NULLS NOT DISTINCT
  WHERE override_type = 'BLOCK_REGIONS_CHANGED';
```

### `delta_logs` (append-only)

Every save operation appends a new row. Historical entries are never modified.

```sql
CREATE TABLE delta_logs (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  scheme_id           UUID NOT NULL,
  scheme_type         TEXT NOT NULL,   -- 'master' | 'regional'
  snapshot_id         UUID,
  master_scheme_id    UUID,
  regional_scheme_id  UUID,
  changes             JSONB NOT NULL,  -- serialised ChangeRecord[]
  source              TEXT,            -- 'engine' | 'frontend'
  computed_at         TIMESTAMPTZ DEFAULT now()
);
```

---

## The Override Upsert (Master-Propagation Safety)

When HQ edits a master block, regional overrides are upserted with:

```sql
INSERT INTO regional_overrides (regional_scheme_id, block_id, cell_id, curr_value, change_source, ...)
VALUES (...)
ON CONFLICT (regional_scheme_id, block_id, row_id, cell_id)
  WHERE override_type = 'CELL_CHANGED'
DO UPDATE
  SET curr_value = EXCLUDED.curr_value,
      change_source = EXCLUDED.change_source
  WHERE regional_overrides.change_source <> 'regional';
  -- ↑ Regional overrides win. Master propagation cannot overwrite them.
```

This single `WHERE` clause on the `DO UPDATE` is the entire safeguard that prevents HQ edits from clobbering regional customisations.

---

## DeltaEngineService — `computeDelta()`

**File:** `src/services/delta-engine.service.ts`

Takes two block arrays — `resolvedBlocks` (current state) and `snapshotBlocks` (frozen baseline) — and returns `ChangeRecord[]`.

### Comparison Logic

```
For each block in snapshot:
  If block missing from resolvedBlocks → BLOCK_REMOVED
  If block has different applicableRegions → REGIONS_CHANGED
  
  For each column in snapshot block:
    If column missing in resolved → COL_REMOVED

  For each column in resolved block:
    If column not in snapshot → COL_ADDED

  For each row in snapshot block:
    If row missing from resolved → ROW_REMOVED
    If row has different applicableRegions → ROW_REGIONS_CHANGED
    
    For each cell in snapshot row:
      If cell value differs from resolved → CELL_CHANGED
        Computes FieldChangeDiff[] for human-readable before/after

For each block in resolvedBlocks:
  If block not in snapshot → BLOCK_ADDED
  
  For each row:
    If row not in snapshot → ROW_ADDED
```

### `ChangeRecord` Type

```typescript
interface ChangeRecord {
  changeType:   'CELL_CHANGED' | 'ROW_ADDED' | 'ROW_REMOVED' |
                'BLOCK_ADDED' | 'BLOCK_REMOVED' |
                'COL_ADDED' | 'COL_REMOVED' |
                'REGIONS_CHANGED' | 'ROW_REGIONS_CHANGED'
  blockId:      string
  blockTitle:   string
  rowId?:       string
  colId?:       string
  cellId?:      string
  prev:         any
  curr:         any
  changeSource: 'regional' | 'master_propagated'
  fields?:      FieldChangeDiff[]   // pre-computed human-readable diffs
  label?:       string
  scope?:       string[]            // regions where this change applies
}
```

### Frontend Section Delta

Blocks that use `config.frontendSection` (newer block format) are handled by a parallel method:

```typescript
computeFrontendSectionDelta(
  blockId: string,
  blockTitle: string,
  curr: any,       // current frontendSection config
  snap: any        // snapshot frontendSection config
): ChangeRecord[]
```

It recursively walks the `blocks[]` tree inside `frontendSection.config.blocks` and produces the same `ChangeRecord[]` format.

---

## DeltaTransformerService — `transform()`

**File:** `src/services/delta-transformer.service.ts`

Converts raw `ChangeRecord[]` into user-facing `DeltaItem[]`, handling:
- Attribution (who changed it, when)
- Scope framing (which regions)
- Exception framing (all regions except N)

### Exception Framing Algorithm

```typescript
transform(changes, overrides, isUnsaved = false, allRegions = []) {
  const items: DeltaItem[] = []

  for (const change of changes) {
    const affectedRegions = change.scope ?? ['ALL']
    const isAllRegions    = affectedRegions.includes('ALL')

    let scope        = isAllRegions ? allRegions : affectedRegions
    let exceptRegions: string[] | undefined

    // If change applies to most regions, invert to exception framing
    if (!isAllRegions && allRegions.length > 0) {
      const notAffected = allRegions.filter(r => !affectedRegions.includes(r))
      if (notAffected.length < affectedRegions.length) {
        // Fewer to list as exceptions than as inclusions
        scope         = allRegions
        exceptRegions = notAffected
      }
    }

    // Attribution from matching override row
    const override = overrides.find(ov =>
      ov.block_id  === change.blockId &&
      ov.row_id    === change.rowId &&
      ov.cell_id   === change.cellId
    )

    items.push({
      kind:         mapKind(change.changeType),   // 'added' | 'removed' | 'modified'
      label:        change.label ?? defaultLabel(change.changeType),
      scope,
      exceptRegions,
      fields:       change.fields,
      sectionTitle: change.blockTitle,
      changedBy:    override?.changed_by ?? 'maker',
      changedAt:    override?.updated_at ?? new Date().toISOString(),
      changeSource: change.changeSource,
      isUnsaved,
    })
  }

  return items
}
```

---

## ResolverService — 5-Pass Document Resolution

**File:** `src/services/resolver.service.ts`

Pure function — **zero database calls**. Takes master blocks + array of overrides + optional `regionCode`, returns fully resolved `Block[]`.

```typescript
resolveDocument(
  masterBlocks: Block[],
  overrides:    RegionalOverride[],
  regionCode?:  string
): Block[]
```

### Pass 1: Block-Level Overrides

```typescript
for (const ov of overrides.filter(o => BLOCK_LEVEL_TYPES.includes(o.override_type))) {
  switch (ov.override_type) {
    case 'BLOCK_REMOVED':
      block.visible = false              // hide, never splice — preserves index integrity

    case 'BLOCK_ADDED':
      blocks.push(ov.curr_value)

    case 'BLOCK_REORDERED':
      const order = ov.curr_value.order  // string[] of blockIds
      blocks.sort((a, b) => order.indexOf(a.blockId) - order.indexOf(b.blockId))

    case 'BLOCK_REGIONS_CHANGED':
      block.applicableRegions = ov.curr_value.applicableRegions
  }
}
```

### Pass 2: Row and Column Overrides (per visible block)

```typescript
case 'ROW_REMOVED':
  config.rows = config.rows.filter(r => r.rowId !== ov.row_id)

case 'ROW_ADDED':
  config.rows.push(ov.curr_value)

case 'ROW_REGIONS_CHANGED':
  row.applicableRegions = ov.curr_value.applicableRegions

case 'COL_REMOVED':
  const colIndex = config.productColumns.findIndex(c => c.colId === ov.col_id)
  config.productColumns.splice(colIndex, 1)
  // Sync benefits array in all rows
  for (const row of config.rows) {
    row.benefits.splice(colIndex, 1)
  }

case 'COL_ADDED':
  config.productColumns.push(ov.curr_value.column)
  for (const row of config.rows) {
    row.benefits.push(ov.curr_value.defaultBenefit)
  }
```

### Pass 3: Cell-Level Overrides

```typescript
case 'CELL_CHANGED':
  if (ov.cell_id) {
    // InBill: sparse cell update
    const cell = row.cells.find(c => c.cellId === ov.cell_id)
    Object.assign(cell, ov.curr_value)
  } else {
    // Slab or matrix: row-level benefit
    Object.assign(row.benefit ?? row, ov.curr_value)
  }
```

### Pass 4: Source Tagging (for UI highlighting)

**Legacy blocks** (`config.rows`):
- BenefitCell: `cell._source = ov.change_source`  (`'regional'` | `'master_propagated'`)
- ROW_ADDED rows: `row._isRegional = true`

**Frontend blocks** (`config.frontendSection`):
- CELL_CHANGED: `row._meta.changedCells[cellId] = ov.change_source`
- ROW_ADDED: `row._meta.isAdded = true`
- ROW_REMOVED: `row._meta.isRemoved = true`

### Pass 5: Region Filter (only when `regionCode` is provided)

```typescript
if (regionCode) {
  for (const block of blocks) {
    const blockRegions = block.applicableRegions ?? ['ALL']
    if (!blockRegions.includes('ALL') && !blockRegions.includes(regionCode)) {
      block.visible = false
      continue
    }
    if (config.rows) {
      config.rows = config.rows.filter(row => {
        const rr = row.applicableRegions ?? ['ALL']
        return rr.includes('ALL') || rr.includes(regionCode)
      })
    }
  }
}
```

Pass 5 is skipped entirely when rendering the master editor view (no `regionCode`), so the editor shows all regions with source tags.

---

## The Full Override Save Flow

```
PATCH /api/regional-schemes/:id/overrides
  │
  ├── 1. Load regional scheme + snapshot
  │
  ├── 2. Upsert each operation into regional_overrides
  │        (change_source = 'regional', skips rows where change_source = 'regional' on conflict)
  │
  ├── 3. Load ALL overrides for this regional scheme
  │
  ├── 4. Load master blocks
  │
  ├── 5. ResolverService.resolveDocument(masterBlocks, allOverrides)
  │        (no regionCode → all-region view for delta computation)
  │
  ├── 6. DeltaEngineService.computeDelta(resolvedBlocks, snapshot.resolved_blocks)
  │        → ChangeRecord[]
  │
  ├── 7. DeltaLogsRepository.create({ schemeId, schemeType: 'regional', changes })
  │        (append-only, never update)
  │
  └── 8. Invalidate cached regional document
```

---

## The Delta Summary Read Flow

```
GET /api/regional-schemes/:id/delta/summary
  │
  ├── 1. Load latest delta log for this scheme (findLatestByScheme)
  │        → raw ChangeRecord[]
  │
  ├── 2. Load regional overrides (for attribution: changed_by, updated_at)
  │
  ├── 3. Load all region codes for the master scheme's geography_scope
  │
  ├── 4. DeltaTransformerService.transform(changes, overrides, false, allRegions)
  │        → DeltaItem[]  (with scope / exceptRegions framing)
  │
  └── 5. Return { items, totalChanges, lastComputedAt, snapshotFrozenAt }
```

---

## Master Propagation Flow

```
PATCH /api/master-schemes/:id/blocks/:blockId
  │
  ├── 1. Update master_schemes.blocks JSONB in-place
  │
  ├── 2. For each regional scheme of this master:
  │       Upsert into regional_overrides
  │         change_source = 'master_propagated'
  │         WHERE change_source <> 'regional'   ← safety guard
  │
  ├── 3. Invalidate all cached regional documents for this master
  │
  └── 4. Write audit_log entry { action: 'MASTER_BLOCK_UPDATED', ... }
```

---

## Block JSONB Type System

All block content is stored as JSONB. The type system is defined in `src/types/block.types.ts`.

### Block Discriminated Union

```typescript
type Block =
  | IntroBlock
  | InBillTableBlock
  | SlabTableBlock
  | MatrixTableBlock
  | GiftTableBlock
  | ProseNoteBlock
  | CampaignBlock
  | FooterBlock

interface BaseBlock {
  blockId:            string       // UUID
  type:               BlockType
  title:              string
  visible:            boolean
  applicableRegions:  ['ALL'] | string[]
  dateRange?:         { from: string; to: string }
  source:             'master' | 'regional'
  lastUpdatedAt:      string       // ISO timestamp
  config:             BlockConfig
}
```

### InBill Table Config (most complex)

```typescript
interface InBillConfig {
  columns: string[]
  rows: InBillRow[]
  notes?: string[]
}

interface InBillRow {
  rowId:              string
  applicableRegions:  ['ALL'] | string[]
  cells:              InBillCell[]
  _isRegional?:       boolean    // set by resolver Pass 4
}

type InBillCell =
  | { cellId: string; type: 'benefit'; value: string; benefitType: string; unit?: string; _source?: string }
  | { cellId: string; type: 'product_ref'; productId: string; value: string }
  | { cellId: string; type: 'category_ref'; categoryId: string; value: string }
  | { cellId: string; type: 'text'; value: string }
```

### Frontend Section Config (newer block format)

```typescript
interface FrontendSectionConfig {
  blocks: FrontendBlock[]   // recursive tree
}

interface FrontendBlock {
  id:       string
  type:     'header' | 'horizontal-row' | 'table' | 'text' | ...
  values?:  Record<string, any>   // cellId → value
  rows?:    FrontendRow[]
  _meta?:   RowMeta
}

interface RowMeta {
  changedCells: Record<string, 'regional' | 'master_propagated'>
  isAdded?:     boolean
  isRemoved?:   boolean
}
```

---

## GIN Index on Blocks JSONB

To support efficient querying into the nested block structure without scanning all rows:

```sql
CREATE INDEX idx_ms_blocks_gin ON master_schemes USING GIN (blocks);
```

This enables queries like "find all master schemes containing a block with applicableRegions including 'MUM'" at the database level.

---

## Partial Unique Indexes with NULLS NOT DISTINCT

PostgreSQL 15+ feature critical for the override upsert pattern. When `row_id` or `cell_id` are NULL (e.g., for a block-level BLOCK_REGIONS_CHANGED override), standard unique indexes would treat every NULL as distinct, breaking upsert semantics. `NULLS NOT DISTINCT` forces NULL = NULL for uniqueness purposes.

```sql
-- Without NULLS NOT DISTINCT, two rows with NULL cell_id would not conflict
-- and every save would insert a duplicate instead of updating
CREATE UNIQUE INDEX idx_ro_cell_upsert
  ON regional_overrides (regional_scheme_id, block_id, row_id, cell_id) NULLS NOT DISTINCT
  WHERE override_type = 'CELL_CHANGED';
```

---

## Key Invariants

1. **Snapshots are immutable.** `regional_snapshots` and `master_snapshots` are insert-only. No service method updates them after creation.

2. **Delta logs are append-only.** `DeltaLogsRepository` has no `update()` or `delete()` method. Every save appends a new log entry.

3. **Regional overrides survive master propagation.** The `WHERE change_source <> 'regional'` clause on the upsert `DO UPDATE` makes this a database-enforced guarantee, not just application logic.

4. **Resolver is a pure function.** `ResolverService.resolveDocument()` makes zero database calls. This makes it deterministic and independently testable (`resolver.service.spec.ts` has 9 unit tests covering all pass combinations).

5. **Delta is always computed against the frozen snapshot, not the previous save.** This means idempotent re-saves produce the same delta, and the delta is meaningful regardless of how many intermediate edits happened.

---

## File Reference

| File | Role |
|---|---|
| [src/services/delta-engine.service.ts](src/services/delta-engine.service.ts) | Computes `ChangeRecord[]` from two block arrays |
| [src/services/delta-transformer.service.ts](src/services/delta-transformer.service.ts) | Transforms `ChangeRecord[]` to `DeltaItem[]` with scope/except framing |
| [src/services/resolver.service.ts](src/services/resolver.service.ts) | 5-pass pure resolver: applies overrides to master blocks |
| [src/services/resolver.service.spec.ts](src/services/resolver.service.spec.ts) | 9 unit tests for resolver |
| [src/repositories/delta-logs.repository.ts](src/repositories/delta-logs.repository.ts) | Append-only delta log persistence |
| [src/repositories/regional-overrides.repository.ts](src/repositories/regional-overrides.repository.ts) | Override upsert with master-propagation safety |
| [src/repositories/regional-snapshots.repository.ts](src/repositories/regional-snapshots.repository.ts) | Write-once snapshot storage |
| [src/modules/master-schemes/master-schemes.service.ts](src/modules/master-schemes/master-schemes.service.ts) | Master propagation, frontend delta persistence |
| [src/modules/regional-schemes/regional-schemes.service.ts](src/modules/regional-schemes/regional-schemes.service.ts) | Override save flow, delta summary read flow |
| [src/modules/master-schemes/dto/save-frontend-delta.dto.ts](src/modules/master-schemes/dto/save-frontend-delta.dto.ts) | DTO for persisting frontend-computed deltas |
| [src/types/block.types.ts](src/types/block.types.ts) | Full JSONB block type definitions |
| [src/database/migrations/005_delta_log_references.ts](src/database/migrations/005_delta_log_references.ts) | Adds master/regional FK columns to delta_logs |
| [src/database/migrations/001_initial_schema.ts](src/database/migrations/001_initial_schema.ts) | Core schema: all tables, triggers, GIN index |
