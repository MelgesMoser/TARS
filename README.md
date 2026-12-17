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

TARS uses the separate Firebase project `tars-5d82f` and the clean Hosting site ID `tars-academico-mel`. Its public address is `https://tars-academico-mel.web.app`. Deploy with `npm run deploy` from an authenticated Firebase CLI session.

Add `https://tars-academico-mel.web.app` and your local development origin (usually `http://localhost:5173`) as authorized JavaScript origins for the Google OAuth client. The current public Google client ID belongs to Google Cloud project `35559097576`; enable Calendar API and manage its OAuth test users in that project.

## Firebase data sync

Calendar authorization uses Google Identity Services; TARS account data uses a separate Spring Boot account. Disciplines and rich notes use the account-backed API by default. `VITE_LOCAL_DEMO_MODE=true` opts into a browser-only preview for those two modules; it is not appropriate for personal data. Other planning modules are still browser-local and need API persistence before they meet the full product requirements.

## API progress

`backend/` contains the Spring Boot API for account registration and login, profile, semester and discipline management, versioned rich notes, and assessments. It uses MySQL, Flyway, BCrypt password hashes, short-lived signed access tokens, and rotating HttpOnly refresh-token cookies. Discipline detail pages, rich notes, and proofs/work entries consume this API. The API has not been deployed yet, so account-backed features are not available on the public site until an API and MySQL database are configured. Configure `TARS_DATABASE_URL`, `TARS_DATABASE_USER`, `TARS_DATABASE_PASSWORD`, `TARS_JWT_SECRET` (at least 32 bytes), and `TARS_ALLOWED_ORIGINS` before running it. In this environment, Maven can use Windows' trusted roots with `MAVEN_OPTS='-Djavax.net.ssl.trustStore=NONE -Djavax.net.ssl.trustStoreType=Windows-ROOT'`.

## Product roadmap

The connected-calendar workspace, account foundation, profile endpoint, semester and discipline management, versioned rich notes, and assessment persistence are implemented. Persistent materials, attendance and grade rules, study sessions, AI integration, API hosting, and several remaining modules are still in progress and are not represented as complete.
