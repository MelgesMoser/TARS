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

TARS uses the separate Firebase project `tars-5d82f`, with the clean Hosting site ID `tars-universidade`. The intended public address is `https://tars-universidade.web.app`; Firebase must create the Hosting site and receive the first deployment before that address works. The current Firebase CLI session needs to be authenticated to complete this step. Once it is, run `firebase hosting:sites:create tars-universidade --project tars-5d82f` and `npm run deploy`.

After deployment, add `https://tars-universidade.web.app` as an authorized JavaScript origin for the Google OAuth client.

## API progress

`backend/` contains the initial Spring Boot API foundation: MySQL/Flyway configuration, password-hashed registration and login, short-lived signed access tokens, and rotating HttpOnly refresh-token cookies. The backend has not yet been connected to the React screens or deployed. Configure `TARS_DATABASE_URL`, `TARS_DATABASE_USER`, `TARS_DATABASE_PASSWORD`, `TARS_JWT_SECRET` (at least 32 bytes), and `TARS_ALLOWED_ORIGINS` before running it. Use the Maven build in `backend/pom.xml` after Maven Central is reachable from the development environment.

## Product roadmap

The connected-calendar workspace is the first implementation slice. The remaining specification includes connecting the API to the frontend, profile and university/discipline management, rich notes, study materials, academic performance, study sessions, and other modules. Those features are still in progress and are not represented as complete.
