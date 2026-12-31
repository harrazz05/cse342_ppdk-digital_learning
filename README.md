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
│   ├── teacher/page.tsx  # Progress monitoring dashboard, assignments & reports
│   └── admin/page.tsx    # Student profile management, seed/reset data & QA
└── lib/
    ├── data.ts           # Shared TypeScript interfaces and offline save/sync
    └── demo-staff-accounts.ts # Fictional teacher/admin email accounts for the prototype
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

| Role | Email | Password |
|---|---|---|
| Teacher | `teacher.one@ppdk-usm.test` | `LearnTeacher123!` |
| Teacher | `teacher.two@ppdk-usm.test` | `LearnTeacher456!` |
| Teacher | `teacher.three@ppdk-usm.test` | `LearnTeacher789!` |
| Administrator | `admin@ppdk-usm.test` | `PPDKAdmin123!` |
| Administrator | `admin.backup@ppdk-usm.test` | `PPDKAdmin456!` |

These `.test` addresses do not create real mailboxes. The demo credentials and role checks are stored in client-side code and are not secure authentication; do not use them for a production deployment.

### 2. Student Login & Rewards (`src/app/student/page.tsx` — Login/Popup Section)

* **Role:** Child-friendly sign-in and positive reinforcement.
* **How it works:**
  * Offers students both username/password sign-in and **picture-based avatar login**.
  * New student accounts require the teacher code shown in the teacher demo workspace. A valid code creates the account and authorizes its picture-login profile.
  * Picture login asks for the teacher access code before showing registered student pictures; teachers share the code rather than creating each picture profile.
  * Demo accounts, profiles, and the teacher code use browser `localStorage`; this prototype does not provide production authentication or secure authorization.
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

### 4. Teacher Dashboard & Reports (`src/app/teacher/page.tsx`)

* **Role:** Monitoring student progress and managing assigned activities.
* **How it works:**
  * Reads `Student` and `ActivityResult` records from `@/lib/data` (`localStorage`).
  * Displays a clear monitoring table showing each student's attempts, accuracy, completion time, earned stars, and sync status.
  * Allows teachers to toggle assigned modules or create/manage questions using the `matching`, `counting`, and `sorting` formats.
  * Provides a printable/exportable summary report view.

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

---

## Team Guidelines

* **One source of truth:** Always import types (`Student`, `Activity`, `ActivityResult`) and storage helpers from `@/lib/data`. Do not redefine custom object shapes inside individual `page.tsx` files.
* **Pull before editing:** Since *Student Login & Rewards* and *Interactive Learning Activities* share `src/app/student/page.tsx`, pull the latest changes from `main` before starting work and keep both sections clearly separated.
* **Keep it simple:** Avoid creating extra nested folders unless a single `page.tsx` becomes too large to maintain.