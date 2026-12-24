# Fieldy contact automation

From a fresh terminal, run `npm run test:production -- --read-only` to check authentication
using the production account in `.env`. Run `npm run test:production` for the complete
Contact, Company and Global Asset workflows. This creates and edits live records, including
invoices. These settings apply only to the launched process. With FIELDY_ENV unset,
Playwright defaults to QA. If both QA login fields are empty and production credentials
are configured, it runs read-only production checks. An explicit FIELDY_ENV always wins.

## Start here

Open [the contact tests](tests/Contact.spec.js) and search for **01 Fill contact**. Read tests 01 through 05 in order. They use one tab and one contact. The first three steps fill the form. Step 04 saves it. Step 05 edits the same contact and checks that the saved changes survived reopening.

- **page** is a browser tab. **contactPage** groups the things you can do on that tab.
- **await** tells JavaScript to wait for an action to finish before starting the next line.
- **initial** holds the first set of values. **changed** holds the replacements. Both come from [contactData.js](test-data/contactData.js).
- **expect** checks a result. A failed check stops the remaining steps that depend on it.

For example, Ctrl+click **addLocation** in test 02 to open [LocationAssetPage.js](pages/LocationAssetPage.js). It passes the contact to **saveForm**, which opens the location dialog, fills each field, checks the values and saves the dialog. The contact itself stays unsaved until step 04.

To change a field value, start in test-data. To change how Playwright finds a button, start in pages. To change the order of actions, start in tests. The fixtures folder handles sign-in and recording.

List the tests without signing in or changing records.

~~~powershell
npx playwright test --list --reporter=list
~~~

## Running the contact suite


The smoke check and 13 sequential Playwright tests live in `tests/Contact.spec.js`. By default, Contact.spec.js includes the smoke check and all 13 flows. QA also includes a separate Contact list test that requires FIELDY_QA_TENANT and creates a second contact. Set FIELDY_SMOKE_MODE to read for smoke only. Run from the project folder in PowerShell with Node.js 22 or newer. Install dependencies with `npm ci` and `npx playwright install chromium`. QA is the default. The ignored .env.qa file holds QA credentials for https://whitney-zamora.zaicrm.com/en. Set FIELDY_QA_TENANT to the exact visible workspace name for records.spec.js and the writable smoke check.

Set FIELDY_ENV to qa for the examples below. Production uses FIELDY_ENV=production and the original .env for https://automationcodex.getfieldy.com. Production ignores FIELDY_ENABLE_WRITES and requires a separate explicit FIELDY_ALLOW_PRODUCTION_WRITES=yes to modify records. Keep this unset for read-only checks.

```powershell
$env:FIELDY_ENV = 'qa'
$previousModules = $env:FIELDY_MODULES
$previous = $env:FIELDY_ENABLE_WRITES
try {
  $env:FIELDY_ENABLE_WRITES = 'yes'
  $env:FIELDY_MODULES = 'Job,AMC,Task,Visit,Estimate,Invoice,Comments,Follow-up'
  npx playwright test Contact.spec.js --headed
} finally {
  $env:FIELDY_MODULES = $previousModules
  $env:FIELDY_ENABLE_WRITES = $previous
}
```

The tests share one browser page and one disposable contact. Tests 01–05 fill the contact, add its location and asset, save, verify and edit all three. Tests 06–13 use that revised contact in order for Job, AMC, Task, Visit, Estimate, Invoice, Comments and Follow-up. A failure skips the remaining dependent tests. The records remain in QA.

Set FIELDY_MODULES to a comma-separated list of exact module names to run a subset. The five contact setup tests still run. Omit --headed for headless mode. List the tests without signing in with `npx playwright test Contact.spec.js --list`. The Company test remains in tests/records.spec.js.

## General Service job from a new contact

Run in PowerShell against the QA workspace with the local .env.qa login.

```powershell
$env:FIELDY_ENV = 'qa'
$previousModules = $env:FIELDY_MODULES
$previous = $env:FIELDY_ENABLE_WRITES
try {
  $env:FIELDY_ENABLE_WRITES = 'yes'
  $env:FIELDY_MODULES = 'Job'
  npx playwright test Contact.spec.js --headed
} finally {
  $env:FIELDY_MODULES = $previousModules
  $env:FIELDY_ENABLE_WRITES = $previous
}
```

Omit --headed for headless runs. Each run leaves a new QA contact and job. The Job test uses the new contact after contact edits. It assigns the signed-in QA user and verifies the same job after reopening from Jobs before and after the update. The edit adds a tag and attachment and keeps the contact, General Service category, General business unit and technician. No checklist, parts, actual labor or expenses are added.

## Contact AMCs and Tasks

Run from PowerShell with the same QA login as the Job test.

```powershell
$env:FIELDY_ENV = 'qa'
$previousModules = $env:FIELDY_MODULES
$previous = $env:FIELDY_ENABLE_WRITES
try {
  $env:FIELDY_ENABLE_WRITES = 'yes'
  $env:FIELDY_MODULES = 'AMC,Task'
  npx playwright test Contact.spec.js --headed
} finally {
  $env:FIELDY_MODULES = $previousModules
  $env:FIELDY_ENABLE_WRITES = $previous
}
```

Use AMC or Task alone for one module. Set FIELDY_MODULES to Job,AMC,Task for all three. Omit --headed for headless runs. The runner creates one disposable QA contact per invocation and leaves the records in the workspace. Each selected flow opens the contact tab, creates a record, reloads its details, edits it and checks the same detail URL again.

The Service AMC covers the period, visit count, value, description and files. It leaves reminders and automatic jobs off. The Task covers owner, assignee, schedule, location, status, priority, description and files. Use a QA account that can be assigned tasks. No inventory or visit form is required by these scenarios.

## Visits, estimates, invoices, comments and follow-ups

Run all five workflows against one new disposable QA contact from PowerShell.

```powershell
$env:FIELDY_ENV = 'qa'
$previousModules = $env:FIELDY_MODULES
$previous = $env:FIELDY_ENABLE_WRITES
try {
  $env:FIELDY_ENABLE_WRITES = 'yes'
  $env:FIELDY_MODULES = 'Visit,Estimate,Invoice,Comments,Follow-up'
  npx playwright test Contact.spec.js --headed
} finally {
  $env:FIELDY_MODULES = $previousModules
  $env:FIELDY_ENABLE_WRITES = $previous
}
```

Each module can run alone or alongside Job, AMC and Task. Remove --headed for headless runs. Each invocation leaves its QA records in the workspace.

| Module | What the test checks |
| - | --- |
| Visit | Schedule a one-time visit for the QA user, edit it and verify the saved contact, purpose, location, description, dates and times. Fieldy shows scheduled dates in the list and times in the edit form. |
| Estimate | Create and edit an estimate, clone it under a different number, mark the original Accepted, convert it to an invoice and verify its Invoiced status. The test supplies the conversion due date and terms. |
| Invoice | Create and edit a separate invoice. Both billing flows check document numbers, priority, owner, dates, line item, quantity, price, discount, total, customer notes and terms. |
| Comments | Add a text comment, edit it and reload the contact to check the new text. |
| Follow-up | Create an in-app reminder with email off, reschedule it and verify the notes and new date and time. |

Running both billing modules leaves two estimates and two invoices. The tests use Save or Create Invoice. They do not send documents or record payments.


## Page objects and test discovery

Page objects in `pages/` bind actions to a Playwright page. The configurable Contact and Company suite shares RecordPage and uses labels from pages/fieldy-ui.js. Check these labels and FIELDY_QA_TENANT before enabling that suite. Session setup is in fixtures and generated contact data is in test-data.

Use `npm test -- --list` to inspect the default 15 tests. The smoke check is separate. With writes disabled in .env.qa, run the following in PowerShell.

```powershell
$env:FIELDY_ENV = 'qa'
$previousMode = $env:FIELDY_SMOKE_MODE
try {
  $env:FIELDY_SMOKE_MODE = 'read'
  npx playwright test Contact.spec.js
} finally {
  $env:FIELDY_SMOKE_MODE = $previousMode
}
```

For the smoke test that creates and renames a contact, use create-edit instead of read. It requires FIELDY_ENABLE_WRITES=yes and a matching FIELDY_QA_TENANT in .env.qa.

## Allure reports

Run the desired Playwright tests without a --reporter override. Run npm run allure:report afterwards, including when tests fail. Java must be on PATH. To generate without opening a browser, run npm run allure:generate. Use npm run allure:open to reopen the report.

Playwright replaces test-results on each normal run. Generate the report before running again. The report in allure-report is replaced on generation. Failed browser tests include a PNG and WebM when the page is available. The serial contact suite records one session through the failing step. Passing sessions discard their recordings. Reports may contain sensitive workspace data. Keep them private.
