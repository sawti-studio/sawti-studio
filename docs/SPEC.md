# Vela Voice Studio — how the platform is meant to work

This is the reference the code is measured against. When a change does not fit
here, the change is wrong or this file is out of date; fix one of them on purpose.

## What it is

An Arabic-first voiceover studio. A signed-in user writes text, picks a voice and
a performance tone, and gets audio. A user may clone their own voice once and use
it like any library voice. The owner can add voices, tones and keys at any time.

Languages: Arabic (default, right to left) and English. The interface is fully
translated in both; the language is stored per user (`users.lang`) and applied on
boot. Voice names and inline style markers keep their own script.

## Roles

| role | can |
| --- | --- |
| visitor | see the landing page, sign up, sign in |
| user | generate, keep 30 days of history, clone once, pick any library voice |
| admin | everything a user can, plus the admin panel: voices, tones, users, engine keys, quota resets |
| owner | one account, unlimited quota, the only account that manages engine keys |

`users.can_clone` gates cloning per account. `users.blocked` stops sign-in.

## Pages

- `/` landing: what the studio does, one call to action.
- `/studio` the studio: voice picker, tone, speed, text editor, generate, player.
- `/library` every voice the account can use, with previews.
- `/voice` the account's own cloned voice, its sample, and cloning status.
- `/clone` recording and upload flow, consent, one clone per account.
- `/history` every generation, its audio, tags, and download.
- `/settings` account, keys, language, sign out.
- `/admin` voices, tones, users, quota, engine state.

Empty states are first-class: every list says what it is and what to do next, and
no control ever leads to a blank page.

## Limits

- Daily characters: `users.daily_chars`, default 3,000 for a new account.
- Daily generations: 10 per account, alongside the character budget.
- Owner account: unlimited on both.
- Both budgets reset at 10:00 Cairo time.
- Text per generation: capped by the engine's segment size (3,000 characters per
  segment, several segments allowed), and 8,000 characters for text enhancing.
- History retention: 30 days for audio and rows; a cloned voice and its sample
  live as long as the voice exists.

## Engine contract

The Worker never speaks a vendor API directly for cloning; it speaks this contract,
and the engine can be a Colab notebook, a Modal app or a hosted endpoint.

    GET  /health
      -> 200 {"ok": true}

    POST /speak
      {"key": "<shared key>", "text": "<text>",
       "ref_audio_b64": "<wav/mp3 bytes>", "ref_text": "<optional transcript>",
       "language": "ar" | "en", "num_step": <int>}
      -> 200 {"wav_b64": "...", "sr": 24000}
      -> 200 {"error": "<message>"} on failure (never a 500 with a stack)

The shared key is `SAWTI_TTS_KEY`. The engine registers its own URL with
`POST /api/engine/url` (header `x-engine-key`), which the Worker verifies by
calling `/health` before storing it in `settings.tts_url`. A five-minute cron
probes that URL and stores `settings.engine_state`, so "engine down" is a state
the interface can show rather than an error a user discovers.

When the engine is down the studio says so in one plain sentence, keeps the
user's text, and resumes on its own; no raw error, stack or provider message ever
reaches a user.

## Publishing rules

- A voice is either a library voice (`is_library = 1`, visible to everyone) or
  private to its owner. Only the admin panel changes that.
- A library voice needs a preview before it is useful; a voice without one is
  marked as such rather than shown as ready.
- Nothing reaches the live hostname unverified: deploy to the staging Worker,
  run the language gate and the smoke checks there, then promote.
- `node scripts/i18n-gate.mjs` must exit 0 before a deploy is promoted. It fails
  on Arabic rendered in English mode, on Latin interface text in Arabic mode, and
  on glyphs the font cannot draw.

## Data

Postgres (Neon) through the Worker's own query layer: `users`, `voices`, `clones`,
`generations`, `tones`, `voice_previews`, `settings`, `keys`, `sessions`, `tags`.
Audio is stored as bytes in Postgres and served through `/audio/:id` behind the
session check. Keys are encrypted with AES-256-GCM before they are stored and are
never returned to a browser.
