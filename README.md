# PPDK USM Digital Learning Platform

**Group 2 — CSE 341 / CKS121**

An offline-first, tablet-friendly digital learning platform designed for students with special needs at PPDK USM, paired with a web-based dashboard for teachers and an admin panel for profile management.

---

## Tech Stack

* **Framework:** Next.js (App Router)
* **Language:** TypeScript (`.ts` / `.tsx`)
* **Styling:** Tailwind CSS (tablet-first, large touch targets, high-contrast UI)
* **Storage & Sync:** Browser `localStorage` with an offline-first sync queue (`PENDING` → `SYNCED`)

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

#### Demo Staff Login Accounts

Use these fictional accounts on the Teacher or Administrator sign-in tab:

| Role | Staff ID | Email | Password |
|---|---|---|---|
| Teacher | `TCH-001` | `teacher.one@ppdk-usm.test` | `LearnTeacher123!` |
| Teacher | `TCH-002` | `teacher.two@ppdk-usm.test` | `LearnTeacher456!` |
| Teacher | `TCH-003` | `teacher.three@ppdk-usm.test` | `LearnTeacher789!` |
| Administrator | `ADM-001` | `admin@ppdk-usm.test` | `PPDKAdmin123!` |
| Administrator | `ADM-002` | `admin.backup@ppdk-usm.test` | `PPDKAdmin456!` |

These `.test` addresses do not create real mailboxes. The demo credentials and role checks are stored in client-side code and are not secure authentication; do not use them for a production deployment.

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
  * The existing staff profile manager remains available as the Student profiles tab.
  * This is still a browser-local prototype. It has no server database, API, or secure staff authorization. Date filters use the UTC date from each result timestamp.

### 5. Admin Panel & QA (`src/app/admin/page.tsx`)

* **Role:** Profile management and end-to-end verification.
* **How it works:**
  * Provides a simple form to add, edit, or remove student profiles and avatars.
  * Includes utilities to seed or reset mock data for clean testing.
  * Used to verify offline-to-online sync behavior (e.g., disconnecting Wi-Fi, completing a student activity, checking `PENDING` status, and reconnecting to confirm `SYNCED`).

---

## Getting Started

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

## Team Guidelines

* **One source of truth:** Always import types (`Student`, `Activity`, `ActivityResult`) and storage helpers from `@/lib/data`. Do not redefine custom object shapes inside individual `page.tsx` files.
* **Pull before editing:** Since *Student Login & Rewards* and *Interactive Learning Activities* share `src/app/student/page.tsx`, pull the latest changes from `main` before starting work and keep both sections clearly separated.
* **Keep it simple:** Avoid creating extra nested folders unless a single `page.tsx` becomes too large to maintain.