<p align="center">
  <img src="docs/logo.svg" alt="MietProof" width="300">
</p>

<p align="center">
  <strong>Fair rental deposits in Austria, documented in minutes.</strong><br>
  Guided Move-In and Move-Out inspection, AI damage suggestions that a person confirms, and a rules-based depreciated-value deduction with cited sources.
</p>

<p align="center">
  <img alt="Next.js 16" src="https://img.shields.io/badge/Next.js-16-black">
  <img alt="React 19" src="https://img.shields.io/badge/React-19-61DAFB">
  <img alt="Supabase" src="https://img.shields.io/badge/Supabase-Postgres%20%2B%20Storage-3ECF8E">
  <img alt="Gemini" src="https://img.shields.io/badge/AI-Google%20Gemini-4285F4">
  <img alt="Tests" src="https://img.shields.io/badge/tests-107%20passing-1F5C4A">
</p>

> **Not legal advice.** MietProof prepares documentation and a non-binding calculation. SHA-256 hashes make later changes detectable; they do not make a document legally binding.

---

## The problem

When a tenancy in Austria ends, the deposit (Kaution) is where the argument starts. According to MA 50 figures reported by [Kontrast.at](https://kontrast.at/miete-kaution-oesterreich/), Vienna's arbitration board (Schlichtungsstelle) received **708 applications** to get a deposit back in 2025 alone, and in **184 of 214 decisions (86%)** the tenant was at least partly right.

The root cause is nearly always the same: there is no clear record of the flat's condition at Move-In, and no agreed way to price damage at Move-Out.

## The solution

Today, sorting this out properly takes three professionals: a **property manager** to run the handover, a **damage inspector** to tell normal wear from real damage, and a **tenancy lawyer** to work out what can fairly be deducted.

MietProof does the groundwork of all three, on one phone:

| Professional | What MietProof does |
|---|---|
| Property manager | Guided room-by-room Move-In and Move-Out, photo quality checks, locked and hashed records, shared report for landlord and tenant |
| Damage inspector | AI compares each Move-Out photo with the locked Move-In photo and *suggests* new damage, normal wear or "unsure". Nothing is saved until a person taps Accept |
| Tenancy lawyer | Deterministic depreciated-value (Zeitwert) deduction under § 1109 ABGB, with cited lifespans, plus § 1111 ABGB and § 16b MRG reminders and a DE/EN settlement letter |

## Key features

- **Two roles, two modes.** Landlord and tenant work on the same flat via an 8-character invite code (no look-alike characters). In *independent* mode a tenant documents the flat alone.
- **Property setup wizard.** Answer a few questions (layout, furnishing, renewal years) and MietProof generates the room list and checklist.
- **Photo quality gate.** Every photo is checked for blur and light before it is saved, so weak evidence never gets in. Video walkthroughs are split into frames and analysed too.
- **Locked, hashed inspections.** Locking a phase seals it with a SHA-256 hash over canonical JSON of all entries, meters/keys and lock time. The tenant sees the same hash and confirms.
- **Combined report.** If the tenant does not simply approve the landlord's Move-In, both reports are merged; the final status per item is decided by code, not by the model.
- **AI damage check (Gemini).** Before/after comparison with bounding boxes, cropped evidence, and repair plans that are range-checked (0.25–40 labour hours, known trades only).
- **Evidence rules.** A new damage can only be claimed if a Move-In photo documents the same area. Otherwise it is downgraded to "no Move-In baseline" and valued at €0. Landlord photos uploaded after the tenant submitted are stamped.
- **Fair deduction.** `max fair = quote × (lifespan − age) / lifespan`, following the Arbeiterkammer Wien example. Drill and dowel holes count as normal wear at €0.
- **Repair costs.** Web estimates count only with a source link and within ±25% of Austrian trade benchmarks; otherwise the (clearly labelled, unverified) benchmark is used.
- **Claims and disputes.** The landlord sends a claim line by line; the tenant accepts or disputes each line. A handover chat keeps the conversation in one place.
- **Settlement letter and PDF.** A neutral letter in German and English, and a client-side PDF handover protocol with before/after photos and both inspection hashes.

## How it works

```
1. Move-In        Landlord sets up the flat, photographs every room, locks it  →  SHA-256 hash
2. Shared report  Tenant opens the same flat, checks the record and hash, approves (or both reports are merged)
3. Move-Out       Same spots photographed again; tenant submits and locks their set
4. AI check       Gemini compares each pair and suggests: new damage / normal wear / unsure  →  a person accepts or rejects
5. Settlement     Confirmed new damage × remaining lifespan = fair maximum; letter (DE/EN) + PDF protocol
```

**Worked example** (from the demo seed): a washbasin repair quoted at €320, 10 years into a 30-year lifespan, gives a fair maximum of **€213.33**. A bedroom door at €450, 24 of 30 years used, gives **€90.00**.

### Lifespans and sources

Lifespans live in [`data/austrianLifespans.ts`](data/austrianLifespans.ts). Each one is shown in the app with its source and status:

| Status | Meaning | Examples |
|---|---|---|
| `verified_at` | Austrian source (Arbeiterkammer Wien) | Washbasin 30 y, interior door 30 y |
| `fallback_ch` | Swiss HEV/MV reference table, used where no Austrian figure was found | Wall paint 8 y, laminate 15 y, oven 15 y |
| `user_set` | Entered by the user, no source claimed | Vinyl floor, other items |

## Architecture

```
Browser (Next.js App Router, React 19, Tailwind 4)
 ├─ Camera / video capture → quality gate → resize → Supabase Storage (media bucket)
 ├─ Wizard, review, settlement, PDF (@react-pdf/renderer, rendered client-side)
 │
 └─ Next.js route handlers (app/api/*)
     ├─ ai/diff, ai/audit, ai/interrogate, ai/merge, ai/letter, ai/health, analyze-walkthrough
     │     └─ lib/ai/*  → Google Gen AI SDK (Gemini), JSON schemas validated with zod
     ├─ move-in/[id]/approve, move-out/[id], move-out/[id]/confirm, claims/[id], messages/[id]
     ├─ estimate-repair-cost, report/[id], tenants/[id], tenant/auth
     └─ image-proxy (same-origin, own Supabase storage only)
         │
         ▼
 Supabase Postgres (apartments, entries, findings, claims, messages, …) + DB trigger guards
```

Design rules that run through the code:

- **The model suggests, code decides.** Final statuses (`lib/engine/mergeRules.ts`), amounts (`lib/engine/zeitwert.ts`, `lib/costing.ts`) and evidence validity (`lib/engine/baseline.ts`) are deterministic and unit-tested.
- **AI failure is safe.** If Gemini is unavailable or returns invalid JSON, the app falls back to safe defaults and the user decides.
- **Server and database agree.** Workflow guards in `lib/engine/guards.ts` mirror the `mietproof_guard_entry` trigger from migration 010.

### Project layout

```
app/            Pages (landlord, tenant, apartment/[id]/…) and API route handlers
components/     UI by area: wizard, review, settlement, pdf, media, chat, shell
lib/engine/     Pure, tested business logic (hash, zeitwert, baseline, merge rules, guards, …)
lib/ai/         Gemini client, prompts, schemas, diff/audit/merge/letter/walkthrough
lib/db/         Supabase data access
lib/media/      Photo quality gate, resize, crop, upload
data/           Lifespans, room templates, checklist, legal text (DE/EN), demo seed
supabase/       schema.sql, migrations 002–011, seed.sql, demo walkthrough
scripts/        Seed, smoke, e2e and acceptance checks
```

## Getting started

### Prerequisites

- Node.js and npm
- A Supabase project
- A Google Gen AI (Gemini) API key

### 1. Install

```bash
git clone https://github.com/theaibro-eu/mietproof.git
cd mietproof
npm install
cp .env.example .env.local   # then fill in the values below
```

### 2. Environment variables

| Name | Purpose |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase anon key |
| `GEMINI_API_KEY` | Google Gen AI key (server only) |
| `GEMINI_MODEL` | Multimodal model id, default `gemini-4-hydrogen` |
| `NEXT_PUBLIC_DEMO_APARTMENT_ID` | Apartment id printed by the seed script |
| `SUPABASE_SERVICE_ROLE_KEY` | Server only, required for deleting tenants |

Check that your model id exists:

```bash
curl -s "https://generativelanguage.googleapis.com/v1beta/models?key=$GEMINI_API_KEY" | grep -o '"name": "models/gemini[^"]*"'
```

If it is not listed, set `GEMINI_MODEL` to a listed multimodal model; no code change is needed. Once the app is running, `GET /api/ai/health` confirms the model answers.

### 3. Database

In the Supabase **SQL editor**, run in this order:

1. `supabase/schema.sql` (tables, public `media` bucket and anon upload policy)
2. `supabase/migrations/002_property_layout.sql` through `supabase/migrations/011_handover_messages.sql`, in numeric order

### 4. Run

```bash
npm run dev      # http://localhost:3000
npm run build
npm start
npm run lint
```

### 5. Demo data (optional)

```bash
# Photos in public/demo/<room>-<itemKey>-in.jpg and -out.jpg (missing files are skipped)
npx tsx scripts/seed-demo.ts                                 # prints the apartment id
node --env-file=.env.local scripts/demo-handover.mjs <dir>   # shared handover demo, see supabase/DEMO_HANDOVER.md
```

Set `NEXT_PUBLIC_DEMO_APARTMENT_ID` to the printed id.

## Tests

```bash
npm test
```

13 test files, 107 tests (Vitest), covering the engine: hashing, Zeitwert, damage boxes, Move-In baseline rule, evidence stamping, completeness, workflow guards, property layout, wizard, repair plans, timeline, costing and AI response schemas.

End-to-end check against your own database and a running server:

```bash
npm run build && npm start
npx tsx scripts/e2e-check.ts
```

## Deploy

1. Push the repo and import it in Vercel.
2. Add the environment variables above.
3. Deploy, then open the URL → **Open demo flat** → **Report** → **Download PDF**.

## Limitations

- **Not legal advice.** The deduction is a non-binding calculation based on a linear method; a court or arbitration board may decide differently.
- **Hashes prove integrity, not authenticity.** They show that a record was not changed after locking; they are not a qualified electronic signature.
- **Lifespans are partly non-Austrian.** Only washbasin and interior door are from an Austrian source; others use a Swiss reference table and are labelled as such.
- **Trade benchmarks are unverified.** The fallback repair rates in `lib/austrianBenchmarks.ts` are not checked against a primary source and are shown as "unverified benchmark".
- **AI can be wrong.** It is used only for suggestions, and it can say "unsure". Every finding needs a person's confirmation.
- **Austria only.** Legal text and lifespans target Austrian tenancy law (ABGB, MRG).

## Roadmap

- Austrian primary sources for more lifespans and trade rates
- Qualified electronic signatures for the handover protocol
- Property-manager dashboard for many units
- Partner hand-off to tenant associations and arbitration boards with the PDF evidence bundle
- More regions (Germany next, with its own lifespan tables and law)

## Legal references used in the app

- § 1109 ABGB: the flat is returned in the condition received, except for normal wear
- § 1111 ABGB: the landlord must bring a damage claim in court within one year after handover
- § 16b MRG: the deposit is returned with interest after the lease ends, less justified claims
- [Arbeiterkammer Wien: deposit withheld](https://wien.arbeiterkammer.at/beratung/Wohnen/einzug-und-auszug/geldzurueck/Wenn_der_Vermieter_die_Kaution_zurueckhaelt.html), and OGH 2 Ob 73/10i on drill holes as normal wear
