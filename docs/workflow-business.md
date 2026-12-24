# Acme Paints — Scheme Letter System: Business Workflow

> How a monthly scheme gets created, customized per region, approved, and sent out as letters.

---

## The Big Picture

Every month, Acme Paints runs trade schemes — discounts, slabs, gifts — for its dealer network.
This system manages that process from start to finish: one national template, customized per region, delivered as a printed letter.

```mermaid
flowchart LR
    A([🗓️ Month Starts]) --> B[Admin opens\na new Scheme Cycle]
    B --> C[HO Maker builds\nthe National Template]
    C --> D[Template published\nto all Regions]
    D --> E[Regional Managers\ncustomize their version]
    E --> F[Scheme Letters\ngenerated as PDFs]
    F --> G[All letters done\nCycle closed]
    G --> H([📬 Letters sent\nto Dealers])
```

---

## The People Involved

| Role | What They Do |
|---|---|
| **Admin** | Opens and closes the monthly cycle. Has final override authority. |
| **HO Maker** | Builds the national scheme template — sets all slabs, benefits, and product tables. |
| **Regional Manager** | Reviews the national template and adjusts values specific to their region. |
| **System** | Generates PDFs, tracks changes, maintains audit records automatically. |

---

## Diagram 1 — Month-by-Month Journey

```mermaid
flowchart TD
    subgraph CYCLE["🗓️ Monthly Scheme Cycle  e.g. May 2026"]

        subgraph STEP0["Step 0 — Open the Cycle"]
            A0["Admin creates May 2026 cycle\nSets start date, end date\nStatus: Draft"]
        end

        subgraph STEP1["Step 1 — Build the National Template"]
            A1["HO Maker opens new Scheme Letter\nAdds scheme sections:\n• In-Bill discount tables\n• Volume slab tables\n• Gift / reward tables\n• Notes and T&C"]
            A2["Maker edits values, previews layout\nEvery change is tracked automatically"]
            A3["Maker publishes the template\nSystem sends it to all regions instantly"]
        end

        subgraph STEP2["Step 2 — Regional Customization"]
            B1["Each Regional Manager receives\ntheir own copy of the template"]
            B2["Manager reviews values\nand adjusts what's different\nfor their region\ne.g. Maharashtra in-bill = 4%\ninstead of national 3%"]
            B3["All changes logged:\nwho changed what, old value, new value"]
        end

        subgraph STEP3["Step 3 — Generate Scheme Letters"]
            C1["Regional Manager triggers\nPDF generation for their region"]
            C2["System generates the letter:\n• Applies national template\n• Applies regional changes\n• Fills in region name, letter number\n• Produces final PDF"]
            C3["Letter status tracked:\nPending → In Progress → Done"]
        end

        subgraph STEP4["Step 4 — Close the Cycle"]
            D1["Once ALL regions have\ngenerated their letters successfully\nAdmin can close the cycle"]
            D2["System takes a final snapshot\nof every letter for audit records"]
            D3["Cycle status: Finalised\nNo further edits allowed"]
        end

        STEP0 --> STEP1 --> STEP2 --> STEP3 --> STEP4
    end
```

---

## Diagram 2 — What Happens When HO Publishes the Template

```mermaid
flowchart TD
    P["HO Maker clicks Publish"] --> Q{"Is the template\ncomplete?"}
    Q -->|No| R["System blocks publish\nHighlights missing sections"]
    Q -->|Yes| S["Template status → Published"]
    S --> T["System automatically creates\na separate copy for each region"]
    T --> U["6 regions × 1 copy each\n= 6 Regional Scheme Letters\nall starting from the same template"]
    U --> V["Each region's copy starts as:\n'No customizations yet —\nshowing national values'"]
    V --> W["Regional Managers notified\nthey can now open and customize"]
```

---

## Diagram 3 — Regional Customization Flow

```mermaid
flowchart TD
    subgraph RM["Regional Manager's View"]
        R1["Opens their region's scheme letter\ne.g. Maharashtra"]
        R2["Sees national template values\nwith their region filtered in"]
        R3{"Any values to\nchange?"}
        R3 -->|Yes| R4["Edits the value\ne.g. change in-bill from 3% to 4%"]
        R4 --> R5["System records:\n✓ What changed\n✓ Old value vs New value\n✓ Who changed it\n✓ When it was changed"]
        R5 --> R6["Change summary panel updates\nshowing all differences vs national"]
        R6 --> R3
        R3 -->|Done| R7["Regional copy is ready\nfor PDF generation"]
    end

    subgraph ADMIN["If Admin Needs to Override"]
        A1["Admin can force a specific value\nfor any region's cell\ne.g. force Rajasthan in-bill = 2%"]
        A2["This is recorded separately\nas an Admin Override —\ncannot be undone by the regional manager"]
    end

    RM --> ADMIN
```

---

## Diagram 4 — What a Scheme Letter Looks Like (Sections)

Each scheme letter is made up of sections. The national template defines which sections exist.
Regional managers can adjust values within sections but not add new section types.

```mermaid
flowchart LR
    subgraph LETTER["📄 Scheme Letter — May 2026 — Maharashtra"]
        S1["📋 In-Bill Table\nCategory-wise discount\napplied at billing"]
        S2["📊 Volume Slab Table\nBuy X litres → get Y% CN"]
        S3["🎁 Gift Table\nBill above ₹X → get a gift"]
        S4["📈 Early Bird Table\nOrder before date → extra benefit"]
        S5["📝 Notes & T&C\nPlain text, disclaimers"]
        S6["🖼️ Image / Banner\nVisual elements"]
    end

    BD["Block Definitions\nSystem registry of\nall allowed section types"] -.->|"defines structure\nof each section"| LETTER
```

---

## Diagram 5 — Letter Generation (PDF)

```mermaid
flowchart TD
    G1["Regional Manager clicks\n'Generate Letter'"] --> G2["System creates a job ticket\nStatus: Pending"]
    G2 --> G3["System picks up the job\nStatus: In Progress"]
    G3 --> G4["System combines:\n• National template values\n• Regional customizations\n• Region name, letter number, dates"]
    G4 --> G5["PDF is produced and saved\nStatus: Done ✓"]
    G5 --> G6["Letter number assigned\ne.g. BO/MH/2026-05/0001"]
    G6 --> G7["Regional Manager can\ndownload or view the letter"]
    G7 --> G8{"Did something\ngo wrong?"}
    G8 -->|Yes| G9["Status: Failed\nError reason recorded\nManager can retry"]
    G8 -->|No| G10["Letter is locked\nNo further edits to this region's scheme"]
```

---

## Diagram 6 — Cycle Closure (Month End)

```mermaid
flowchart TD
    F1["Admin clicks 'Finalise Cycle'"] --> F2{"Are ALL region letters\ngenerated successfully?"}
    F2 -->|No| F3["System blocks finalisation\nShows which regions are pending"]
    F3 --> F4["Wait for remaining\nregions to generate their letters"]
    F4 --> F1
    F2 -->|Yes| F5["System takes a permanent\nfrozen record of every letter\nin its final state"]
    F5 --> F6["Cycle status → Closed\nNo edits possible on any letter"]
    F6 --> F7["Full audit trail preserved:\nEvery change, by whom, when\nOriginal vs final values"]
    F7 --> F8(["✅ May 2026 Cycle Complete\nLetters ready for dealer distribution"])
```

---

## Diagram 7 — Geographic Structure

How regions are organised in the system.

```mermaid
flowchart TD
    subgraph GEO["Geographic Hierarchy  ·  zone → region → depot"]
        Z1["South\nZN01-SOU"]
        Z2["West\nZN02-WES"]
        Z3["Central\nZN03-CEN"]
        Z4["East\nZN04-EAS"]
        Z5["North\nZN05-NOR"]

        Z1 --> R1["Kerala · Karnataka East · Karnataka West\nTamil Nadu · Chennai Depots"]
        Z2 --> R2["Gujarat North · Gujarat South\nMaharashtra South · Mumbai\nMaharashtra North · Chhattisgarh"]
        Z3 --> R3["UP East · UP Central · UP West\nMP West · MP East\nJharkhand · Bihar"]
        Z4 --> R4["West Bengal · Kolkata · Kolkata Depots\nNorth East · Odisha\nAndhra Pradesh · Telangana"]
        Z5 --> R5["Delhi · Haryana · Rajasthan\nPunjab CPZ · J&K & HP"]

        R1 --> D1["Kochi · Trivandrum · Bengaluru\nMangaluru · Coimbatore · Chennai..."]
        R2 --> D2["Ahmedabad · Surat · Pune\nMumbai · Nashik · Raipur..."]
        R3 --> D3["Lucknow · Kanpur · Agra\nIndore · Bhopal · Ranchi · Patna..."]
        R4 --> D4["Siliguri · Kolkata · Guwahati\nBhubaneswar · Hyderabad · Visakhapatnam..."]
        R5 --> D5["Delhi · Gurugram · Jaipur\nJodhpur · Ludhiana · Jammu..."]
    end
```

> Each **region** gets its own scheme letter every month.
> **Depots** are city-level distribution points under each region — 74 depots seeded across all 30 regions.
> All three levels (zone / region / depot) live in one `regions` table linked by `parent_id`.

---

## Diagram 8 — Product Structure

How products are grouped for scheme purposes.

```mermaid
flowchart LR
    subgraph PC["Product Groupings"]
        SC1["Luxury"] --> C1["Luxury Emulsions"]
        SC2["Premium"] --> C2["Premium Emulsions"]
        SC3["Economy"] --> C3["Economy Emulsions"]
        SC3 --> C4["Designer Finish"]
        SC3 --> C5["Exterior Textures"]
        SC4["Enamels"] --> C6["Enamels"]
        SC5["Undercoats"] --> C7["Undercoats"]
        SC6["Distempers"] --> C8["Distempers"]
        SC7["Wood Finishes"] --> C9["Wood Finishes"]
        SC8["Waterproofing"] --> C10["Waterproofing"]
    end
```

> Scheme sections reference categories and products from this hierarchy.
> Super-groups (Luxury, Premium, Economy etc.) allow grouping scheme tables by business segment.

---

## Diagram 9 — Change Tracking (Who Changed What)

Every edit in the system is recorded. Here's what gets tracked:

```mermaid
flowchart TD
    subgraph TRACK["Change Audit Trail"]
        T1["HO Maker sets\nMaharashtra in-bill = 3%\n→ Recorded as: National Value"]
        T2["Regional Manager changes\nin-bill to 4%\n→ Recorded as: Regional Change"]
        T3["Admin overrides\nin-bill back to 2.5%\n→ Recorded as: Admin Override\n(Regional Manager cannot undo this)"]
    end

    subgraph VIEW["What the Change Panel Shows"]
        V1["Section: In-Bill Table\nRow: Luxury Emulsions\nField: In-Bill %\nNational value: 3%\nRegional change: 4% by Ravi on 12 May\nAdmin override: 2.5% by Admin on 14 May"]
    end

    TRACK --> VIEW
```

---

## Status Summary — What Each Status Means

### Scheme Cycle Status

| Status | Meaning |
|---|---|
| **Draft** | Cycle created, master scheme being built |
| **In Progress** | Master published, regions customizing |
| **Finalised** | All letters generated, cycle closed |

### Regional Scheme Letter Status

| Status | Meaning |
|---|---|
| **Draft** | Region received the template, no customizations yet |
| **Submitted** | Regional Manager submitted for review |
| **In Review** | Being reviewed by checker |
| **Approved** | Checker approved, ready for PDF |
| **Rejected** | Sent back for corrections |
| **Locked** | PDF generated successfully, no further edits |
| **Skipped** | This region is not participating this cycle |

### Letter Generation Status

| Status | Meaning |
|---|---|
| **Pending** | Generation requested, waiting to start |
| **In Progress** | System is generating the PDF right now |
| **Done** | Letter generated successfully, available to download |
| **Failed** | Something went wrong — error details recorded, can retry |

---

## Key Business Rules

```
1. One national template per month
   Each cycle has exactly one master scheme. All regions start from it.

2. Regional edits never affect the national template
   A regional manager's changes are isolated to their copy only.

3. Admin overrides cannot be undone by regional managers
   When an admin forces a value, it is locked. Only admin can change it again.

4. A cycle cannot close until every region has a generated letter
   The system enforces this — partial close is not possible.

5. Every letter gets a unique number
   Format: BO / [Region Code] / [YYYY-MM] / [Sequence]
   Example: BO/MH/2026-05/0001

6. The final state of every letter is permanently preserved
   For audit and legal purposes, the exact content of each letter at the time
   of cycle closure is frozen and cannot be altered.
```
