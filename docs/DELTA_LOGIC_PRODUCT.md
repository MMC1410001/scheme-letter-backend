# Acme Paints Scheme Letter — Delta Logic: Product Perspective

## What Problem Does Delta Solve?

Every month, Acme Paints publishes promotional scheme letters across **29+ regions** (Maharashtra, UP, Bihar, Gujarat, etc.). A single master scheme defines the base offers — discount slabs, in-bill benefits, matrix targets — but **each region is allowed to customise it** for their market conditions.

The **delta** is the system that tracks exactly *what changed, where, by whom, and from which baseline*. Without it, you would have no way to:

- Know which regions modified a discount value and which kept the master default
- Attribute changes to the right team member
- Show a reviewer only the things that actually changed, not the entire 40-page scheme document
- Prevent a master update from silently overwriting a region's deliberate customisation

---

## Key Concepts (Plain Language)

### Master Scheme
The national template created by the HQ team each month. It contains all blocks — intro text, in-bill benefit tables, slab tables, matrix tables, notes, footer. Every region starts with an identical copy of this.

### Snapshot
When a regional scheme is first created, a **frozen photograph** of the master is taken. This photo never changes — it is the permanent baseline for that region's delta. Even if HQ later edits the master, the region's delta is always measured from *the moment the regional scheme was born*, not from the latest master state.

### Regional Override
Any customisation a regional team applies on top of the master. Examples:
- Changing a benefit value from 10% to 12% for Maharashtra
- Adding an extra slab row valid only for UP dealers
- Hiding a block entirely in Bihar because the product is not available there

### Delta
The computed list of all differences between a region's current state and its snapshot. A delta entry looks like:

> *"In-Bill Scheme > Row 3 > Value: changed from 10% to 12% | Applies to: Maharashtra | Changed by: user@example.com on 12 May 2025"*

### Change Source
Every change is stamped with who caused it:
- **`regional`** — the regional team deliberately customised this value
- **`master_propagated`** — HQ updated the master and the change flowed down automatically

This distinction ensures a regional override is **never silently overwritten** by an HQ edit.

---

## The Monthly Workflow

```
HQ creates Master Scheme for the month
         │
         ▼
  Snapshot is frozen for each region
  (baseline locked, cannot be changed)
         │
         ▼
Regional team opens their regional scheme
and makes customisations (overrides)
         │
         ▼
  Delta is computed automatically
  (current state vs frozen snapshot)
         │
         ▼
  Reviewer sees the Delta Summary panel
  (only changes, with attribution)
         │
         ▼
  Approved → PDF generated for that region
```

---

## Step-by-Step: What Actually Happens

### Step 1 — HQ Creates the Master Scheme

The HQ maker builds the month's scheme by filling in all blocks (tables, notes, slab definitions). Once complete, the system **automatically creates one regional scheme for every region** and freezes a snapshot for each.

From this point, the snapshot is immutable — it is the ground truth for "what HQ originally said".

---

### Step 2 — HQ Edits a Block (Master Propagation)

If HQ edits a cell after regional schemes are already live, the change flows to all regions automatically with the label **`master_propagated`**.

**Critical safeguard:** If a regional team had already changed the same cell themselves (`regional`), their value is **preserved and not overwritten**. HQ changes only fill in values the region has not yet touched.

---

### Step 3 — Regional Team Customises Their Scheme

The regional maker opens their scheme and can:

| Action | What it does |
|---|---|
| Change a cell value | Updates one benefit/discount for their region only |
| Add a row | Adds a region-specific slab or product line |
| Remove a row | Hides a row that is not relevant for their market |
| Hide a block | Makes an entire section invisible in their letter |
| Change which regions see a row | Narrows applicability of a master row |

Every save triggers an automatic delta computation in the background.

---

### Step 4 — Viewing the Delta Summary

A reviewer (checker or approver) opens the **Delta Summary panel** and sees a clean list of changes:

```
In-Bill Scheme
├── Value changed  10% → 12%
│   Applies to: Maharashtra
│   Changed by: regional-maker@mum | 12 May 2025 | Regional override
│
Slab Table
├── Row added  100–200 Ltrs | 8% | Regional-only
│   Applies to: Maharashtra
│   Changed by: regional-maker@mum | 14 May 2025
│
Gift Block
└── Block hidden
    Applies to: Maharashtra
    Changed by: regional-maker@mum | 14 May 2025
```

If a change applies to **most regions but not a few**, the panel shows it as:

> *"Value changed 10% → 15% — Applies to: All regions EXCEPT [UP East, Rajasthan, Gujarat]"*

This **exception framing** avoids listing 25 region names when it is cleaner to state the 3 that are different.

---

### Step 5 — Final Document Resolution

When a PDF is requested (or the frontend renders the editor), the system runs the **5-pass resolver**:

1. Apply block-level customisations (hide, reorder, add blocks)
2. Apply row and column changes
3. Apply cell-level value changes
4. Tag every changed cell with its source (`regional` / `master_propagated`) for visual highlighting in the UI
5. Filter blocks and rows so only what is valid for that region is shown

The output is the final, fully-resolved document for that region — the exact content that will appear in the PDF.

---

## What the Delta Does NOT Do

- It does not compare month-over-month (May vs April). It always compares *current state vs frozen snapshot from the same month*.
- It does not delete history. Delta logs accumulate over time; every save adds a new entry. This provides a full audit trail.
- It does not allow regional overrides to be silently overwritten by master edits.

---

## Roles and What They See

| Role | What they do with the delta |
|---|---|
| **HQ Maker** | Publishes the master scheme; sees which regions have customised what |
| **Regional Maker** | Makes regional overrides; sees live delta as they work |
| **Regional Checker** | Reviews delta summary; approves or rejects regional customisations |
| **HQ Approver** | Sees across all regions; can compare which regions diverged from master |
| **System (automated)** | Computes delta on every save; stores logs for audit |

---

## Example: A Day in the Life

**Scenario:** Maharashtra regional team changes an in-bill benefit from 10% to 12% and adds a new slab row valid only in Maharashtra.

1. Regional maker opens the scheme, changes the cell, saves.
2. System resolves the full document, compares with the frozen snapshot, finds 1 CELL_CHANGED and 1 ROW_ADDED.
3. Delta log is written: `{ CELL_CHANGED: from 10%, to 12% }` and `{ ROW_ADDED: new slab row }`.
4. Reviewer opens Delta Summary: sees exactly 2 items, both attributed to the maker with timestamps.
5. HQ later updates a different cell in the master. The change propagates to Maharashtra as `master_propagated` — but the maker's 12% is untouched.
6. Reviewer approves. PDF is generated with Maharashtra's final resolved document.

---

## Summary

The delta system ensures that:

- **Nothing is lost** — every change is logged with attribution
- **Regional intent is protected** — regional overrides are never overwritten by master updates
- **Reviewers work efficiently** — they see only what changed, not the entire document
- **The final document is always correct** — it is computed fresh from master + all approved overrides, filtered for the specific region
