# VIDEO STUDIO

Video Studio is a GitHub Pages front end with Supabase authentication, a Cloudflare Worker + D1 backend, Payme Embedded checkout, and Kling AI video generation.

## Project files

- `index.html` — user interface and screens
- `style.css` — responsive design
- `config.js` — public frontend configuration only
- `auth.js` — Google/GitHub OAuth and email OTP via Supabase
- `api-client.js` — authenticated requests to the Worker
- `java.js` — plans, promo codes, Payme Embedded checkout, entitlement routing
- `video.js` — Kling AI video creation and task polling
- `worker.js` — Cloudflare backend, Payme callbacks, entitlement checks, task ownership and optional Sheets logging
- `schema.sql` — Cloudflare D1 database schema
- `wrangler.toml` — Cloudflare Worker/D1 deployment configuration (replace the D1 database ID)
- `google-sheets/Code.gs` — optional private Apps Script event logger

## Setup

Follow [SETUP.md](./SETUP.md) in order. Do not put private keys in this public repository. A successful GitHub Pages deployment only confirms the front-end files were published; it does not configure Supabase, Cloudflare, Payme or Kling.

The backend blocks video generation unless the signed-in account has an active paid plan grant stored in D1. Payme callback confirmation creates the grant; video task queries are restricted to their owner.

No hosting provider can guarantee zero downtime. Test all providers with test credentials before enabling real payments.
