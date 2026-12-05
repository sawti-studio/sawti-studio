# Moving the studio to a custom domain

The studio is one Cloudflare Worker (`sawti-studio`) that serves the site, the API
and the nightly audio purge. Cloudflare Pages cannot run the API or the cron, so
the host does not change: the domain is attached to the Worker. That is a config
change, not a migration.

## The one step

1. In the Cloudflare dashboard, add the domain as a zone (or pick the zone the
   owner already bought), then open **Workers & Pages -> sawti-studio -> Settings
   -> Domains & Routes -> Add -> Custom domain**, and enter the domain
   (`velavoice.studio`, or whatever he buys).

Cloudflare creates the DNS record and the certificate. Nothing in the code
changes: the Worker answers on every hostname it is routed to, and links in the
site are relative.

## Until then

`https://sawti-studio.0exjcf.workers.dev` keeps working. Adding a custom domain
does not remove it, so both answer during the switch.

## If the domain is bought somewhere else

Point the nameservers at Cloudflare first (that is the only step that can take a
few hours), then do the one step above. No code change either way.
