<div align="center">

# 🏠 MietProof

### Fair apartment handovers in Austria – documented, compared and calculated in minutes.

**Move-In → Move-Out → fair deposit settlement.**
AI describes the damage. Code calculates the money. Humans confirm everything.

![Next.js](https://img.shields.io/badge/Next.js-16-black?logo=next.js)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)
![Gemini](https://img.shields.io/badge/Gemini-3.5%20Flash--Lite-4285F4?logo=google&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-Postgres%20%2B%20Storage-3ECF8E?logo=supabase&logoColor=white)
![Tests](https://img.shields.io/badge/tests-107%20passing-brightgreen)

</div>

> ⚖️ MietProof produces documentation and a deterministic, **non-binding** calculation. It is **not legal advice**.

---

## 💡 The problem

Every year thousands of Austrian tenants and landlords argue about the **Kaution** (deposit) when a flat is handed back:

- The Move-In condition was never properly documented, so nobody can prove what was already broken.
- Landlords deduct the **full replacement price** for a 10-year-old door, although Austrian law (ABGB § 1111, MRG § 16b) only allows the **depreciated value (Zeitwert)**, and **normal wear (gewöhnliche Abnützung)** costs the tenant nothing.
- Photos live in WhatsApp chats, without timestamps or proof they weren't edited.

The result: lost deposits, stress, and conflicts that end at the Schlichtungsstelle or in court.

## ✅ Our solution

MietProof turns the handover into a **guided, tamper-evident workflow** for both sides:

| Step | Who | What happens |
|---|---|---|
| **1. Move-In** | Landlord | Room-by-room photos/video with an in-app camera. AI checks each photo's quality. Report is **locked with a SHA-256 fingerprint**. |
| **2. Shared report** | Tenant | Joins with an 8-character invite code, reviews the landlord's report and **approves it with one click** – or adds own counter-photos, which the AI merges into a combined report. |
| **3. Move-Out** | Tenant first, then landlord | Tenant documents and submits first (hashed + timestamped). Only then can the landlord add counter-evidence. AI compares Move-In vs Move-Out and **marks each damage with a box and a close-up crop**. |
| **4. Settlement** | Both | Every confirmed damage gets a repair breakdown, a cost source and the **Zeitwert calculation shown step by step**. Total deduction and the deposit to return are calculated in code. |
| **5. PDF** | Both | One-click **handover protocol (Übergabeprotokoll)** with photos, annotated damages, cost table, sources, timeline and hashes. |

## ✨ Highlights

- 🛡️ **"No proof, no charge" guardrail** – if a damaged area was never documented at Move-In, it is classified `no_move_in_baseline` → **€0** with the warning *"Not valid as evidence"*. Enforced three times: in the AI prompt, in TypeScript (the AI must cite a valid Move-In photo id), and by a **second, independent AI check** that looks at a close-up crop and asks whether the same object really appears in the Move-In photos.
- 🧮 **Money is always calculated by code, never by AI.** The AI only describes the repair (trade, steps, materials, hours). Costs come from, in order of priority:
  1. a **contractor quote** entered by the user,
  2. **web prices with cited source links** (Gemini + Google Search grounding), accepted only if they fall within ±25 % of the Austrian benchmark,
  3. a clearly labelled **unverified Austrian benchmark** (Maler, Tischler, Installateur, Elektriker + Anfahrt).
- ⚖️ **Austrian rules built in** – normal wear and pre-existing damage = €0; new damage = cost × (1 − age / lifespan) with cited lifespans (Arbeiterkammer Wien).
- 🔐 **Tamper-evident evidence** – SHA-256 hashes for every photo, every locked report, the tenant's submission and the final PDF. Photos added after the tenant's submission are stamped *"Added after tenant Move-Out"*.
- 🚦 **Fair order enforced in the database** – a Postgres trigger rejects tenant Move-In uploads after approval, landlord Move-Out uploads before the tenant has submitted, and any upload after the report is final.
- 🤖 **Robust AI** – every Gemini call uses a JSON schema, **zod validation, one retry and a graceful fallback**. With AI offline, the app still works: manual damage entry + benchmark costs.
- 💬 **Built-in chat** between landlord and tenant with topic chips (maintenance, heating & water, appliances).
- 📱 **Mobile-first** with an in-app camera (preview, retake, Move-In overlay to match the angle), light/dark theme and a collapsible sidebar.

## 🔄 How it works

```mermaid
flowchart LR
    A[Landlord: Move-In photos] -->|AI quality check| B[Lock report<br/>SHA-256]
    B --> C{Tenant reviews}
    C -->|Approve| D[Final Move-In report]
    C -->|Add counter-photos| E[AI combined report]
    E --> D
    D --> F[Tenant: Move-Out<br/>submit + hash]
    F --> G[Landlord: confirm<br/>or add counter-evidence]
    G --> H[AI diff:<br/>box + crop + class]
    H --> I{Move-In baseline?}
    I -->|No| J[€0 · not valid as evidence]
    I -->|Yes| K[Repair plan → cost in code<br/>Quote / Web / Benchmark]
    K --> L[Zeitwert deduction]
    J --> M[Settlement + PDF]
    L --> M
```

## 🤖 How we use AI (Gemini 3.5 Flash-Lite)

| Task | Input | Output (schema-validated) |
|---|---|---|
| Photo quality check | 1 photo + room context | usable? + retake instruction |
| Walkthrough mapping | frames from a video | best frame per room |
| Combined Move-In report | landlord + tenant photos | agreed / different / only-one-side per item |
| Move-Out comparison | Move-In + Move-Out photos | damages with `box_2d`, classification, Move-In reference id, repair plan (**no prices**) |
| Baseline verification | Move-In photos + damage close-ups | is this exact object visible at Move-In? |
| Repair cost research | Google Search grounding → separate extraction call | hourly rate, call-out fee, materials + **source URLs** |
| Settlement letter | totals (no amounts in the prompt) | courteous DE/EN prose; amounts inserted by code |

## 🧱 Tech stack

| Layer | Tech |
|---|---|
| Frontend | Next.js 16 (App Router, Turbopack), React 19, TypeScript, Tailwind CSS 4 |
| AI | Google Gemini via `@google/genai`, Google Search grounding, zod |
| Backend | Next.js route handlers, Supabase (Postgres + Storage), Postgres triggers |
| Documents | `@react-pdf/renderer` (client-side PDF), `sharp` (server-side crops) |
| Quality | Vitest (107 unit tests), ESLint, end-to-end workflow scripts |

```
app/                 routes (landing, landlord, tenant, apartment/[id]/…, api/…)
components/          UI (wizard, review, settlement, pdf, chat, shell, media)
lib/ai/              Gemini calls, prompts, schemas, cost research
lib/engine/          pure logic: guards, baseline rule, hashing, completeness, Zeitwert
lib/costing.ts       cost engine (quote / web / benchmark → Zeitwert)
lib/austrianBenchmarks.ts
supabase/            schema + numbered, idempotent migrations
scripts/             workflow, AI and migration checks, demo seed
```

## 🚀 Getting started

```bash
git clone https://github.com/theaibro-eu/mietproof.git
cd mietproof
npm install
cp .env.example .env.local     # fill in the values below
npm run dev                    # http://localhost:3000
```

### Environment variables

| Name | Purpose |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase anon key |
| `GEMINI_API_KEY` | Google AI Studio key |
| `GEMINI_MODEL` | e.g. `gemini-3.5-flash-lite` |
| `SUPABASE_SERVICE_ROLE_KEY` | optional, server-only (tenant deletion) |

### Database

In the Supabase **SQL editor** run `supabase/schema.sql`, then every file in `supabase/migrations/` **in numeric order** (`002` … `011`). All migrations are idempotent. Check the result with:

```bash
node --env-file=.env.local scripts/check-migrations.mjs
```

## 🧪 Testing

```bash
npm run test     # 107 unit tests: cost totals, web-price validation, Zeitwert, baseline rule, role guards …
npm run build

# against a running server + your Supabase project
node --env-file=.env.local scripts/workflow-check.mjs      # full landlord ↔ tenant flow incl. DB guards
node --env-file=.env.local scripts/ai-baseline-check.mjs   # live AI: new damage vs. no Move-In baseline
```

**AI-offline test:** start the app with an invalid `GEMINI_API_KEY` – the workflow still completes with manual damage entry and benchmark costs.

## 🎬 Demo

```bash
node --env-file=.env.local scripts/demo-handover.mjs ./demo-uploads
```

Creates **"Wohnung Top 7"** (Mariahilfer Straße 45, 1060 Wien) with tenant *Anna Huber*, a €1,500 deposit and invite code `DEMA7WNA`. The landlord's Move-In photos are ready; the script also writes the Move-Out photos to upload during the demo (wall crack, burn mark at the stove, and a damaged room door that was never documented at Move-In → €0).

## 🗂️ Test dataset (real photos)

Want to see how everything works with real photos? Use the ready-made dataset in [`demo-dataset/`](demo-dataset/):

```
demo-dataset/
├── before/   → upload these at Move-In (landlord)
│   ├── living_room.webp
│   ├── bathroom.webp
│   ├── hallway.webp
│   └── hallway2.webp
└── after/    → upload these at Move-Out (tenant, or landlord as counter-evidence)
    ├── livingroom_after.jpeg
    ├── livingroom2_after.jpeg
    ├── bathroom_after.jpeg
    ├── bathroom2_after.jpeg
    └── hallway_after.jpeg
```

**How to test it:**

1. **Landlord:** create a tenant, set up a flat with *Living room*, *Bathroom* and *Hallway*, upload the matching `before/` photo in each room and lock the Move-In report.
2. **Tenant:** join with the invite code and approve the Move-In report.
3. **Tenant:** at Move-Out, upload the matching `after/` photo in each room – the AI compares it with the Move-In photo, draws a box around each damage and suggests a classification and repair plan.
4. Confirm the damages and open **Settlement** to see the cost breakdown, the depreciation (Zeitwert) and the deposit to return – then **Download Full PDF**.

> Tip: upload an `after/` photo for an area that has no `before/` photo to see the **"No Move-In baseline – €0"** guardrail in action.

## 🔒 Security & privacy

- Secrets stay server-side; `.env.local` is git-ignored.
- The image proxy for PDFs only fetches public objects from the project's own Supabase storage (no SSRF).
- Workflow rules are enforced on the server (API state checks) **and** in the database (trigger).
- AI never sees or produces money amounts for the deduction.

## ⚠️ Known limitations

- Demo-level auth: roles are chosen on the device; there is no production login yet. RLS is disabled for the demo.
- Benchmark rates are **unverified** starting values and are labelled as such.
- Live web prices depend on Google Search grounding quota for the API key.
- The baseline check can be fooled by objects that look like the plain wall; the user always confirms every damage.

## 🗺️ Roadmap

- Real authentication + Row Level Security
- Qualified electronic signatures for both parties
- Verified rate sources per Bundesland
- German UI and export to the Schlichtungsstelle format

---

<div align="center">

**MietProof** – because a fair deposit settlement should take minutes, not months.

</div>
