# Known debt

Recorded, not yet scheduled. Each item says what it costs and what would change.

## Auth and sessions are hand-rolled

Sessions are a row in `sessions` plus an HttpOnly cookie; passwords are PBKDF2
with 100k iterations; Google sign-in is a manual OAuth exchange. It works and it
is small, but every security fix is ours to write: rotation, revocation on
password change, device list, rate limiting on sign-in, timing-safe comparisons.

What would change with a managed layer (Auth0, Clerk, Supabase Auth, Cloudflare
Access): the `sessions` and `pass_hash` code goes away, Google sign-in becomes a
setting, and password reset, MFA and revocation become configuration. The cost is
a vendor dependency and a per-month price at scale, so it waits until the engine
and the interface are done.

## Database access is a thin wrapper over Postgres

`worker/src/db.js` prepares statements against Neon over HTTP. No migrations
runner, no schema versioning beyond a `schema_version` setting. A schema change is
applied by a script that runs by hand.

What would change with a managed layer (Drizzle or Prisma with migrations,
Supabase): typed queries, a real migration history, and rollback. The cost is a
build step and a bundle size the Worker does not currently pay.

## Engine reliability depends on a tunnel

The Colab engine reaches the internet through a quick tunnel, so its URL changes
and its uptime is Google's to decide. The Modal app in `engine/modal/app.py` is
the durable answer; it needs the owner's payment method before a GPU can run.
Until then the interface treats an absent engine as a state, not an error.

## No automated test suite beyond the language gate

`scripts/i18n-gate.mjs` is the only automated check. Generation, cloning, quota
accounting and the audio path are verified by hand.
## The engine cannot be told a dialect

`/speak` takes `language` (`ar` or `en`) and nothing finer. There is no dialect
field, and one cloned reference cannot be re-accented by a flag. The interface
currently offers a dialect choice, and on a cloned voice that choice is not
reaching the engine.

What would change: dialect becomes an honest property of a library voice rather
than a control on the clone. Either the interface stops offering dialect on
cloned voices, or the engine grows a per-dialect conditioning path (a different
reference or an accent token) that we would then have to train or source. Until
one of those happens, no sample set can honestly be labelled Egyptian, Gulf and
standard from the same clone. See `docs/ENGINE-RUNBOOK.md`.

## Generation depends on one long-lived HTTP request

The interface calls `/api/tts`, the Worker calls the engine, and the whole thing
rides on one connection staying open for the length of a synthesis. On CPU that
is minutes. Every free tunnel drops it, and when it drops nothing is written, so
the user sees a queued message and no file.

What would change: the pull relay in `docs/ENGINE-RUNBOOK.md` — the engine claims
jobs from the Worker over outbound requests and posts results back by job id.
That removes the tunnel, the public hostname and the zone requirement in one
move, at the cost of a job table and an interface that shows progress. Build it
if the engine stays on Colab; skip it if the engine moves to Modal with a GPU and
a stable URL.
