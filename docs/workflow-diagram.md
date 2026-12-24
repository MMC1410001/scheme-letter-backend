# Acme Scheme Letter — System Workflow & Data Flow

---

## Diagram 1 — Complete Table Relationship Map

```mermaid
erDiagram
    scheme_cycles {
        uuid id PK
        text cycle_month UK
        int month
        int year
        date start_date
        date end_date
        text status
    }

    master_schemes {
        uuid id PK
        uuid cycle_id FK
        text cycle_month
        text letter_number UK
        text status
        uuid snapshot_id FK
        jsonb blocks
        text created_by
        boolean active
    }

    master_snapshots {
        uuid id PK
        uuid master_scheme_id FK
        jsonb blocks
        timestamptz frozen_at
    }

    regional_schemes {
        uuid id PK
        uuid master_scheme_id FK
        uuid region_id FK
        text letter_number UK
        text status
        uuid snapshot_id FK
    }

    regional_overrides {
        uuid id PK
        uuid regional_scheme_id FK
        text override_type
        uuid block_id
        uuid row_id
        uuid cell_id
        jsonb prev_value
        jsonb curr_value
        text change_source
        text changed_by
    }

    regional_snapshots {
        uuid id PK
        uuid regional_scheme_id FK
        jsonb resolved_blocks
        timestamptz frozen_at
    }

    generated_pdfs {
        uuid id PK
        uuid regional_scheme_id FK
        text letter_number
        text status
        text file_path
        text s3_key
        text generated_by
        timestamptz generated_at
    }

    delta_logs {
        uuid id PK
        uuid scheme_id
        text scheme_type
        uuid snapshot_id
        jsonb changes
    }

    audit_logs {
        uuid id PK
        uuid scheme_id
        text action
        text actor_name
        jsonb payload
    }

    regions {
        uuid id PK
        uuid parent_id FK
        text code UK
        text name
        text level
    }

    super_categories {
        uuid id PK
        text name UK
        int display_order
    }

    product_categories {
        uuid id PK
        uuid super_cat_id FK
        text name UK
    }

    products {
        uuid id PK
        uuid category_id FK
        text name
        text sku UK
        text product_code "GENERATED LEFT(sku,6)"
    }

    block_definitions {
        uuid id PK
        text block_type UK
        text label
        jsonb schema_config
        boolean is_system
        boolean active
    }

    letter_sequences {
        uuid id PK
        text cycle_month
        uuid region_id FK
        int sequence
    }

    scheme_cycles        ||--o{ master_schemes        : "cycle_id"
    master_schemes       ||--o| master_snapshots      : "snapshot_id"
    master_schemes       ||--o{ regional_schemes      : "master_scheme_id"
    regional_schemes     ||--o{ regional_overrides    : "regional_scheme_id"
    regional_schemes     ||--o| regional_snapshots    : "regional_scheme_id"
    regional_schemes     ||--o{ generated_pdfs        : "regional_scheme_id"
    regional_schemes     ||--o{ delta_logs            : "scheme_id"
    regions              ||--o{ regions               : "parent_id (zone→region→depot)"
    super_categories     ||--o{ product_categories    : "super_cat_id"
    product_categories   ||--o{ products              : "category_id"
    regions              ||--o{ regional_schemes      : "region_id"
```

---

## Diagram 2 — Full Lifecycle Flowchart

```mermaid
flowchart TD
    subgraph SEED["🌱 One-time Seed Data"]
        S1[zones\n5 rows]
        S2[states\n6 rows]
        S3[super_categories\n8 rows]
        S4[product_categories\n10 rows linked]
        S5[block_definitions\n9 rows is_system=true]
        S6[regions\nstate_id linked]
        S1 --> S2 --> S6
        S3 --> S4
    end

    subgraph PHASE0["Phase 0 · Admin Creates Cycle"]
        P0A["POST /scheme-cycles\nINSERT scheme_cycles\nstatus='draft'"]
    end

    subgraph PHASE1["Phase 1 · Master Scheme"]
        P1A["POST /master-schemes\nINSERT letter_sequences seq++\nINSERT master_schemes status='draft'\nINSERT master_snapshots blocks=current\nUPDATE master_schemes snapshot_id\nUPDATE master_schemes cycle_id\nINSERT audit_logs MASTER_CREATED"]
        P1B["PATCH /master-schemes/:id/frontend-blocks\nUPDATE master_schemes blocks=new_blocks\nCompute delta vs snapshot\nINSERT delta_logs"]
        P1C["POST /master-schemes/:id/publish\nUPDATE master_schemes status='published'\nFOR EACH region:\n  INSERT letter_sequences seq++\n  INSERT regional_schemes status='draft'\nINSERT audit_logs MASTER_PUBLISHED"]
    end

    subgraph PHASE2["Phase 2 · Regional Editing"]
        P2A["GET /regional-schemes/:id/resolve\nResolverService 5 passes:\n1. Block-level overrides\n2. Row add/remove\n3. Col add/remove\n4. Cell changes + source tagging\n5. Region filter\n→ returns resolved blocks"]
        P2B["PATCH /regional-schemes/:id/overrides\nUPSERT regional_overrides\n  change_source='regional'\nResolve document\nDelta vs regional_snapshot\nINSERT delta_logs\nINSERT audit_logs OVERRIDES_SAVED"]
        P2C["Master forces a cell\nmasterForceOverride TXN:\n  DELETE regional_overrides\n    WHERE change_source='regional'\n  INSERT regional_overrides\n    change_source='master_forced'"]
    end

    subgraph PHASE3["Phase 3 · PDF Generation"]
        P3A["POST /regional-schemes/:id/generate-pdf\nINSERT generated_pdfs status='pending'\nEnqueue Bull job\nINSERT audit_logs PDF_GENERATION_QUEUED\nReturn pdfRecordId"]
        P3B["Bull Worker executes:\nUPDATE generated_pdfs status='processing'\nPuppeteer → PDF file\nUPDATE generated_pdfs\n  status='success'\n  file_path / s3_key\n  generated_at=now()\nINSERT regional_snapshots resolved_blocks\nUPDATE regional_schemes\n  snapshot_id / status='locked'"]
        P3C{All regionals\nlocked + PDF success?}
        P3D["INSERT master_snapshots blocks\nUPDATE master_schemes snapshot_id\nUPDATE scheme_cycles status='finalised'"]
        P3E["Wait for remaining\nregional PDFs"]
    end

    subgraph PHASE4["Phase 4 · Cycle Finalisation"]
        P4A["POST /scheme-cycles/:id/finalise\nisFinalisable check:\n  ALL regional_schemes.status='locked'\n  ALL regional_schemes.snapshot_id ≠ null"]
        P4B["master.snapshot_id IS NULL?\nINSERT master_snapshots\nUPDATE master_schemes snapshot_id"]
        P4C["UPDATE scheme_cycles\n  status='finalised'"]
    end

    SEED -.->|"geography + products\nlookups at runtime"| PHASE1
    S5 -.->|"block schema\nread by editor + renderer"| PHASE2

    PHASE0 --> PHASE1
    P0A --> P1A
    P1A --> P1B
    P1B --> P1C
    P1C --> PHASE2
    P2A --> P2B
    P2B --> P2C
    P2C --> PHASE3
    P3A --> P3B
    P3B --> P3C
    P3C -->|Yes| P3D
    P3C -->|No| P3E
    P3D --> PHASE4
    P4A --> P4B --> P4C
```

---

## Diagram 3 — Resolver Internals

What happens on every `GET /regional-schemes/:id/resolve`.

```mermaid
flowchart LR
    subgraph INPUT
        MB[master_schemes.blocks\nJSONB array]
        OV[regional_overrides rows\nordered by updated_at ASC]
        RC[regionCode param\noptional]
    end

    subgraph RESOLVER["ResolverService.resolveDocument()"]
        P1["Pass 1 — Block-level\nBLOCK_REMOVED → remove block\nBLOCK_ADDED → insert block\nBLOCK_REORDERED → reorder"]
        P2["Pass 2 — Row-level\nROW_ADDED → inject row\nROW_REMOVED → remove row"]
        P3["Pass 3 — Column-level\nCOL_ADDED / COL_REMOVED"]
        P4["Pass 4 — Source tagging\nLEGACY blocks (config.rows):\n  CELL_CHANGED → replace cell value\n  _source tagged on cells:\n    'regional' | 'master_forced' | 'master_propagated'\n  ROW_ADDED → row._isRegional = true\nFRONTEND blocks (config.frontendSection):\n  CELL_CHANGED → row._meta.changedCells[cellId] = change_source\n  ROW_ADDED → row._meta = { isAdded: true, changeSource }"]
        P5["Pass 5 — Region filter\nOnly if regionCode provided\nHide blocks/rows where\napplicableRegions ≠ ALL\nand does not include regionCode"]
    end

    subgraph OUTPUT
        RB[Resolved blocks array\nready for editor / PDF renderer]
    end

    MB --> P1
    OV --> P1
    P1 --> P2 --> P3 --> P4
    RC --> P5
    P4 --> P5 --> RB
```

---

## Diagram 4 — Delta Engine

What happens after every `PATCH /regional-schemes/:id/overrides`.

```mermaid
flowchart TD
    subgraph TRIGGER["After overrides are upserted"]
        T1[All overrides applied\nDocument resolved\nresolved_blocks in memory]
    end

    subgraph DELTA["DeltaEngineService.computeDelta()"]
        D1["Load regional_snapshots\nresolved_blocks — frozen baseline"]
        D2["Compare resolved vs snapshot\nblock by block, row by row, cell by cell"]
        D3["ChangeRecord[] output:\n  type: CELL_CHANGED | ROW_ADDED etc.\n  blockId, rowId, cellId\n  prevValue, currValue\n  changedBy, changedAt"]
    end

    subgraph PERSIST
        DL["INSERT delta_logs\n  scheme_id, scheme_type\n  snapshot_id\n  changes JSONB\n  computed_at"]
        AL["INSERT audit_logs\n  action='OVERRIDES_SAVED'\n  payload={operationCount}"]
    end

    subgraph API_RESPONSE
        R["GET /delta/summary\nDeltaTransformerService\nChangeRecord[] → DeltaItem[]\nUser-readable: 'Benefit changed\nfrom 3% to 5%'\nscope: regions change applies to\nexceptRegions: regions keeping base value\nGrouped by section"]
    end

    T1 --> D1 --> D2 --> D3
    D3 --> DL
    D3 --> AL
    DL --> R
```

---

## Diagram 5 — PDF Job State Machine

```mermaid
stateDiagram-v2
    [*] --> pending : POST /generate-pdf\nINSERT generated_pdfs

    pending --> processing : Bull worker picks up job\nUPDATE status='processing'

    processing --> success : Puppeteer finishes\nUPDATE file_path / s3_key\nUPDATE generated_at\nINSERT regional_snapshots\nUPDATE regional_schemes.status='locked'

    processing --> failed : Any error thrown\nUPDATE error_message

    success --> [*] : Worker checks:\nALL regionals success?\n→ finalise cycle

    failed --> [*] : Frontend reads\nGET /pdfs/:id/status\nUser can retry
```

---

## Diagram 6 — What Inserts Into Each Table and When

| Table | Trigger | Key Columns Written |
|---|---|---|
| `scheme_cycles` | `POST /scheme-cycles` | `cycle_month`, `month`, `year`, `start_date`, `end_date`, `status='draft'` |
| `letter_sequences` | Master creation (region_id=NULL), then per-region on publish | `cycle_month`, `region_id`, `sequence` (auto-incremented) |
| `master_schemes` | `POST /master-schemes` | `cycle_month`, `letter_number`, `blocks=[]`, `cycle_id`, `snapshot_id` |
| `master_snapshots` | Same transaction as master creation; again at cycle finalise if missing | `master_scheme_id`, `blocks` (frozen copy) |
| `regional_schemes` | On master publish — one row per region in geography scope | `master_scheme_id`, `region_id`, `letter_number`, `status='draft'` |
| `regional_overrides` | `PATCH /regional-schemes/:id/overrides` — upserted per cell / block / row | `override_type`, `block_id`, `row_id`, `cell_id`, `change_source`, `prev_value`, `curr_value` |
| `regional_snapshots` | Bull PDF worker on success | `regional_scheme_id`, `resolved_blocks` (full resolved JSONB) |
| `generated_pdfs` | `POST /regional-schemes/:id/generate-pdf` | `regional_scheme_id`, `letter_number`, `status='pending'`, `generated_by` |
| `delta_logs` | After every override save | `scheme_id`, `scheme_type`, `snapshot_id`, `changes` JSONB array |
| `audit_logs` | After every significant action | `scheme_id`, `scheme_type`, `action`, `actor_name`, `payload` |
| `zones` | Seed `004a` | `code`, `name` — 5 rows |
| `states` | Seed `004a` (after zones) | `code`, `name`, `zone_id` — 6 rows |
| `regions.state_id` | Seed `004a` UPDATE on existing rows | Links 6 existing region rows to states |
| `super_categories` | Seed `004b` | `name`, `display_order` — 8 rows |
| `product_categories.super_cat_id` | Seed `004b` UPDATE on existing rows | Links 10 existing category rows |
| `block_definitions` | Seed `004c` | `block_type`, `label`, `schema_config`, `is_system=true` — 9 rows |

---

## Diagram 7 — Geographic Hierarchy

```
regions (level='zone')     regions (level='region')          regions (level='depot')
──────────────────────     ─────────────────────────         ──────────────────────────────────
ZN01-SOU  South        →   REG01-KER  Kerala             →   Kochi · Trivandrum · Kozhikode
                        →   REG02-KAE  Karnataka East     →   Bengaluru · Mysuru
                        →   REG03-KAW  Karnataka West     →   Mangaluru · Hubli
                        →   REG04-TNNS Tamil Nadu         →   Coimbatore · Madurai
                        →   REG05-TNCH Chennai Depots     →   Chennai North · Chennai South

ZN02-WES  West         →   REG06-GJN  Gujarat North      →   Ahmedabad · Surat · Vadodara
                        →   REG07-GJS  Gujarat South      →   Rajkot · Bhavnagar
                        →   REG08-MHS  Maharashtra South  →   Pune · Kolhapur · Solapur
                        →   REG09-MHM  Mumbai             →   Mumbai · Thane
                        →   REG10-MHN  Maharashtra North  →   Nashik · Aurangabad · Amravati
                        →   REG11-CGH  Chhattisgarh       →   Raipur · Bhilai

ZN03-CEN  Central      →   REG12-UPE  UP East            →   Lucknow · Varanasi · Gorakhpur
                        →   REG13-UPC  UP Central         →   Kanpur · Prayagraj
                        →   REG14-UPW  UP West            →   Agra · Meerut · Bareilly
                        →   REG15-MPW  MP West            →   Indore · Bhopal · Gwalior
                        →   REG16-MPE  MP East            →   Jabalpur · Rewa
                        →   REG17-JHK  Jharkhand          →   Ranchi · Jamshedpur · Dhanbad
                        →   REG18-BRN  Bihar              →   Patna · Muzaffarpur · Gaya

ZN04-EAS  East         →   REG19-WBX  West Bengal        →   Siliguri · Durgapur · Asansol
                        →   REG20-KOL  Kolkata            →   Kolkata Central · Kolkata North
                        →   REG21-WBK  Kolkata Depots     →   Kolkata South · Howrah
                        →   REG22-NES  North East         →   Guwahati · Shillong
                        →   REG23-ODI  Odisha             →   Bhubaneswar · Cuttack
                        →   REG24-ANP  Andhra Pradesh     →   Visakhapatnam · Vijayawada
                        →   REG25-TEL  Telangana          →   Hyderabad · Warangal

ZN05-NOR  North        →   REG26-DEL  Delhi              →   Delhi Central · Delhi NCR
                        →   REG27-HAR  Haryana            →   Gurugram · Faridabad · Ambala
                        →   REG28-RAJ  Rajasthan          →   Jaipur · Jodhpur · Udaipur · Kota
                        →   REG29-PBC  Punjab CPZ         →   Ludhiana · Amritsar · Chandigarh
                        →   REG30-JKH  J&K & HP           →   Jammu · Shimla

Special sentinel (not part of the geographic tree):
  ALL  (level='zone', parent_id=NULL, id=00000000-0000-0000-0000-000000000001)
  Used only as a value inside block/row applicableRegions JSONB arrays to mean
  "applies to every region". Zones have parent_id=NULL and are the real tree roots.

All 3 levels live in one table. Full nested tree:  GET /product-master/regions/hierarchy
Flat enriched list:
  SELECT r.*, zone.code AS zone_code, zone.name AS zone_name
  FROM   regions r
  LEFT JOIN regions zone ON r.parent_id = zone.id
  WHERE  r.level = 'region' AND r.active = true
```

---

## Diagram 8 — Product Hierarchy

```
super_categories          product_categories            products
──────────────────        ──────────────────────        ──────────────────────────────────────────────
Luxury            →       Luxury Emulsions        →     id | name | sku        | product_code
Premium           →       Premium Emulsions       →     ───┼──────┼────────────┼──────────────
Economy           →       Economy Emulsions       →         | ...  | BOPLL001   | BOPLL0  (auto)
                  →       Designer Finish         →         | ...  | NULL       | NULL
                  →       Exterior Textures       →
Enamels           →       Enamels                 →
Undercoats        →       Undercoats              →
Distempers        →       Distempers              →
Wood Finishes     →       Wood Finishes           →
Waterproofing     →       Waterproofing           →

Query path: product_categories JOIN super_categories ON super_cat_id = super_categories.id
→ GET /product-master/categories/with-super
```

### SKU Model

`products.sku` is a unique, nullable text column. `products.product_code` is a **PostgreSQL generated column** (`LEFT(sku, 6) STORED`) — the first 6 characters of the SKU, auto-computed on insert/update, indexed separately.

SKU management endpoints:
- `POST /product-master/products` — optionally include `sku` on creation
- `PATCH /product-master/products/:id/sku` — assign or update SKU on an existing product
- `GET /product-master/products/sku/:sku` — exact SKU lookup
- `GET /product-master/products/code/:code` — lookup all products sharing a 6-char product code

---

## Critical Invariants

What the database and code enforce at every step.

```
1. One master_snapshot per master_scheme
   UNIQUE INDEX idx_msnap_master ON master_snapshots(master_scheme_id)

2. One regional_snapshot per regional_scheme
   UNIQUE INDEX idx_rsnap_scheme ON regional_snapshots(regional_scheme_id)

3. One CELL_CHANGED override per (regional_scheme, block, row, cell)
   PARTIAL UNIQUE INDEX NULLS NOT DISTINCT WHERE override_type='CELL_CHANGED'

4. One regional_scheme per (master_scheme, region)
   UNIQUE (master_scheme_id, region_id)

5. masterForceOverride is atomic — DELETE + INSERT in one transaction
   Regional user cannot reinstate a master_forced cell via normal override path

6. System block_definitions (is_system=true) cannot be updated or deactivated
   WHERE clause in repository rejects at query level, not application level

7. Cycle can only finalise when ALL regionals are locked AND have snapshots
   isFinalisable() checks every regional_schemes row before allowing status='finalised'

8. Snapshot at clone time is preserved — not replaced by finalise snapshot
   createSnapshot() only called when master_schemes.snapshot_id IS NULL
```

---

## change_source Values on regional_overrides

| Value | Set By | Meaning | Can Be Overwritten By |
|---|---|---|---|
| `regional` | Regional user via PATCH /overrides | User's own edit | Another regional edit (upsert) |
| `master_propagated` | Master propagation job | Master pushed a value down | Regional user can override it |
| `master_forced` | Admin via masterForceOverride() | Admin locked the cell | Cannot be overwritten by regional user |
