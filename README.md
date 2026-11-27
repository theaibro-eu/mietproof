# MietProof

Fair deposit settlement in Austria, documented in minutes. Guided Move-In/Move-Out photo inspection, AI before/after suggestions (you always accept), a deterministic depreciated-value (Zeitwert) calculator with cited lifespans, a DE/EN settlement letter and a client-side PDF handover protocol with SHA-256 hashes.

> MietProof prepares documentation and a non-binding calculation. It is not legal advice.

## 1. Setup

```bash
npm install
cp .env.example .env.local   # then fill in the values
npm run dev                  # http://localhost:3000
npm run test                 # engine tests (vitest)
npm run build
```

## 2. Supabase

1. Create a Supabase project.
2. Open **SQL editor** and run `supabase/schema.sql` (tables, RLS off, public `media` bucket + anon upload policy).
3. Then run `supabase/migrations/002_property_layout.sql` and `supabase/migrations/003_roles_codes_accounts.sql` (both safe to re-run).
4. Copy the project URL and anon key into `.env.local`.
5. Optional end-to-end check against your database and a running server: `npm run build && npm start`, then `npx tsx scripts/e2e-check.ts`.

## 3. Environment variables

| Name | Purpose |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase anon key |
| `GEMINI_API_KEY` | Google Gen AI key (server only) |
| `GEMINI_MODEL` | Multimodal model id, default `gemini-4-hydrogen` |
| `NEXT_PUBLIC_DEMO_APARTMENT_ID` | id printed by the seed script |

Check that your model id exists:

```bash
curl -s "https://generativelanguage.googleapis.com/v1beta/models?key=$GEMINI_API_KEY" | grep -o '"name": "models/gemini[^"]*"'
```

If it isn't listed, set `GEMINI_MODEL` to a listed multimodal model. No code change needed. If the AI fails, the app falls back to safe defaults and you decide yourself.

## 4. Demo seed

1. Put photos in `public/demo/` named `<room>-<itemKey>-in.jpg` and `<room>-<itemKey>-out.jpg`
   (e.g. `bathroom-washbasin-out.jpg`). Missing files are skipped with a warning.
2. Run `npx tsx scripts/seed-demo.ts`. It uploads the photos, writes all rows, locks Move-In and Move-Out with real hashes, and prints the apartment id.
3. Set `NEXT_PUBLIC_DEMO_APARTMENT_ID` to that id.

Demo numbers: washbasin €320, 10 of 30 years → **€213.33**; bedroom door €450, 24 of 30 years → **€90.00**.

## 5. Deploy to Vercel

1. Push the repo and import it in Vercel.
2. Add the five environment variables above (the four from the spec plus the demo id).
3. Deploy. Open the URL → **Open demo flat** → **Report** → **Download PDF**.
