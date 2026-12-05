# Preview pipeline: one run fills the whole library

## How it works

`scripts/preview-fill.mjs` walks the library and fills every voice that has no
preview yet. One call to `/api/admin/previews` takes the next few voices with no
`voice_previews` row, synthesizes one short line on each, stores the audio in
`audio_files`, and writes the row the card's play button reads. That row is the
sample pointer: no separate step, no second place to keep in sync.

Resumable by construction: the query only ever selects voices with no row, so a
stopped run keeps everything it built, and the next run continues from there.
Running it twice in a row is harmless.

```
SAWTI_COOKIE="sawti_session=..." node scripts/preview-fill.mjs
```

- `SAWTI_BASE` defaults to the live site.
- `PREVIEW_BATCH` voices per request (default 3, the endpoint's cap).
- `PREVIEW_MAX_MINUTES` wall clock guard (default 90).
- Exit 0 means the library is complete. Exit 3 means the builder reserved the day's
  Gemini requests for generation and the run should resume after the 10:00 Cairo reset.
  Exit 4 means the time guard tripped; re-run to continue.

## Cost of filling all 134, measured against Google's price list

Price source: https://ai.google.dev/gemini-api/docs/pricing, gemini-3.8-flash-tts,
paid tier, standard, read on 5 December 2026.

- Audio output: $9.00 per 1M audio tokens through 31 December 2026, which the same page
  states as $0.00225 per 10 seconds of audio. From 1 January 2027 it doubles to $18.00
  per 1M, or $0.0045 per 10 seconds.
- Text input: $0.50 per 1M tokens through 31 December 2026.

Per sample: the preview line is 41 Arabic characters, about 4 seconds of speech.

- Audio per sample: 4 s / 10 s x $0.00225 = $0.0009
- Text per sample: about 20 tokens x $0.50 / 1M = $0.00001
- 134 samples: 5,494 characters total, about $0.12
- After 1 January 2027: about $0.24

So the whole library costs about twelve cents on a paid key, once. The free key is not
a slower version of this; it is a hard ten requests a day, which is what made the same
job a thirteen-day trickle.
