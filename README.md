# TARS — University & Personal Productivity

TARS is a separate product for academic and personal organization. It has its own Vite/React application and repository, independent from the 3º DS classroom website.

## Current working features

- Responsive workspace in TARS's pastel pink and lavender visual identity, with light and dark themes.
- Monthly calendar and agenda views backed by the official Google Calendar REST API.
- Create, edit, and delete calendar events; organize events as tasks and dated goals.
- Dashboard and upcoming timeline built from real calendar data, without sample statistics.
- Brazilian Portuguese date and time display in `America/Sao_Paulo`.

Google OAuth uses the same Google Identity Services flow and Calendar API scope as the existing project. Add the deployed site's origin to the OAuth client's authorized JavaScript origins in Google Cloud Console. Add the account as a test user while the OAuth consent screen remains in testing.

## Local development

1. Install Node.js 20.19+ or 22.12+.
2. Copy `.env.example` to `.env.local` and set `VITE_GOOGLE_CLIENT_ID` to the public OAuth client ID.
3. Run `npm install`, then `npm run dev`.
4. Run `npm run build` to create the static site in `dist/`.

Do not put OAuth client secrets, Google API keys, or service account credentials in the frontend or any `VITE_` variable. The browser receives only the public OAuth client ID. The current integration uses a short-lived access token in the current browser session.

## Firebase Hosting

TARS has its own Firebase project, `tars-5d82f`, separate from the 3º DS project. Its clean Hosting URL will be `https://tars-universidade.web.app` after the site is created and the first deployment completes. From an authenticated Firebase CLI session, run `firebase hosting:sites:create tars-universidade --project tars-5d82f`, associate that site with the `tars` target in `.firebaserc` (or run `firebase target:apply hosting tars tars-universidade --project tars-5d82f`), then use `npm run deploy`.

Add `https://tars-melges-2026.web.app` as an authorized JavaScript origin for the existing OAuth client in Google Cloud Console before testing the Calendar connection.

## Product roadmap

The connected-calendar workspace is the first implementation slice. The supplied product specification also calls for a Java/Spring Boot API, MySQL persistence and migrations, user authentication, university/discipline management, rich notes, study materials, academic performance, study sessions, and other modules. These are not represented as complete until their backend and persistent data flows are implemented and verified.
