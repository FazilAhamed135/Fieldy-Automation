# Fieldy Web QA | Playwright + JavaScript

Two independent checks: **Login → Dashboard → Contact create → list verify → edit → list verify** and the same for **Company**. Each edits only the unique record that it created; there are no delete steps.

## Set up in VS Code

1. Extract the ZIP, open the extracted folder in VS Code, and open its terminal. Use Node.js 22 or newer.
2. Run `npm install`, then `npx playwright install chromium`.
3. Copy `.env.example` to `.env` (`Copy-Item .env.example .env` in PowerShell). Set the approved QA login URL and dedicated test-account credentials **locally**. Set FIELDY_QA_TENANT to the exact accessible name of the active workspace shown in the header. Keep .env out of Git and chat.
4. Match UI labels, menu names, and required fields in `fieldy-ui.js` to the actual Fieldy UI. Defaults are a starter, not authenticated UI observations. Use `npx playwright codegen <QA_URL>` to inspect locators. If your login uses MFA or SSO, do not turn it off; adapt the login stage to the approved process.
5. Only when you're on an approved QA environment or managed test tenant where disposable QA records may remain, set `FIELDY_ENABLE_WRITES=yes` and run `npm run test:headed`. Use `npm run test:headed -- -g Contact` or `npm run test:headed -- -g Company` to run just one. Without that opt-in the spec skips; nothing is written.

The UI layer lets you change the parent menu, form scope, search, row actions, detail edit, and return-to-list link without rewriting the test. If the contact form has First Name and Last Name instead of Full Name, or if its list combines multiple fields, adapt the name field and row matcher before enabling writes. If the active workspace is not visible while a form is open, choose another reliable visible tenant indicator or use a dedicated QA environment and adapt the guard after reviewing it.

The package does not include credentials, does not delete test data, and has not been run against live Fieldy.
