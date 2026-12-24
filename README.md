# Acme Paints — Scheme Letter Generation Backend

> **Sanitised reference implementation.** This is a public copy of a private client project. Client, product and people names, hosts, keys and all data are replaced with made-up values; no client data, screenshots or source files are included. Git history starts fresh.


Centralized backend for creating, editing, and distributing monthly promotional scheme letters across 29+ regions for Acme Paints Paints.

---

## Tech Stack

| Concern | Choice |
|---|---|
| Framework | NestJS 11 (TypeScript) |
| Database | PostgreSQL (JSONB for block documents) |
| Query builder | Knex.js |
| Validation | class-validator + class-transformer |
| API docs | Swagger / OpenAPI (`/api/docs`) |
| Testing | Jest |
| Config | @nestjs/config + `.env` |

---

## Prerequisites

- Node.js 18+
- PostgreSQL 15+ (partial unique indexes use `NULLS NOT DISTINCT`)

---

## Setup

```bash
# 1. Install dependencies
npm install

# 2. Copy env file and fill in your DATABASE_URL
cp .env.example .env

# 3. Create the database
createdb scheme_gen

# 4. Run migrations
npm run migrate

# 5. Seed reference data (regions, products, presets)
npm run seed

# 6. Start in dev mode
npm run start:dev
```

Swagger UI is available at **http://localhost:3000/api/docs**

---

## Environment Variables

| Variable | Default | Description |
|---|---|---|
| `DATABASE_URL` | `postgresql://localhost:5432/scheme_gen` | PostgreSQL connection string |
| `PORT` | `3000` | HTTP listen port |
| `NODE_ENV` | `development` | Runtime environment |
| `REDIS_URL` | `redis://localhost:6379` | Reserved for Phase 2 job queue |
| `PDF_SERVICE_URL` | `http://localhost:3001` | Reserved for PDF microservice |

---

## NPM Scripts

```bash
npm run start:dev       # Dev server with watch
npm run start:prod      # Production (compiled dist/)
npm run build           # Compile TypeScript

npm run migrate         # Apply pending Knex migrations
npm run migrate:rollback # Roll back the last migration batch
npm run seed            # Run all seed files

npm test                # Unit tests (Jest)
npm run test:cov        # Coverage report
```

---

## Project Structure

```
src/
├── database/
│   ├── database.module.ts        # Knex provider module
│   ├── database.provider.ts      # KNEX_CONNECTION injection token
│   ├── knexfile.ts               # Knex CLI config (migrations + seeds)
│   ├── migrations/
│   │   └── 001_initial_schema.ts # All tables, indexes, triggers
│   └── seeds/
│       ├── 001_regions.ts        # 5 regions
│       ├── 002_product_master.ts # 3 types, 10 categories, 36 products
│       └── 003_master_data_presets.ts # 3 block presets
├── repositories/                 # Knex query layer (no ORM)
│   ├── master-schemes.repository.ts
│   ├── regional-schemes.repository.ts
│   ├── regional-overrides.repository.ts
│   ├── regional-snapshots.repository.ts
│   ├── delta-logs.repository.ts
│   ├── audit-logs.repository.ts
│   ├── product-master.repository.ts
│   └── repositories.module.ts
├── services/
│   ├── resolver.service.ts       # Pure 5-pass document resolver
│   ├── resolver.service.spec.ts  # 9 unit tests
│   └── delta-engine.service.ts   # Pure delta computation
├── modules/
│   ├── master-schemes/           # Clone, view, block updates + propagation
│   ├── regional-schemes/         # Overrides, resolve, delta, PDF stubs
│   └── product-master/           # Types, categories, products CRUD
├── types/
│   └── block.types.ts            # Full JSONB document type definitions
├── app.module.ts
└── main.ts
```

---

## API Endpoints

All routes are prefixed with `/api`.

### Master Schemes

| Method | Path | Description |
|---|---|---|
| `GET` | `/api/master-schemes` | List all active master schemes |
| `POST` | `/api/master-schemes` | Create a master scheme for a cycle month |
| `POST` | `/api/master-schemes/clone/:sourceId` | Clone a master scheme into a new cycle month |
| `GET` | `/api/master-schemes/:id` | Fetch master scheme by ID (includes raw blocks JSONB) |
| `DELETE` | `/api/master-schemes/:id` | Soft-deactivate a master scheme |
| `GET` | `/api/master-schemes/:id/frontend-view` | Fetch resolved editor sections. `?regionId=<uuid>` → single-region view; `?regionId=A,B,C` → multi-region filtered view (no document created) |
| `PATCH` | `/api/master-schemes/:id/frontend-blocks` | Persist the current frontend section array as master blocks |
| `POST` | `/api/master-schemes/:id/frontend-rows` | Add a row to a frontend table block |
| `PATCH` | `/api/master-schemes/:id/frontend-rows` | Update a row in a frontend table block |
| `DELETE` | `/api/master-schemes/:id/frontend-rows` | Delete a row from a frontend table block |
| `GET` | `/api/master-schemes/:id/regions` | List regional schemes created for a master scheme |
| `POST` | `/api/master-schemes/:id/regions` | Ensure regional scheme rows exist for selected regions |
| `PATCH` | `/api/master-schemes/:id/blocks/:blockId` | Apply cell changes to a draft master scheme; propagates to all non-locked regional schemes |
| `GET` | `/api/master-schemes/:id/delta/summary` | Delta items with `exceptRegions` for the frontend delta panel |
| `GET` | `/api/master-schemes/:id/delta/full` | Full delta grouped by section with scheme meta |
| `POST` | `/api/master-schemes/:id/delta/frontend` | Persist frontend Live Delta items |

### Regional Schemes

| Method | Path | Description |
|---|---|---|
| `GET` | `/api/regional-schemes/:id/resolve` | Resolve final document (5-pass); `?regionCode=UP_CENTRAL` enables region filter |
| `PATCH` | `/api/regional-schemes/:id/overrides` | Upsert override operations (CELL_CHANGED, ROW_ADDED, etc.). Invalidates cached documents. |
| `GET` | `/api/regional-schemes/:id/delta` | Latest raw delta log |
| `GET` | `/api/regional-schemes/:id/delta/summary` | Delta items (DeltaItem[]) for the frontend delta panel |
| `GET` | `/api/regional-schemes/:id/delta/full` | Full delta grouped by section with scheme meta |
| `POST` | `/api/regional-schemes/:id/generate-pdf` | Queue PDF generation; returns `{ jobId, pdfRecordId, status }` |
| `GET` | `/api/regional-schemes/:id/pdfs` | List all PDF generation records for a scheme |
| `GET` | `/api/regional-schemes/pdfs/:pdfRecordId/status` | Get current status of a PDF generation record |

### Product Master

| Method | Path | Description |
|---|---|---|
| `GET` | `/api/product-master/types` | List active product types |
| `GET` | `/api/product-master/super-categories` | List active super-categories ordered by display_order |
| `GET` | `/api/product-master/categories` | List active product categories |
| `GET` | `/api/product-master/categories/with-super` | List categories joined with their parent super-category |
| `GET` | `/api/product-master/regions` | List all active regions |
| `GET` | `/api/product-master/regions/hierarchy` | Regions enriched with parent zone |
| `GET` | `/api/product-master/categories/:categoryId/products` | List active products in a category |
| `GET` | `/api/product-master/products/sku/:sku` | Look up a product by exact SKU code |
| `GET` | `/api/product-master/products/code/:code` | List products sharing a 6-character product code (first 6 chars of SKU) |
| `POST` | `/api/product-master/types` | Create a product type |
| `POST` | `/api/product-master/categories` | Create a product category |
| `POST` | `/api/product-master/products` | Create a product (optional `sku` field) |
| `POST` | `/api/product-master/regions` | Create a zone, region, or depot |
| `PATCH` | `/api/product-master/products/:id/sku` | Set or update the SKU on an existing product |
| `PATCH` | `/api/product-master/products/:id/deactivate` | Soft-deactivate a product |

---

## Core Concepts

### Block Document Model

A scheme's content is stored as a JSONB `blocks` array on `master_schemes`. Each block has a `type` (`inbill_table`, `slab_table`, `matrix_table`, `gift_table`, `prose_note`, `campaign`, `footer`) and a typed `config` object. See [src/types/block.types.ts](src/types/block.types.ts).

### Resolver (5-pass pipeline)

`ResolverService.resolveDocument(masterBlocks, overrides, regionCode?)` is a **pure function** (zero DB calls) that applies overrides in order:

| Pass | What it does |
|---|---|
| 1 | Block-level: REMOVED (visible=false), ADDED, REORDERED, REGIONS_CHANGED |
| 2 | Row/column: ROW_REMOVED, ROW_ADDED, ROW_REGIONS_CHANGED, COL_REMOVED (syncs benefits array), COL_ADDED |
| 3 | Cell-level: CELL_CHANGED by cellId (InBill) or by rowId alone (slab benefit) |
| 4 | Source tagging — **legacy blocks** (`config.rows`): `_source` on BenefitCells (`'master' \| 'regional' \| 'master_propagated'`), `_isRegional` on added rows. **Frontend blocks** (`config.frontendSection`): `row._meta.changedCells[cellId]` set to `change_source` on every `CELL_CHANGED` override; `row._meta.isAdded = true` on `ROW_ADDED`. |
| 5 | Region filter — **only when `regionCode` is provided** |

### Cell Change Markers (`_meta`)

After `PATCH /regional-schemes/:id/overrides`, the cached regional scheme document is deleted. The next `GET /master-schemes/:id/frontend-view?regionId=X` recomputes and returns sections with `_meta` on every affected row:

```json
// Cell edited regionally
{ "id": "row-123", "values": { "col-a": "20%" },
  "_meta": { "changedCells": { "col-a": "regional" } } }

// Cell pushed down from master
{ "id": "row-456", "values": { "col-b": "10%" },
  "_meta": { "changedCells": { "col-b": "master_propagated" } } }

// Row added by region
{ "id": "row-new", "values": { "col-a": "5%" },
  "_meta": { "isAdded": true, "changeSource": "regional" } }
```

Frontend highlighting logic:
```ts
const isChanged    = (row, cellId) => !!row._meta?.changedCells?.[cellId];
const isPropagated = (row, cellId) => row._meta?.changedCells?.[cellId] === 'master_propagated';
const isAddedRow   = (row)         => row._meta?.isAdded === true;
```

### Delta Exception Framing

`DeltaItem` now includes `exceptRegions?: string[]` — the regions that keep the base (master) value when a change only applies to a subset of regions.

```json
{
  "kind": "modified",
  "label": "Value changed",
  "scope": ["MUM", "MP", "BH"],
  "exceptRegions": ["REG06-GJN", "REG12-UPE", "...all other regions"],
  "fields": [{ "field": "Value", "from": "10%", "to": "20%" }],
  "changeSource": "regional"
}
```

This means: *"10% → 20% for MUM, MP, BH; base value (10%) remains for all other regions."*

`exceptRegions` is omitted when the change applies to all regions (`scope` is empty or includes `'ALL'`).

### Multi-Region View

`GET /master-schemes/:id/frontend-view?regionId=A,B,C` returns a filtered view across multiple regions without creating regional scheme documents:

```json
{
  "scope": "multi-region",
  "regionIds": ["uuid-a", "uuid-b"],
  "regionCodes": ["MUM", "MP"],
  "sections": [ ... ]
}
```

Tables/rows visible to **any** of the selected regions are included. Single-region behavior (`?regionId=<single-uuid>`) is unchanged.

### Override Precedence

Master propagation uses `change_source = 'master_propagated'`. The upsert SQL includes `WHERE regional_overrides.change_source <> 'regional'`, so regional overrides are **never overwritten** by master changes.

### Snapshots & Delta

`regional_snapshots` is **write-once**. Delta is always computed against `snapshot.resolved_blocks`, never against live master or a previous month. Delta logs accumulate in `delta_logs`.

### Audit Log

`audit_logs` is **append-only** — no update or delete anywhere in the codebase.

---

## Seeded Reference Data

| Table | Rows | Contents |
|---|---|---|
| `regions` | 5 | UP Central, Maharashtra, Karnataka, Rajasthan, Gujarat |
| `product_types` | 3 | Interior, Exterior, — |
| `product_categories` | 10 | Luxury / Premium / Economy Emulsions, Designer Finish, Exterior Textures, Enamels, Undercoats, Distempers, Wood Finishes, Waterproofing |
| `products` | 36 | One Pure Legend, Calista Ever Stay, Style Color Fresh, … |
| `master_data` | 3 | `preset-inbill-emulsions`, `preset-inbill-enamels`, `preset-luxury-slab` |

---

## Database Schema Highlights

- `master_schemes.blocks` — JSONB with GIN index
- `regional_overrides` — partial unique indexes (`NULLS NOT DISTINCT`) for conflict-free upserts; `ON DELETE CASCADE` from regional scheme
- `regional_snapshots` — unique per scheme, write-once
- `set_updated_at()` trigger on `master_schemes` and `regional_schemes`
- `letter_sequences` — generates human-readable letter numbers per cycle/region
- `products.sku` — unique, nullable; `products.product_code` — generated column `LEFT(sku, 6)`, auto-indexed
