# PPDK USM Digital Learning Platform

**Group 2 — CSE 341 / CKS221**

An offline-first, tablet-friendly digital learning platform designed for students with special needs at PPDK USM, paired with a web-based dashboard for teachers and an admin panel for profile management.

---

## Tech Stack

* **Framework:** Next.js (App Router)
* **Language:** TypeScript (`.ts` / `.tsx`)
* **Styling:** Tailwind CSS (tablet-first, large touch targets, high-contrast UI)
* **Storage & Sync:** Firebase Auth, Cloud Firestore Lite and a browser `localStorage` queue (`PENDING` → `SYNCED`)

---

## Project Structure

Key application and shared-data files:

```text
src/
├── app/
│   ├── page.tsx          # Home / Role Picker (/, routes to Student, Teacher, Admin)
│   ├── student/page.tsx  # Picture login, activities, and star reward popup
│   ├── student/account/page.tsx # Password sign-in and teacher-code signup
│   ├── teacher/page.tsx  # Teacher dashboard route
│   ├── teacher/teacher-dashboard.tsx # Progress, assignments, rewards, and reports
│   └── admin/page.tsx    # Student profile management, seed/reset data & QA
└── lib/
    ├── data.ts           # Shared TypeScript interfaces and offline save/sync
    ├── demo-staff-accounts.ts # Fictional teacher/admin email accounts for the prototype
    ├── student-accounts.ts # Browser-local student accounts
    ├── student-profiles.ts # Browser-local picture-login profiles
    └── teacher-dashboard-data.ts # Local data adapter for teacher dashboard views
```
---

## How Each Module Functions

### 1. Core Data & Offline Sync (`src/lib/data.ts` & `src/app/page.tsx`)

* **Role:** The single source of truth for the entire app.
* **How it works:**
  * Defines shared TypeScript interfaces (`Student`, `Activity`, `ActivityResult`) so every teammate uses the exact same field names and data types.
  * Holds mock seed data and helper functions (`getStudents()`, `saveResult()`, `syncPendingRecords()`, `addStudent()`).
  * Implements **offline-first saving**: when a student finishes an activity, the result is written to `localStorage` with `syncStatus: 'PENDING'`. When connectivity is available or sync is triggered, records transition to `syncStatus: 'SYNCED'`.
  * `src/app/page.tsx` renders the landing screen where users choose their role (**Student**, **Teacher**, or **Admin**).
  * Teacher and administrator demo emails are assigned explicit roles in `src/lib/demo-staff-accounts.ts`.

Local demo passwords have been removed from this document and the interface. Use the team's existing local demo logins only when Firebase is unconfigured. Never reuse previous demo passwords on Firebase.

### 2. Student Login & Rewards (`src/app/student/page.tsx` — Login/Popup Section)

* **Role:** Child-friendly sign-in and positive reinforcement.
* **How it works:**
  * Offers students both username/password sign-in and **picture-based avatar login**.
  * New student accounts require a teacher ID. A valid ID creates the account and authorizes its picture-login profile.
  * Picture login accepts a teacher or administrator ID before showing registered student pictures.
  * Demo accounts and profiles use browser `localStorage`; this prototype does not provide production authentication or secure authorization.
  * Maintains the active `selectedStudent` state throughout the learning session.
  * Triggers a celebratory **Star Reward Popup** upon completing an activity, displaying 1–3 earned stars based on accuracy and offering quick buttons to replay or choose another activity.

### 3. Interactive Learning Activities (`src/app/student/page.tsx` — Games Section)

* **Role:** Template-driven exercises with instant local feedback.
* **How it works:**
  * Instead of hardcoding fixed quizzes, this module renders **reusable question templates** populated by teacher-created `Activity` objects from `@/lib/data` (with a fallback sample loader for standalone testing).
  * Supported formats:
    * **`matching`:** Displays a prompt (word/emoji) with 2–4 large option buttons.
    * **`counting`:** Displays a repeated visual emoji (`targetCount` times) with number buttons.
    * **`sorting`:** Displays 2 category buckets and sorts one item at a time.
  * Tracks `attempts`, `correctCount`, `completionTimeSec`, and `accuracy` locally.
  * Gives immediate, gentle visual feedback (*"Try again!"* vs. *"Great job!"*) and calls `saveResult()` with `syncStatus: 'PENDING'` upon completion.

### 4. Teacher Dashboard & Reports (`src/app/teacher/teacher-dashboard.tsx`)

* **Role:** Monitoring student progress and managing assigned activities.
* **How it works:**
  * Uses `src/lib/teacher-dashboard-data.ts` as the UI's local data adapter. It merges the base student roster and authorized profiles in memory by student ID; it does not migrate either list when opened.
  * The Progress tab shows attempts, average accuracy, average completion time, current stars, and pending/synced result counts. It refreshes on local-storage changes.
  * The Assign activities tab saves student/activity assignments in the browser. Until a teacher configures assignments for a student, the student sees all available activities; after that, only checked activities appear.
  * The Rewards tab allows staff to set the current total star count without changing historical activity results.
  * The Reports tab filters class or individual results by date, displays daily average accuracy, and supports CSV download and printing.
  * The existing staff profile manager remains available as the Student profiles tab. Its existing CloudWorkspace can refresh Firebase classroom profiles and results when Firebase is configured.
  * Progress, assignments, rewards, and reports use browser-local data; they are not backed by a server dashboard API. Date filters use the UTC date from each result timestamp. Staff access in the local prototype is not secure authorization.

### 5. Admin Panel & QA (`src/app/admin/page.tsx`)

* **Role:** Profile management and end-to-end verification.
* **How it works:**
  * Provides a simple form to add, edit, or remove student profiles and avatars.
  * Includes utilities to seed or reset mock data for clean testing.
  * Used to verify offline-to-online sync behavior (e.g., disconnecting Wi-Fi, completing a student activity, checking `PENDING` status, and reconnecting to confirm `SYNCED`).

---

## Local demo without Firebase

1. **Install dependencies:**

   ```bash
   npm install
   ```

2. **Run the development server:**

   ```bash
   npm run dev
   ```

3. **Open in browser:** Visit `http://localhost:3000` and select a role (**Student**, **Teacher**, or **Admin**).

## Repeatable Quality Checks

These checks describe the current prototype, not a production guarantee.

### Usability — implemented affordances, not yet user-validated

1. Start the app and open `/teacher` → **Assign activities**.
2. Leave one student unassigned, assign exactly one activity to another, and open `/student` in a second tab.
3. Sign in as each student. The unassigned student should see all available activities; the assigned student should see only one. Uncheck the assigned activity and refresh the student tab; it should show the friendly “No Games Right Now” message.

**Screenshot:** the two student activity menus (all activities vs. one assigned) and the empty-assignment message. This is a functional walkthrough, not evidence that children or teachers found the app easy to use; usability still needs testing with intended users.

### Performance — measure feedback, do not assume the target

At a desktop/tablet viewport (the timing badge is hidden on narrow screens), play a matching activity and answer 10 times. The student page reports milliseconds from tap to the next animation frame after the feedback state is committed. Record the maximum; it should be below 100 ms on the tested device/browser. This does not guarantee the same result on slower devices.

**Screenshot:** the student feedback message and its `ms` timing badge, with the browser/device and viewport noted.

### Reliability — local offline queue and duplicate IDs

Run `npm run test:quality`. It checks that an offline result stays `PENDING`, replaying the same result ID does not add a second record, conflicting data for that ID throws, and a new activity using an existing format can be stored.

For a browser check, use DevTools Network → Offline, complete an activity, reload, and inspect **View Offline Queue & Data Source**. The result should remain `PENDING`; reconnecting changes it to `SYNCED` through the existing simulated sync.

**Screenshot:** the test output with the passing test, plus the student offline queue showing the saved `PENDING` result. Sync remains a local simulation, not a server upload.

### Modifiability — data-driven within existing formats

`npm run test:quality` also stores and reads a new matching activity without changing the activity renderer. This supports adding activity content that uses the existing matching/counting/sorting formats. A genuinely new format still requires code changes to the type, validation, and student renderer; there is no teacher activity-authoring UI.

**Screenshot:** the passing quality-test output showing the activity-data check.

---

## Team guidelines

Import shared types and helpers from `@/lib/data`. Coordinate edits to the Student page with the activity and login owners.

## Google sign-in and account linking

The same Firebase project supports password and Google sign-in for all three roles. No new npm package, API secret, database, role collection or Firestore rule is required. Leave the existing public web config in the Git-ignored `.env.local`. Restart Next.js after changing environment variables.

### Project owner setup

1. Open [Firebase Console](https://console.firebase.google.com/) and select the project matching `NEXT_PUBLIC_FIREBASE_PROJECT_ID`. Under **Authentication → Sign-in method**, enable Google, select a support email and save. Keep Email/Password enabled.
2. In **Authentication → Settings → Authorized domains**, add the exact host you use, such as `localhost` or `127.0.0.1` for development and your actual production hostname for deployment. Omit the scheme, path and port. Use HTTPS on a deployed site. Approve only hosts you control. Use the Firebase web app's original authDomain unless the team configured a custom authentication domain.
3. For a **new** user, select the intended role on Home and choose **Continue with Google**. Use a test account you control. The first successful Google authentication creates a Firebase Authentication entry. The app rejects access and signs out if the role document is missing. This is expected.
4. In **Authentication → Users**, locate that entry and copy the exact **User UID**. Verify the person's identity and assigned role out of band. In **Firestore Database → Data → users**, create a document using that UID as its ID. Use string fields as below. Never create a role just because someone requested it on the login page.
5. For a student, check that the matching document already exists under `students`, is active and belongs to this learner. Use its exact ID. Avoid linking different people to one profile. Sign in again with the assigned role. If the Google consent screen is restricted to test users, the Google Cloud project owner must allow the test account.

| Selected role | Example fields in users/{UID} | Destination |
|---|---|---|
| Administrator | `{"role":"admin"}` | /admin |
| Teacher | `{"role":"teacher"}` | /teacher |
| Student | `{"role":"student","studentId":"stu-01"}` | /student |

### Existing password users

Sign in **first with the existing Firebase password**. Within two minutes, use **Link Google account** in the staff bar or, for a linked student, in **View Offline Queue & Data Source** on the activity menu. Confirm and select only your own Google account. Sign out and use **Continue with Google**. Verify that the UID, role, profile ID and results are unchanged. A refresh or expired linking window requires a fresh password login.

Firebase can recognise the same address differently depending on provider trust and project settings. Google-hosted addresses may not produce an account conflict. The application never searches by email to merge data. If a credential belongs to another UID, stop and ask the project owner to review both identities. Do not delete either user or copy privileges. Picture codes and local usernames remain local and cannot be used to link Google.

### Verification checklist

Use `node firebase-test.mjs` with the local emulators described below. Only the popup interaction is replaced with synthetic credentials or injected errors. This verifies the Auth and Firestore flows independently of the real Google consent screen.

| Cases | Manual check | Expected outcome |
|---|---|---|
| 1–3 | Sign in with each existing Firebase password. Also try local picture login. | Correct workspace or linked learner. Local picture login stays local. |
| 4–6 | Sign in with each authorised Google account, on desktop and tablet. | One popup, correct workspace and only the linked student profile. |
| 7–9 | Try an unregistered account, Teacher as Administrator and Student as Teacher. | Access denied, session cleared, no role document created. |
| 10–11 | Close the popup, block popups and try offline. | Helpful message, no access, retry enabled. |
| 12–13 | Refresh online, then sign out and revisit the protected URL. | Session restored only after verification. No protected data after logout. |
| 14–16 | Finish offline, inspect pending results, reconnect and retry sync. | One server document, no duplicate reward, queue retained through logout. |

Cloud login and re-verification require connectivity. An already loaded student activity still saves locally during network loss. On tablets that block popups, allow them for the app and retry in a supported browser. Never include passwords, Google tokens or private student data in screenshots.

References: [Google authentication with Firebase](https://firebase.google.com/docs/auth/web/google-signin), [linking providers](https://firebase.google.com/docs/auth/web/account-linking), [Google button branding](https://developers.google.com/identity/branding-guidelines) and [original Google icon](https://www.gstatic.com/firebasejs/ui/2.0.0/images/auth/google.svg).

## Firebase setup for Group 2

Use fictional profiles on a dedicated test browser. The project runs in local mode until configured. The app never treats a local save as a cloud acknowledgement. Local accounts, picture codes, the Admin staff directory, settings, audit log and star balances are browser data. They cannot grant cloud access.

### One-time project setup

1. Ask the team for the **existing project ID** and console access first. Open [Firebase Console](https://console.firebase.google.com/) and select that project. If there is none, choose **Create a project**, name it, review the generated ID, skip Analytics if unnecessary, and stay on Spark. Do not enable billing.
2. Under **Project settings → General → Your apps**, reuse the team's web app or choose **Add app → Web** (the angle-brackets icon). Give it a nickname, skip Hosting and choose **Register app**. Select **Config** in the SDK setup section. [Firebase web setup](https://firebase.google.com/docs/web/setup)
3. Open **Build → Firestore Database**. Use the existing default database if present. Otherwise choose **Create database → Standard edition → (default)**, native mode and **Production mode**. For USM, Singapore (`asia-southeast1`) is a nearby option. Confirm the location with the team before creating the database, since it cannot be changed in place. [Locations](https://firebase.google.com/docs/firestore/locations) and [quickstart](https://firebase.google.com/docs/firestore/quickstart)
4. Open **Firestore Database → Rules**. For an empty dedicated project, paste the contents of [firestore.rules](firestore.rules), review and publish. On a shared project, have its owner integrate these paths with the existing policy. Remove any overlapping broad allow rule, which would defeat restrictions. Avoid replacing unrelated team rules. [Rule conditions](https://firebase.google.com/docs/firestore/security/rules-conditions)
5. Open **Build → Authentication → Get started → Sign-in method → Email/Password**. Enable Email/Password and save. In **Users**, choose **Add user** three times for an administrator, a teacher and a fictional learner. Choose distinct private passwords, never reuse the historic demo credentials. Copy each **User UID**. [Email sign-in](https://firebase.google.com/docs/auth/web/password-auth)
6. Under **Firestore Database → Data → Start collection**, enter `users`. Use the administrator's exact Authentication UID as the document ID. Add a **string** field `role` with value `admin`. Save. Add another document using the teacher UID and role `teacher`. Do not use auto IDs. Only the trusted project owner provisions roles. No passwords belong in Firestore.
7. Configure the local app below and sign in as Administrator. On a clean browser origin choose **Publish missing local profiles and activities** once. Inspect the local profiles first. This explicit action includes both local profile stores and activities, skips existing IDs and preserves deactivated profiles. It does not upload account credentials. Check that `students/stu-01` and five activities appear. Admin can also create a new learner. Copy its exact ID.
8. Add the learner UID document under `users`. Set **string** fields `role` = `student` and `studentId` = the student document ID, for example `stu-01`. Sign out of Admin. Sign in through **Student → Username & password → Use linked Firebase account**. Use the Firebase email and password. A first cloud login needs connectivity. For local usernames uncheck the box. New teacher-code signup and picture login remain local.
9. Finish a question. Open **Data → activityResults** and compare the document ID and metrics with the device's record. Sign in as Teacher in a separate browser profile and choose **Refresh cloud data**. Staff have access to the single prototype classroom. Multiple schools would require separate membership rules and queries.

### Each developer's PowerShell setup

Use the repository root containing package.json. Get the reviewed feature files after the branch is shared. Run `git fetch origin` and use the team's normal feature-branch workflow. After review and merge, a clean local main can use `git pull --ff-only origin main`. Never overwrite uncommitted changes. Do not share local browser data or credentials through Git.

```powershell
npm.cmd ci
if (!(Test-Path .env.local)) { Copy-Item .env.example .env.local }
git check-ignore .env.local
npm.cmd run dev
```

Before starting Next.js, edit **.env.local** using the same registered web app as the rest of the team. Restart the server after any change. Keep the same host and port when testing migration because LocalStorage is origin-specific.

| Web config property | .env.local variable |
|---|---|
| apiKey | NEXT_PUBLIC_FIREBASE_API_KEY |
| authDomain | NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN |
| projectId | NEXT_PUBLIC_FIREBASE_PROJECT_ID |
| storageBucket | NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET |
| messagingSenderId | NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID |
| appId | NEXT_PUBLIC_FIREBASE_APP_ID |

Use values exactly as displayed, with no trailing commas. Leave optional fields blank if absent. Keep `NEXT_PUBLIC_FIREBASE_EMULATORS=false` for the team project. Public web configuration is included in the browser bundle. Never paste service-account JSON, private keys or passwords here. Rules and Auth control access. If access fails check the project ID, default database, provider, UID document, active profile, activity ID and published rules.

### Data model and ownership

| Path | Fields and example | Permissions and consumers |
|---|---|---|
| users/{authUid} | role string, studentId string for learners. Example `{"role":"student","studentId":"stu-01"}` | Get own role only. No client writes. Used at sign-in and sync. |
| students/{id} | id, name and avatarUrl strings, totalStars integer at publication, active boolean, revision integer, updatedAt server timestamp | Staff read, linked learner gets own active profile. Admin creates, edits and deactivates with revision checks. |
| activities/{id} | id, title, domain, format strings. Matching uses options array and correctAnswer string. Counting uses targetCount integer and optional numberOptions array. Sorting uses categories and items arrays. Optional prompts and emoji strings follow Activity. | Authenticated classroom roles read. Admin publishes missing documents. |
| activityResults/{recordId} | recordId, studentId, activityId, submittedBy and syncStatus strings, attempts, completionTimeSec and starsEarned integers, accuracy number, createdAt and receivedAt timestamps | Student creates own result, staff can read the class, Admin can import device history. Clients cannot update or delete results. Student reads are scoped to own ID. |

Example result after confirmation, using readable timestamp labels here. The SDK writes actual Timestamp values.

```text
activityResults/lesson-001
  recordId = "lesson-001"       studentId = "stu-01"
  activityId = "sample-matching-1"
  attempts = 1                  accuracy = 100
  completionTimeSec = 7         starsEarned = 3
  syncStatus = "SYNCED"         submittedBy = <authenticated UID>
  createdAt = <device time>     receivedAt = <server time>
```

No assignments collection is needed for the current Teacher workspace. Results carry earned stars for reports. The Student module still owns local reward totals. The profile's published balance is a snapshot, not a continuously aggregated cross-device balance.

### Queue, recovery and migration

```text
Student → saveResult → ppdk_result:<recordId> → PENDING
                   ↓
  watchQueue / manual sync → verify Firebase identity and role
                   ↓
  transaction reads activityResults/<recordId>
    missing → create once        identical → acknowledge existing
    mismatch / denied / interrupted → stay PENDING
                   ↓
  successful server response → local SYNCED → teacher refresh
```

The synchronous journal writes each ID separately. The previous `ppdk_activity_results_queue` array is retained as a compatibility view, merged with that journal. Old SYNCED entries without a matching Firestore project acknowledgement are treated as pending. The old mock store is ignored. Use the original device and origin, publish missing fictional profiles and activities first, review the pending list under Admin → Sync & QA, then run sync. Linked learners automatically reconcile their own results. Admin import is explicit. Missing references, deactivated students and conflicting IDs require review. Keep backups and use a separate origin for emulator work. Never switch classroom projects against the same browser history without reviewing it.

Firestore Lite uses online [transactions](https://firebase.google.com/docs/firestore/manage-data/transactions). The app has one persistent queue. Successful commits and server-confirmed identical records qualify as acknowledgements. Retries do not calculate rewards. In-flight sync is shared, Web Locks serialize cooperating tabs when available and transactions resolve duplicate writes across devices. Automatic attempts use bounded exponential delays. Reconnect, refresh, later saves and manual sync provide further attempts. Local reset discards local queue entries, including pending work, without touching Firestore. Sync first.

Use `saveResult(result)` synchronously with the same ID on retry, `getResults()` and `getPendingRecords()` for local history, `await syncPendingRecords()` for manual uploads, and `classroom(role)` for server reports. Use `changeProfile` for server edits. Keep local demo functions separate. Never assign roles from the Admin demo directory.

### Repeatable verification

Use Node 24 and Java 21 or newer. Run these in two terminals at the project root. The test explicitly uses a demo project and loopback emulators. It seeds synthetic users with emulator-only privileges, then uses ordinary authenticated SDK clients for permission checks. No live credentials are required.

```powershell
npx.cmd --yes firebase-tools emulators:start --only "firestore,auth" --project demo-ppdk-usm
```

```powershell
node firebase-test.mjs
npm.cmd run lint
npx.cmd tsc --noEmit
npm.cmd run build
```

For manual emulator UI testing, set `NEXT_PUBLIC_FIREBASE_EMULATORS=true` and restart Next on a fresh port. Use the same demo project. The automated test creates temporary random credentials and does not print them. To interactively create your own users and roles, enable the Emulator UI in firebase.json and use the local console URL printed at startup. Never publish emulator test settings to a deployment.

### Verification record

The following results were obtained with the emulator suite, separate SDK clients and simulated browser storage/events. The server checks used the development app without project settings. Live Firebase, physical devices and full offline website reloads were not tested.

| ID | Procedure | Expected | Actual | Verdict |
|---|---|---|---|---|
| TC01 | Initialise the emulator client and read a provisioned role | Correct project and role | Demo project and role matched | Pass |
| TC02 | Load linked profile after admin edit | Latest name | Updated name retrieved | Pass |
| TC03 | Publish seeds twice and load activities | Five unique activities | Five retrieved | Pass |
| TC04 | Save online and wait for automatic sync | Pending then confirmed | Journal cleared pending state, teacher retrieved the result | Pass |
| TC05 | Set browser online flag false and save | Pending | One pending | Pass |
| TC06 | Recreate data module over retained storage | Queue persists | One pending after recreation | Pass |
| TC07 | Dispatch online event | Upload automatically | Zero pending after retry | Pass |
| TC08 | Invoke manual sync on legacy result | Acknowledgement | Confirmed by transaction | Pass |
| TC09 | Read result by ID | Matching linked student | ID and student matched | Pass |
| TC10 | Repeat save and sync | No extra writes | Duplicate returned false, next sync returned zero | Pass |
| TC11 | Compare star map before and after migration/retry | No new awards | Map unchanged | Pass |
| TC12 | Upload with a missing activity | Failed row retained | Only failed ID pending | Pass |
| TC13 | Load legacy SYNCED record without project marker | Reconcile once | Pending then confirmed at same ID | Pass |
| TC14 | Create and edit as Admin, read through second client | New revision visible | Updated profile visible | Pass |
| TC15 | Load Teacher report | Matching results | Six test results for unique student | Pass |
| TC16 | Attempt anonymous reads, self-promotion, other student writes and invalid marks | Deny | Permission denied | Pass |
| TC17 | Play matching, counting and sorting on a linked account and check rewards | All complete | Student route returned 200, complete UI exercise not run | Not Executed |
| TC18 | Use staff forms, QA, audit export and Teacher refresh in browser | Original controls work | Staff routes returned 200 and SDK functions passed, full UI regression not run | Not Executed |
| TC19 | Run with blank configuration | Disclose local mode | Home displayed local mode and sync rejected | Pass |
| TC20 | Switch connectivity flag after first transaction in two-row batch | Keep remaining row then retry | One pending, zero after retry | Pass |
| TC21 | Save while prior sync promise is active | New result survives | New record confirmed alongside a failed one | Pass |
| TC22 | Run local reset and read cloud ID | Document retained | Still present | Pass |
| TC23 | Read same result in independent SDK session | Authorised access | Second teacher client read the same ID | Pass |
| TC24 | Initialise twice and republish after editing | No replacement | Original local collection and edited server value preserved | Pass |

For TC17 sign in with a linked student, try an incorrect answer followed by the correct one in each format, finish every sorting item and compare the reward, saved ID and dashboard. For TC18 use a fictional profile, edit it, verify Teacher refresh, try the existing local staff/settings forms and audit export, then deactivate only the test profile. Confirm the old result remains. Repeat on two real browsers before assessment.

### Assignment 2 evidence

| Quality | Decision and implementation | How to demonstrate | Limit |
|---|---|---|---|
| Fault tolerance | Local journal before network in data.ts saveResult and watchQueue | TC05–07 and TC20 show survival and retry | Storage quota and clearing browser data can affect availability |
| Reliability | Server transaction and bounded retries in firestore.ts uploadResult and data.ts scheduleSync | TC10–13, TC21. Inspect one ID before and after retries | Recovery may require a new login or correcting references |
| Data integrity | Immutable IDs, validation and profile revision checks in firestore.rules and changeProfile | Replay a conflicting result or stale edit. The emulator rejected both | Scores originate on the device and are not independently graded |
| Maintainability | Shared types and isolated Firebase setup in firebase.ts firebaseClient and firestore.ts classroom | Trace Student and staff callers, run lint, type check and build | Local demo and cloud account paths must both be maintained |
| Performance | Local answer evaluation and deferred upload in student/page.tsx and data.ts saveResult | Capture a Chrome Performance trace from tap to feedback and separately time storage | No 100 ms claim. Staff refresh reads complete collections |
| Security | Trusted UID documents and scoped rules in firebase.ts identity and firestore.rules | TC16 and teacher write denial | Single classroom, local browser data accessible on device. Live rules unverified |
| Availability | Session learner snapshot in firestore.ts cachedLearner and device history in getResults | TC06 and TC23. Compare current device and second client | No service worker. A fresh login, remote reports and asset loading can require a network |

### Three-minute demonstration

- **0:00–0:30** Open Firestore Data and show the four collections. Explain that the UID document links the student account to one profile. Avoid showing passwords.
- **0:30–1:00** Sign in as that student and complete Find the Apple. Show one result in the queue inspector and the matching Firestore ID, time and stars.
- **1:00–1:35** Load Count the Stars, then use Chrome DevTools → Network → Offline in that tab. Finish without refreshing. Under Application → Local Storage, inspect the queue and copy the pending record ID.
- **1:35–2:05** Restore No throttling. Show the same ID changing to SYNCED and the corresponding server timestamp. Explain that the transaction acknowledgement permits the change.
- **2:05–2:35** On a separate browser profile, sign in as Teacher and click Refresh cloud data. Compare the learner, activity, accuracy and earned stars.
- **2:35–3:00** Click Sync now twice on the first device. Show that the document count and reward stay unchanged. Explain the local-only fallback, security boundaries and the difference between saving offline and reloading offline.

### Lecturer questions

1. **Why Firestore Lite?** It provides online transactions while the existing LocalStorage journal owns offline persistence.
2. **Why is online status insufficient?** A browser may have a network while Firebase is unreachable or denies permission.
3. **What if acknowledgement is lost?** A retry reads the same document ID and confirms an identical payload. Different data is rejected.
4. **Can a learner promote themselves?** Client writes to users are denied. The project owner configures roles in the console.
5. **Why retain old records?** The earlier simulated status cannot establish a server commit. Reconciliation preserves history.
6. **Can users cheat?** Rules restrict identity, structure and bounds. Trusted server-side grading would be needed for stronger score integrity.
7. **Why are staff reports refreshed manually?** A deliberate read keeps the prototype simple and avoids a continuous live listener. Pagination is the next improvement.
8. **Does a picture code authorise cloud access?** No. A linked Firebase account or an explicit authorised import is required.
9. **What happens to two tabs?** Each completion uses a separate key. Web Locks coordinate uploads where supported. Firestore transactions resolve retries.
10. **Did you meet 100 ms?** That needs timing on a target tablet. Storage tests alone cannot establish interaction latency.
