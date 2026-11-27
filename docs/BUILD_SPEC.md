# MietProof: complete build spec for GitHub Copilot (Agent mode)

> **How to use this file.** Save it in the repo as `docs/BUILD_SPEC.md`. Open Copilot Chat, switch to **Agent** mode, and send:
> `Implement #file:docs/BUILD_SPEC.md completely. Work through the phases in order. After each phase run "npm run build" and "npm run test", fix every error before moving on, then tick the phase's checklist in this file.`

---

## 0. Rules for the coding agent (read first, follow always)

1. Build exactly what this spec says. Do not add features, pages, auth, or dependencies that are not listed.
2. Work phase by phase (section 11). After each phase run `npm run build` and `npm run test` and fix all errors before continuing.
3. Never invent API methods. If you are unsure of an SDK signature, open the installed type definitions in `node_modules/<package>/dist/*.d.ts` and use what is there.
4. The LLM never calculates money and never invents prices. All numbers come from user input and `lib/engine/zeitwert.ts`.
5. AI only **suggests**. Nothing an AI returns is saved until the user taps **Accept**.
6. All lifespan numbers come only from `data/austrianLifespans.ts` (section 7). Never add a lifespan number from your own knowledge.
7. Keep `lib/ai`, `lib/engine`, `lib/media`, `lib/db` and `data` free of React and page imports.
8. TypeScript strict mode. No `any`. Every API route validates its input with zod and returns `{ error: string }` with a 4xx/5xx status on failure.
9. Every user-facing string is in English with the German legal term in brackets where useful, e.g. "Normal wear (gewöhnliche Abnützung)".

---

## 1. What MietProof is

A web app that replaces the €100+/hour expert in an Austrian apartment handover and deposit (Kaution) settlement:

1. **Inspector:** guided Move-In and Move-Out photo inspection; weak photos are rejected before upload.
2. **Tenancy advisor:** AI compares the locked Move-In photo with the Move-Out photo and suggests *pre-existing*, *normal wear* (€0) or *new damage*.
3. **Appraiser:** deterministic depreciated-value (Zeitwert) calculator with cited lifespan sources.
4. **Legal clerk:** neutral settlement letter (DE/EN) and a PDF handover protocol with SHA-256 hashes.

Users: one tenant or small landlord on a phone, possibly older. The jury will test the live Vercel URL with no login.

---

## 2. Simplicity rules (the UX contract)

The whole app must be usable with the fewest possible taps. Enforce these:

- **No login, no settings, no menus.** One header bar: app name, current role chip (tap to switch), "Start over" link.
- **Auto-save everything.** There is no Save button anywhere. Every change writes to Supabase immediately (debounce text by 600 ms).
- **One task per screen**, one big primary button at the bottom (`Next room`, `Lock Move-In`, `Create letter`, `Download PDF`).
- **Camera opens directly** with one tap: `<input type="file" accept="image/*" capture="environment">`. After capture: quality gate → upload → done, automatically. No preview-then-confirm step.
- **Yes/No checks** are two big side-by-side buttons; one tap answers.
- **AI runs automatically** after each Move-Out photo upload. The suggestion appears inline with two buttons: **Accept** and **Change** (Change cycles Pre-existing → Normal wear → New damage). A single **Accept all** button exists on the review screen.
- **Senior-friendly:** body text ≥ 18px, buttons ≥ 48px tall and full-width on mobile, contrast ≥ 4.5:1, no tables on screens (cards only; the PDF may use tables), no nested navigation, no icons without text labels.
- Progress shown as "Room 2 of 5" text plus a simple bar.

**Target tap count for the demo:** Home → role (1) → per item: photo (1) + check (1) → Next room (1) → Lock (2 including confirm) → Move-Out the same → Accept all (1) → Settlement: two numbers per damage → Create letter (1) → Download PDF (1).

---

## 3. Tech stack (exact)

```bash
npx create-next-app@latest mietproof --ts --tailwind --eslint --app --no-src-dir --import-alias "@/*"
cd mietproof
npx shadcn@latest init -d
npx shadcn@latest add button card input textarea badge tabs progress alert dialog
npm i @supabase/supabase-js @google/genai @react-pdf/renderer zod
npm i -D vitest
```

- Add `"test": "vitest run"` to `package.json` scripts.
- Next.js App Router, TypeScript, Tailwind, shadcn/ui.
- Supabase: Postgres + public Storage bucket `media`. **No auth, no RLS.**
- Google Gen AI SDK `@google/genai` only. **Never** install `@google/generative-ai` (deprecated).
- `@react-pdf/renderer` runs **only in the browser** (section 9).
- In route handlers and pages, dynamic `params` are a Promise in current Next.js: in server files use `const { id } = await params`; in client components use `useParams()`.

### Environment (`.env.example`)

```
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
GEMINI_API_KEY=
GEMINI_MODEL=gemini-4-hydrogen
```

`GEMINI_MODEL` is read in one place (`lib/ai/client.ts`). Before building AI features, the team verifies the model id responds:
`curl -s "https://generativelanguage.googleapis.com/v1beta/models?key=$GEMINI_API_KEY" | grep -o '"name": "models/gemini[^"]*"'`
If `gemini-4-hydrogen` is not listed, set `GEMINI_MODEL` to a listed multimodal model (e.g. `gemini-4-argon` or `gemini-3.8-flash`). No code change needed.

---

## 4. Folder structure (create exactly this)

```
app/
  layout.tsx                         root layout, 18px base, header with role chip
  globals.css
  page.tsx                           Home: role buttons + "Open demo flat"
  apartment/[id]/
    page.tsx                         Overview: 4 big step cards with status
    [phase]/[room]/page.tsx          Wizard room screen (phase = move_in | move_out)
    [phase]/review/page.tsx          Review: completeness banner; lock (move_in) or AI accept-all + sign (move_out)
    settlement/page.tsx              Zeitwert calculator + letter
    report/page.tsx                  PDF preview + download
  api/ai/interrogate/route.ts        photo quality interrogation
  api/ai/diff/route.ts               before/after classification
  api/ai/audit/route.ts              cross-room audit
  api/ai/letter/route.ts             letter prose (DE + EN)
  api/report/[id]/route.ts           aggregated JSON for PDF
components/
  ui/                                shadcn (generated)
  role/RoleToggle.tsx
  wizard/WizardProgress.tsx  wizard/RoomStep.tsx  wizard/FunctionalCheck.tsx  wizard/MetersKeysStep.tsx
  media/CameraCapture.tsx  media/BeforeAfterPair.tsx  media/RetakeNotice.tsx
  review/DiffSuggestionCard.tsx  review/CompletenessBanner.tsx  review/LockButton.tsx
  settlement/ZeitwertRow.tsx  settlement/SavingsSummary.tsx  settlement/LetterPreview.tsx
  pdf/HandoverReportDoc.tsx  pdf/PdfDownloadButton.tsx  pdf/PdfDownloadLoader.tsx
lib/
  ai/client.ts  ai/schemas.ts  ai/prompts.ts  ai/image.ts  ai/interrogate.ts  ai/diff.ts  ai/audit.ts  ai/letter.ts
  engine/zeitwert.ts  engine/completeness.ts  engine/hash.ts  engine/canonicalJson.ts
  engine/zeitwert.test.ts  engine/completeness.test.ts  engine/hash.test.ts
  media/qualityGate.ts  media/videoThumbnail.ts  media/resize.ts  media/upload.ts
  db/supabase.ts  db/apartments.ts  db/inspections.ts
  session/activeApartment.ts  session/role.ts
data/austrianLifespans.ts  data/defaultChecklist.ts  data/legalText.ts  data/demoSeed.ts
types/mietproof.ts
supabase/schema.sql  supabase/seed.sql
scripts/seed-demo.ts
public/demo/                         demo photos (team adds them, see section 10)
```

Room slugs must never be `review` (the static `review` route would shadow them).

---

## 5. Data model

### `supabase/schema.sql` (run in Supabase SQL editor)

```sql
create extension if not exists pgcrypto;

create table apartments (
  id uuid primary key default gen_random_uuid(),
  label text not null default 'My apartment',
  address text,
  created_at timestamptz not null default now(),
  move_in_locked_at timestamptz,
  move_in_hash text,
  move_out_locked_at timestamptz,
  move_out_hash text,
  final_pdf_hash text
);

create table entries (
  id uuid primary key default gen_random_uuid(),
  apartment_id uuid not null references apartments(id) on delete cascade,
  phase text not null check (phase in ('move_in','move_out')),
  room text not null,
  item_key text not null,
  photo_url text,
  video_url text,
  video_thumb_url text,
  check_ok boolean,
  note text,
  ai_classification text check (ai_classification in ('PRE_EXISTING','NORMAL_WEAR','NEW_DAMAGE')),
  ai_description text,
  ai_reasoning text,
  classification text check (classification in ('PRE_EXISTING','NORMAL_WEAR','NEW_DAMAGE')),
  confirmed boolean not null default false,
  lifespan_key text,
  repair_quote_eur numeric(10,2),
  item_age_years numeric(5,1),
  updated_at timestamptz not null default now(),
  unique (apartment_id, phase, room, item_key)
);

create table meters_keys (
  apartment_id uuid not null references apartments(id) on delete cascade,
  phase text not null check (phase in ('move_in','move_out')),
  electricity_kwh numeric, gas_m3 numeric, water_m3 numeric,
  keys_count int, keys_confirmed boolean not null default false,
  primary key (apartment_id, phase)
);

alter table apartments disable row level security;
alter table entries disable row level security;
alter table meters_keys disable row level security;

insert into storage.buckets (id, name, public) values ('media','media', true)
on conflict (id) do nothing;
create policy "demo read media"   on storage.objects for select to anon using (bucket_id = 'media');
create policy "demo upload media" on storage.objects for insert to anon with check (bucket_id = 'media');
```

### `types/mietproof.ts`

Define: `Role = 'tenant' | 'landlord'`, `Phase = 'move_in' | 'move_out'`, `Classification = 'PRE_EXISTING' | 'NORMAL_WEAR' | 'NEW_DAMAGE'`, `Apartment`, `Entry`, `MetersKeys` (camelCase mirrors of the tables), `ChecklistRoom`, `ChecklistItem`, `LifespanEntry`, `ZeitwertLine`, `CompletenessIssue`, `AuditFinding`, `ReportPayload`. DB helpers map snake_case ↔ camelCase.

---

## 6. Checklist (`data/defaultChecklist.ts`)

Rooms in order, slug → items. Each item: `{ key, label, kind: 'photo' | 'check' | 'photo+check', lifespanKey? }`.

- `kitchen`: overview photo; stove works (check); sink & faucet (photo+check, lifespanKey `washbasin`); worktop (photo); floor (photo, lifespanKey `floor_user`).
- `bathroom`: overview photo; washbasin (photo+check, `washbasin`); toilet flushes (check); shower/bath (photo); tiles (photo); window opens (check).
- `bedroom`: overview photo; walls (photo, `wall_paint`); floor (photo, `floor_user`); window opens (check); door (photo+check, `interior_door`).
- `living-room`: overview photo; walls (photo, `wall_paint`); floor (photo, `floor_user`); window opens (check); door (photo+check, `interior_door`).
- `meters-keys`: handled by `MetersKeysStep` (electricity, gas, water, keys count, keys confirmed).

Required for completeness: every `photo` item has `photoUrl`, every `check` item has `checkOk !== null`, meters have at least electricity, `keysConfirmed === true`.

---

## 7. Cited domain data (`data/austrianLifespans.ts`). Use these values only.

Each entry: `{ key, label, years: number | null, status: 'verified_at' | 'fallback_ch' | 'user_set', sourceName, sourceUrl, note }`.

| key | label | years | status | sourceName | sourceUrl |
|---|---|---|---|---|---|
| washbasin | Washbasin / sink | 30 | verified_at | Arbeiterkammer Wien | https://wien.arbeiterkammer.at/beratung/Wohnen/einzug-und-auszug/geldzurueck/Wenn_der_Vermieter_die_Kaution_zurueckhaelt.html |
| interior_door | Interior door | 30 | verified_at | Arbeiterkammer Wien | (same as above) |
| wall_paint | Wall paint | 8 | fallback_ch | HEV/MV Schweiz Lebensdauertabelle | https://www.comparis.ch/immobilien/umzug/tipps/lebensdauertabelle-mieterschaeden |
| laminate | Laminate floor | 15 | fallback_ch | HEV/MV Schweiz Lebensdauertabelle | (comparis URL) |
| parquet_solid | Solid parquet (glued) | 40 | fallback_ch | HEV/MV Schweiz Lebensdauertabelle | (comparis URL) |
| stove_oven | Stove / oven | 15 | fallback_ch | HEV/MV Schweiz Lebensdauertabelle | (comparis URL) |
| fridge | Fridge (freestanding) | 15 | fallback_ch | HEV/MV Schweiz Lebensdauertabelle | (comparis URL) |
| dishwasher | Dishwasher | 15 | fallback_ch | HEV/MV Schweiz Lebensdauertabelle | (comparis URL) |
| floor_user | Floor (vinyl or other) | null | user_set | User input | "" |

UI rule: next to every lifespan show its status as text: "Austrian source (AK Wien)", "Swiss reference table" or "Entered by you". When `years` is null the user must type a lifespan before the row computes. In Austria faded wall paint is normally *normal wear*; the wall_paint lifespan is only used if a user marks real paint damage.

### `data/legalText.ts`

Export constants (DE and EN) for:
- § 1109 ABGB: tenant returns the flat in the condition received, minus normal wear. Link `https://www.jusline.at/gesetz/abgb/paragraf/1109`.
- § 1111 ABGB: tenant liable for damage caused by fault; landlord must claim in court within **one year** after handover. Link `https://www.jusline.at/gesetz/abgb/paragraf/1111`.
- § 16b MRG: deposit returned with interest without delay after the lease ends, minus justified claims. Link `https://www.jusline.at/gesetz/mrg/paragraf/16b`.
- Normal wear examples (drill/dowel holes, paint no longer fresh = €0): source AK Wien link above; OGH 2 Ob 73/10i.
- Zeitwert method: linear, as in AK Wien's example (10 of 30 years used → pay 2/3).
- Disputes: "Schlichtungsstelle (Klagenfurt: Abteilung Zivilrecht, Theaterplatz 3) or Bezirksgericht".
- Disclaimer: "MietProof prepares documentation and a non-binding calculation. It is not legal advice. Hashes make later changes detectable; they do not make the document legally binding."

---

## 8. Logic, module by module

### `lib/engine/zeitwert.ts` (pure, tested)

```
maxFairDeduction(quoteEur, ageYears, lifespanYears) =
  round2( quoteEur * Math.max(0, (lifespanYears - ageYears) / lifespanYears) )
```
- Throw on `quoteEur < 0`, `ageYears < 0`, `lifespanYears <= 0`.
- `computeLines(entries, lifespans)` returns `ZeitwertLine[]` for confirmed `NEW_DAMAGE` entries: `{ entryId, label, quoteEur, ageYears, lifespanYears, ratioRemaining, maxFairEur, savedEur = quote - maxFair, sourceName, sourceUrl, status }`.
- `totals(lines)` → `{ demandEur, maxFairEur, savedEur }`.
- Tests: (100, 10, 30) → 66.67; (100, 30, 30) → 0; (100, 40, 30) → 0; (250, 0, 15) → 250; invalid inputs throw.

### `lib/engine/canonicalJson.ts` + `hash.ts`
- `canonicalJson(value)`: JSON with object keys sorted recursively, no whitespace.
- `sha256Hex(input: string | ArrayBuffer)` using `crypto.subtle.digest('SHA-256', …)`; works in browser and Node 18+.
- `phaseHash(apartmentId, phase, entries, metersKeys, lockedAtIso)` = sha256 of canonicalJson of exactly those fields (exclude `updatedAt`).
- Test: same input in different key order → same hash.

### `lib/engine/completeness.ts`
`checkCompleteness(phase, checklist, entries, metersKeys, aiFindings?)` → `CompletenessIssue[]`, each `{ room, itemKey?, message, fixHref }` where `fixHref = /apartment/{id}/{phase}/{room}#{itemKey}`. In `move_out`, also an issue for any entry with a photo whose classification is not `confirmed`. Tests for: missing photo, blank meter, unconfirmed keys, all complete → [].

### `lib/media/*` (browser only)
- `resize.ts`: draw to canvas, longest side 1600px, JPEG quality 0.85 → Blob. Run before gate and upload.
- `qualityGate.ts`: downscale to 256px wide grayscale; brightness = mean luminance (0–255); blur = variance of 3×3 Laplacian. Fail if brightness < 40 ("Too dark: turn on the light") or > 225 ("Too bright: avoid direct light") or blur variance < `BLUR_MIN = 60` ("Blurry: hold still and tap to focus"). Export thresholds as constants for tuning.
- `videoThumbnail.ts`: reject if duration > 15 s or size > 20 MB; seek to 0.5 s, draw frame to canvas, return JPEG Blob.
- `upload.ts`: `supabase.storage.from('media').upload(path, blob, { contentType, upsert: true })`, path `${apartmentId}/${phase}/${room}/${itemKey}-${Date.now()}.jpg`; return `getPublicUrl(path).data.publicUrl`. Uploads go **directly from the browser**, never through an API route.

### `lib/ai/*` (server only)
- `client.ts`: `export const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY! }); export const MODEL = process.env.GEMINI_MODEL ?? 'gemini-4-hydrogen';`
- `image.ts`: `urlToInlinePart(url)` fetches the public Supabase URL server-side and returns `{ inlineData: { mimeType, data: base64 } }`. Only accept URLs starting with `NEXT_PUBLIC_SUPABASE_URL`. Videos are never sent to the AI; send the thumbnail.
- Call pattern for every AI function:
  ```ts
  const res = await ai.models.generateContent({
    model: MODEL,
    contents: [{ role: 'user', parts: [{ text: prompt }, imagePartA, imagePartB] }],
    config: { systemInstruction, responseMimeType: 'application/json', responseJsonSchema: SCHEMA, temperature: 0.2 },
  });
  const parsed = ZodSchema.parse(JSON.parse(res.text ?? ''));
  ```
  If the installed SDK's `GenerateContentConfig` type has no `responseJsonSchema`, check its `.d.ts` and use the field it defines for a JSON schema (e.g. `responseSchema` or `responseFormat`). Keep `SCHEMA` as plain JSON-schema objects in `schemas.ts` (type, properties, required, enum only) and validate every response with the matching zod schema. On parse failure retry once, then return a safe fallback.
- `interrogate.ts`: input image + room + item label. Output `{ ok: boolean, issue: 'BLURRY'|'DARK'|'TOO_CLOSE'|'NO_CONTEXT'|null, retakeInstruction: string }`. Prompt: judge only whether the photo is usable as handover evidence (whole object visible, some surrounding context, scale reference for damage). Fallback on error: `{ ok: true, issue: null, retakeInstruction: '' }` (never block the user because the AI failed).
- `diff.ts`: input Move-In image, Move-Out image, item label, user note. Output `{ classification, neutralDescription, reasoning, confidence: 'low'|'medium'|'high' }`. System prompt: neutral Austrian handover-protocol language; normal wear from ordinary use (e.g. drill holes, faded paint, light traces of use) is NORMAL_WEAR; anything visible in the Move-In photo is PRE_EXISTING; only clear new damage beyond normal use is NEW_DAMAGE; when unsure choose NORMAL_WEAR with confidence low; never mention money. Fallback on error: `{ classification: 'NORMAL_WEAR', confidence: 'low', neutralDescription: note, reasoning: 'AI unavailable – please decide' }`.
- `audit.ts`: input all move_out entries (room, item, classification, description, note, checkOk) as text. Output `{ findings: [{ room, itemKey, message }] }`, only logical contradictions across rooms. Fallback `{ findings: [] }`.
- `letter.ts`: input role, apartment label, totals and lines **already computed**. Output `{ de: { intro, closing }, en: { intro, closing } }` (prose only). The letter body (table of items, amounts, sources, legal citations) is assembled **in code** from `ZeitwertLine[]` and `legalText`, so no number ever comes from the AI.

### API routes
Each: `export async function POST(req: Request)`, zod-validate body, call the lib function, return `Response.json(result)`. Set `export const maxDuration = 30`. `api/report/[id]` is `GET` and returns `ReportPayload`: apartment, both phases' entries grouped by room, meters/keys, Zeitwert lines + totals, hashes, legal text, generatedAt.

### `lib/db/*`
- `supabase.ts`: one `createClient(NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY)` used by both browser and server.
- `apartments.ts`: `createApartment`, `getApartment`, `lockPhase(id, phase, hash, lockedAt)` (refuse if already locked).
- `inspections.ts`: `getEntries(id, phase)`, `upsertEntry(partial)` on the unique key, `getMetersKeys`, `upsertMetersKeys`, `confirmClassification(entryId, classification)`, `acceptAll(id)`.
- Writes to a locked phase must throw `PhaseLockedError`; the UI shows the phase read-only.

### Session (`lib/session/*`)
`localStorage` keys `mietproof.apartmentId` and `mietproof.role`; wrap access in try/catch.

---

## 9. Screens

1. **Home `/`**: Title "MietProof", one-line promise "Fair deposit settlement in Austria, documented in minutes". Two huge buttons: **I'm the tenant**, **I'm the landlord** (each creates an apartment, stores id + role, goes to `/apartment/{id}`). Below: **Open demo flat (Klagenfurt)** and, if a stored id exists, **Continue my apartment**.
2. **Overview `/apartment/[id]`**: four stacked cards with status text and one button each: Move-In (Start / Continue / Locked ✓ + short hash), Move-Out (disabled until Move-In locked), Settlement (disabled until Move-Out signed), Report.
3. **Room `/apartment/[id]/[phase]/[room]`**: `WizardProgress`, room title, one card per item. Photo item: big **Take photo** button; after capture show the thumbnail with "✓ Saved" or a `RetakeNotice`. In move_out, `BeforeAfterPair` shows the locked Move-In photo on the left, and after upload the AI runs automatically: first interrogate (if not ok → RetakeNotice with the AI instruction), then diff → `DiffSuggestionCard` with **Accept** / **Change**. Check items: **Yes, works** / **No** buttons. Optional note field (collapsed under "Add note"). Optional "Add short video" link for check items. Bottom: **Next room** (last room → review). If the phase is locked everything is read-only.
4. **Review `/apartment/[id]/[phase]/review`**: run `checkCompleteness` (+ audit in move_out). `CompletenessBanner`: red **Resolve first** with a list of fix links, or green **Ready to sign**. move_in: **Lock Move-In** → confirm dialog ("After locking, Move-In can't be edited") → compute hash → `lockPhase` → show hash. move_out: **Accept all suggestions**, then **Sign Move-Out** (same lock + hash), then go to settlement.
5. **Settlement**: one `ZeitwertRow` per confirmed NEW_DAMAGE entry: before/after thumbnails, **Repair quote or demand (€)**, **Item age (years)**, lifespan picker prefilled from the item's `lifespanKey` with its source status, live result. `SavingsSummary` with three big numbers: Demand, Maximum fair deduction, Saved. Role framing: tenant → "Maximum you should pay"; landlord → "Maximum you can legally claim". Show "Landlord must claim in court by {moveOutLockedAt + 1 year}" (§ 1111 ABGB). **Create letter** → `LetterPreview` with DE/EN tabs and a Copy button.
6. **Report**: summary + `PdfDownloadLoader`. After download, show the final PDF SHA-256 on screen and save it to `apartments.final_pdf_hash`.

### PDF (strictly client-side)
- `PdfDownloadLoader.tsx`: `'use client'`; `const PdfDownloadButton = dynamic(() => import('./PdfDownloadButton'), { ssr: false });`
- `PdfDownloadButton.tsx`: `'use client'`; fetch `/api/report/{id}`, `const blob = await pdf(<HandoverReportDoc data={payload} />).toBlob()`, hash the blob's ArrayBuffer, trigger download via an object URL, show hash.
- `HandoverReportDoc.tsx` (`Document`, `Page`, `View`, `Text`, `Image`, `Link`, `StyleSheet` from `@react-pdf/renderer`): cover (title "Wohnungsübergabeprotokoll / Handover protocol", address, dates, role), per room: side-by-side Move-In/Move-Out photos with classification + neutral description, video thumbnails with clickable links, meters & keys, Zeitwert table with source per line, totals, Move-In and Move-Out SHA-256 hashes, witness (Zeuge) and two signature lines, disclaimer from `legalText`. The PDF does not contain its own hash.

---

## 10. Demo seed (`data/demoSeed.ts`, `scripts/seed-demo.ts`, `supabase/seed.sql`)

- Demo apartment: label "Demo flat Klagenfurt", address "Demo-Gasse 1, 9020 Klagenfurt" (clearly fictional), Move-In locked with a real computed hash, Move-Out filled with: drill holes in living-room wall (NORMAL_WEAR), cracked bathroom washbasin (NEW_DAMAGE, quote €320, age 10 years → max fair €213.33), scratched bedroom door (NEW_DAMAGE, quote €450, age 24 years → €90.00), kitchen worktop stain present at Move-In (PRE_EXISTING).
- The team puts real photos in `public/demo/` named `<room>-<itemKey>-in.jpg` and `<room>-<itemKey>-out.jpg`. `scripts/seed-demo.ts` (run with `npx tsx scripts/seed-demo.ts`, using `.env.local`) uploads them to the `media` bucket, inserts rows, computes the Move-In hash with `lib/engine/hash.ts`, and prints the apartment id. If a photo file is missing, skip it with a warning.
- **Open demo flat** on Home loads this apartment id from `NEXT_PUBLIC_DEMO_APARTMENT_ID` (add to `.env.example`).

---

## 11. Build phases and acceptance checks

- [x] **Phase 1, foundation:** scaffold, types, data files, schema.sql, Supabase client, session helpers, layout with role chip. ✔ `npm run build` passes.
- [x] **Phase 2, engine:** zeitwert, canonicalJson, hash, completeness + vitest tests. ✔ `npm run test` passes with the cases in section 8.
- [x] **Phase 3, Move-In:** Home, Overview, Room wizard, media resize/gate/upload, meters/keys, review, lock + hash. ✔ Can complete Move-In on a phone and see the hash; Move-In becomes read-only.
- [x] **Phase 4, Move-Out + AI:** interrogate, diff, audit routes; BeforeAfterPair, DiffSuggestionCard, Accept all, sign. ✔ Uploading a photo shows a suggestion; nothing is saved until Accept.
- [x] **Phase 5, Settlement:** ZeitwertRow, SavingsSummary, claim deadline, letter route + LetterPreview. ✔ Demo numbers: €320/10y/30y → €213.33; €450/24y/30y → €90.00.
- [x] **Phase 6, Report:** report API, PDF doc, client download, final hash. ✔ `npm run build` has no SSR errors; PDF opens with photos and hashes.
- [ ] **Phase 7, demo + deploy:** seed script, README (setup, env, seed, deploy to Vercel with the four env vars). ✔ Fresh browser opens the Vercel URL → Open demo flat → Download PDF works.

## 12. Out of scope (do not build)
Auth, RLS, chat, contract PDF analysis, payments, email sending, i18n framework (two hard-coded languages only in the letter and PDF), offline mode, admin pages.
