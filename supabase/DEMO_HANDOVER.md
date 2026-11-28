# MietProof – Demo Handover (full walkthrough)

A complete apartment handover in Vienna, from the landlord's Move-In record to the final settlement, shown screen by screen. Screenshots are in `screenshots/`; the photos uploaded during the demo are in `uploads/`.

## The demo case

| | |
|---|---|
| Apartment | **Wohnung Top 7**, Mariahilfer Straße 45, 1060 Wien |
| Type | 1-bedroom apartment, furnished (sofa, kitchen) |
| Rooms documented | Living room, Kitchen, Bathroom |
| Landlord | Landlord (role label only) |
| Tenant | **Anna Huber** (anna.huber@example.at) |
| Deposit (Kaution) | **€1,500** |
| Wall paint | renewed 3 years ago (lifespan 8 years) |
| Interior door | installed 10 years ago (lifespan 30 years) |
| Invite code | **DEMA7WNA** |
| Mode | Shared handover (landlord + tenant) |
| Demo tenancy id | `d10c9638-3843-49a1-af31-24473b6f3a2d` |

### What happens to the apartment

| Room | Move-In (landlord) | Move-Out | Expected result |
|---|---|---|---|
| Living room (wall) | Clean wall, window, sofa | Crack in the wall paint | **New damage** → charged at Zeitwert |
| Kitchen (stove) | Clean stove | Burn mark next to the hob | **New damage** → cost from benchmark/quote |
| Bathroom | Clean | Unchanged | No damage |
| Living room (room door) | **Never photographed at Move-In** | Hole in the door (landlord's photo) | **No Move-In baseline** → €0, "not valid as evidence" |

---

## Part 1 – Landlord creates the handover

| # | Screenshot | Screen | What the viewer sees |
|---|---|---|---|
| 01 | `01-home.png` | Home | Start page: choose Landlord or Tenant. |
| 02 | `02-landlord-tenants.png` | Landlord → Tenants | The landlord's tenant list with "Wohnung Top 7 – Anna Huber". |
| 03 | `03-landlord-overview.png` | Dashboard | Apartment overview: the 4 steps Move-In → Shared report → Move-Out → Settlement. |
| 04 | `04-setup-unit-deposit.png` | Property setup → Unit | Top 7, address, furniture, **deposit €1,500**, year the paint/door were renewed. No landlord-name field. |
| 05 | `05-setup-rooms.png` | Property setup → Rooms | Room list: Living room, Kitchen, Bathroom. |
| 06 | `06-landlord-move-in-hub.png` | Move-In | Capture options (Record/Upload Video, Take/Upload Photo) and room progress. |
| 07 | `07-landlord-move-in-living-room.png` | Move-In → Living room | Room pills wrap neatly; Move-In photo with in-app camera button. |
| 08 | `08-landlord-move-in-review.png` | Review Move-In | Completeness check ("Ready to sign") – no keys step anymore – and "Download Full PDF" in the header. |
| 08b | `08b-landlord-lock-confirm.png` | Lock dialog | Landlord locks the Move-In report → SHA-256 fingerprint is created. |
| 09 | `09-landlord-shared-invite-code.png` | Shared report (landlord) | Invite code **DEMA7WNA** to give to the tenant. |
| 10 | `10-landlord-move-out-waiting.png` | Move-Out (landlord) | **"Waiting for the tenant's Move-Out report"** – the landlord cannot upload yet. |

## Part 2 – Tenant joins and approves Move-In

| # | Screenshot | Screen | What the viewer sees |
|---|---|---|---|
| 11 | `11-tenant-start.png` | Tenant start | "I have a code". |
| 12 | `12-tenant-join-code.png` | Join | Tenant enters **DEMA7WNA**. |
| 13 | `13-tenant-after-join.png` / `13-tenant-shared-report-approve.png` | Shared report (tenant) | Landlord's Move-In report with "✓ Everything is correct – approve" and "+ Add my own photos or video". Sidebar has **no Property setup** for the tenant, plus "Chat with Landlord". |
| 14 | `14-tenant-approved-banner.png` | After approval | Banner **"You have approved the landlord's Move-In report"** – approval time + report hash stored. |
| 15 | `15-tenant-move-in-closed.png` | Move-In (tenant) | All upload controls are gone; uploads are also rejected by the database. |

## Part 3 – Tenant does the Move-Out

| # | Screenshot | Screen | What the viewer sees |
|---|---|---|---|
| 16 | `16-tenant-overview.png` | Dashboard (tenant) | "Tenant approved ✓", Move-Out step open. |
| 17 | `17-tenant-move-out-hub.png` | Move-Out hub | Rooms to photograph. |
| 18 | `18-tenant-move-out-living-room.png` | Living room | Move-Out photo next to "Match this view" (Move-In photo). AI marks the **wall crack** with a box + close-up crop, classification, repair plan. |
| 19 | `19-tenant-move-out-kitchen.png` | Kitchen | AI finds the **burn mark at the stove**. |
| 20 | `20-tenant-move-out-bathroom.png` | Bathroom | No damage found. |

## Part 4 – Still to capture (next steps)

| # | Screen | What should be shown |
|---|---|---|
| 21 | Dashboard (tenant) → **Submit Move-Out** | Submitted with time + SHA-256. |
| 22 | Move-Out (landlord) | Tenant's report read-only + **"✓ Confirm tenant's Move-Out report"** and **"+ Add my own photos or video"**. |
| 23 | Landlord → Living room | Landlord uploads the **door photo** (`landlord-living-room-door.jpg`), stamped "Added after tenant submission". |
| 24 | AI comparison | Hole in door → **No Move-In baseline**, amber badge: *"Not valid as evidence: this area/item was not documented in the Move-In report, so it cannot support a deposit deduction."* €0. |
| 25 | Repair breakdown card | Trade (Maler/Tischler), hours × €/h, call-out (Anfahrt), materials, Pro total, DIY, origin label **Quote / Web / Benchmark (unverified)**, Zeitwert maths step by step. |
| 26 | Landlord confirms Move-Out | Move-Out locked for both. |
| 27 | **Settlement** | Each damage with before/after photos; total deduction (new damage only), deposit €1,500 → amount to return. |
| 28–31 | **PDFs** | "Download Full PDF" on Move-In review, Shared report, Move-Out review, Settlement. |
| 32 | **Chat** | "Chat with Tenant / Landlord" with topic chips (Maintenance, Heating & water, Appliance, General). |

## Key messages for the video

1. **Two reports, one truth** – landlord documents Move-In, tenant approves it with one click; after approval it is locked.
2. **Fair order at Move-Out** – the tenant goes first; the landlord can only add evidence afterwards, and every photo is time-stamped and hashed.
3. **No proof, no charge** – damage in an area that was never documented at Move-In is shown as €0 and "not valid as evidence".
4. **Money is calculated by code, not by AI** – AI only describes the damage; costs come from a quote, cited web prices or a clearly labelled benchmark, then Austrian Zeitwert (depreciation) is applied.
5. **One-click PDF** – a full, hash-protected handover protocol from every report screen.
