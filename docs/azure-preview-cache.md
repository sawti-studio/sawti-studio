# Azure voices: preview cache plan

The owner's Azure account is coming. Azure bills per synthesized character, so a
preview must be paid for exactly once per voice, and never again while the site runs.

## What exists already

- `voice_previews(voice_id, audio_id, created_at)` maps a library voice to one stored
  audio file. `/api/voice/<id>/preview` serves it and reports `cached: true`.
- `POST /api/admin/previews` builds missing previews a few at a time and is safe to
  re-run: it only selects voices with no row.
- Play buttons on studio and library cards call the preview endpoint, so a user
  auditioning a voice never spends quota and never triggers a synthesis.

## Steps when the key lands

1. Put the key and region in Worker secrets: `AZURE_SPEECH_KEY`, `AZURE_SPEECH_REGION`.
2. Flip the flag: `INSERT INTO settings(key,value) VALUES('azure_enabled','1') ON CONFLICT(key) DO UPDATE SET value=excluded.value`.
3. `GET /api/admin/azure` should read `ready: true`. It lists the 32 Arabic voices and
   the 16 locales, and nothing is created before the flag is on.
4. `POST /api/admin/azure/seed` inserts the 32 voices (`provider='azure'`,
   `provider_voice_id='ar-EG-SalmaNeural'`, dialect from the locale map, gender, Arabic
   name, `is_library=1`). Re-running it skips existing ids.
5. `POST /api/admin/previews` repeatedly (each call does up to 3) until `remaining: 0`.

## Cost of the preview set

32 voices, one line per voice of about 60 characters, dialect-correct per locale
(`AZURE_PREVIEW_LINES`). That is roughly 2,000 characters for the whole Arabic library,
about $0.03 at list neural pricing. It is paid once. The files live in `audio_files` and
are exempt from the 30-day clip purge, exactly like clone samples, because they are
library assets rather than user generations.

## Rules that keep it cheap

- Previews are cached, never re-synthesized per user. `/api/voice/<id>/preview` returns
  `cached: true` and a stored URL.
- The batch builder is the only path that can spend Azure characters on previews, and it
  is admin-only.
- Adding a voice later means one seed call and one preview call, not a rebuild.
- If a voice is removed, its preview row goes with it, and the audio file is purged by
  the same retention job that clears unused previews.
