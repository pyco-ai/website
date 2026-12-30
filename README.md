# Pyco website

Pyco is the company. courte, its product, predicts how fast a model architecture will run on given hardware.

Every page uses the same shell: the symbol and menu above a monospace text column, with moving dotted strokes that narrow into a stream. On the home page the stream gathers into the word pyco; on the other pages it is a slim line. The site is light-only, does not set cookies, and does not load analytics, third-party scripts or third-party fonts (Geist Mono is self-hosted).

## Stack

- Nuxt 4 for routing and static generation
- Vue 3 for components
- Tailwind CSS v4 for styling
- Geist Mono (SIL OFL), self-hosted from `public/fonts/`

## Requirements

Use Node.js 20 or newer.

## Local development

```bash
npm install
npm run dev
```

The development server is available at `http://localhost:3000` by default.

## Production build

```bash
npm run generate
```

The generated static site is written to `.output/public`.

## Structure

```text
website/
├─ nuxt.config.ts
├─ netlify.toml
├─ public/
│  ├─ favicon.ico, pyco-favicon.svg, apple-touch-icon-180.png
│  ├─ og-image-1200x630.png
│  ├─ pyco-lockup-blue.svg, pyco-symbol-blue.svg
│  ├─ fonts/GeistMono-Regular.woff2, GeistMono-Italic.woff2, OFL.txt
│  ├─ robots.txt
│  └─ sitemap.xml
└─ app/
   ├─ app.vue
   ├─ assets/css/main.css
   ├─ components/StrokeField.vue
   ├─ utils/strokeField.ts
   ├─ layouts/default.vue
   └─ pages/
      ├─ index.vue
      ├─ about.vue
      ├─ contact.vue
      └─ privacy.vue
```

Components under `app/` are auto-imported by Nuxt.

## Where to edit

- Home page copy: `app/pages/index.vue`
- About copy: `app/pages/about.vue`
- Contact names and emails: `app/pages/contact.vue`
- Privacy policy: `app/pages/privacy.vue`
- Shared navigation: `app/layouts/default.vue`
- Moving strokes: `app/utils/strokeField.ts`. A page picks a scene with `<StrokeField>` and marks where the slim lines run with `data-lane`
- Global styling: `app/assets/css/main.css`
- Default metadata and prerender routes: `nuxt.config.ts`

The privacy page is accurate only while the site has no analytics, forms, accounts, or hosted endpoints. Update it if any of those are added.

## Deployment

Netlify builds the `master` branch with `npm run generate` and publishes `dist`; plain local generation writes `.output/public`. The security and cache headers live in `netlify.toml` so deployment settings stay versioned with the site.

## Dashboard and sign-in

- `/sign-in` (app/pages/sign-in.vue) signs people up and in with Netlify Identity. Identity must be enabled in the Netlify site settings.
- `/dashboard/` is the Pyco dashboard, a single built file at public/dashboard/index.html. The edge function in netlify/edge-functions/dashboard.ts only serves it to a signed-in account and sends everyone else to `/sign-in`.
- Saved projects: the dashboard still reads and writes localStorage under `courte-v2-<email>`, but the edge function puts the account's saved copy into the page first, and public/dashboard/sync.js sends every change to `/api/state` (netlify/functions/state.mts, logic in netlify/lib/workspace.ts). Each account's copy is one Netlify Blobs entry in the store `workspaces` (`workspaces-preview` on deploy previews), keyed by its Identity id. Saves name the version they replace, so a second window never overwrites silently. Check with `node --experimental-strip-types tests/workspace.mjs`.
- Predictions: `/api/predict` (netlify/functions/predict.mts, logic in netlify/lib/predict.ts) keeps an uploaded ONNX file in the Blobs store `model-files` and sends it to the Courte service (courte_dev `service/`) at `COURTE_SERVICE_URL` with `COURTE_SERVICE_KEY`. Both are Netlify environment variables scoped to Functions; until they are set, it answers 503. Check with `node --experimental-strip-types tests/predict.mjs`.
- Links in sign-in emails are finished by app/plugins/auth-callback.client.ts on whichever page they land.
