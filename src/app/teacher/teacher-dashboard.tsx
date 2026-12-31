'use client';

import Link from 'next/link';
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
} from 'react';
import type { ActivityResult, Student } from '@/lib/data';
import { refreshDeviceRoster } from '@/lib/picture-roster';
import { cloudEnabled, cloudError, logout } from '@/lib/firebase';
import { classroom, type Classroom } from '@/lib/firestore';
import StaffProfileManager from '../staff-profile-manager';
import {
  getTeacherDashboardSnapshot,
  setActivityAssigned,
  subscribeToTeacherDashboard,
  type TeacherDashboardSnapshot,
  updateStudentStars,
} from '@/lib/teacher-dashboard-data';

type TeacherTab = 'progress' | 'assign' | 'rewards' | 'reports' | 'profiles';

const TABS: { id: TeacherTab; label: string }[] = [
  { id: 'progress', label: 'Progress' },
  { id: 'assign', label: 'Assign activities' },
  { id: 'rewards', label: 'Rewards' },
  { id: 'reports', label: 'Reports' },
  { id: 'profiles', label: 'Student profiles' },
];

function average(values: number[]): number | null {
  if (values.length === 0) return null;
  return Math.round(values.reduce((total, value) => total + value, 0) / values.length);
}

function csvCell(value: string | number): string {
  return `"${String(value).replaceAll('"', '""')}"`;
}

function StudentProgressRow({
  student,
  results,
}: {
  student: Student;
  results: ActivityResult[];
}) {
  const studentResults = results.filter((result) => result.studentId === student.id);
  const attempts = studentResults.reduce((total, result) => total + result.attempts, 0);
  const accuracy = average(studentResults.map((result) => result.accuracy));
  const completionTime = average(
    studentResults.map((result) => result.completionTimeSec)
  );
  const pending = studentResults.filter(
    (result) => result.syncStatus === 'PENDING'
  ).length;
  const synced = studentResults.length - pending;

  return (
    <tr className="border-t border-slate-200">
      <th scope="row" className="px-4 py-3 text-left font-semibold text-slate-900">
        <span className="mr-2" aria-hidden="true">{student.avatarUrl}</span>
        {student.name}
      </th>
      <td className="px-4 py-3 text-right tabular-nums">{attempts}</td>
      <td className="px-4 py-3 text-right tabular-nums">
        {accuracy === null ? '—' : `${accuracy}%`}
      </td>
      <td className="px-4 py-3 text-right tabular-nums">
        {completionTime === null ? '—' : `${completionTime}s`}
      </td>
      <td className="px-4 py-3 text-right tabular-nums">{student.totalStars} ★</td>
      <td className="px-4 py-3 text-right text-xs">
        {studentResults.length === 0
          ? 'No results'
          : `${pending} PENDING · ${synced} SYNCED`}
      </td>
    </tr>
  );
}

export default function TeacherDashboard() {
  const [tab, setTab] = useState<TeacherTab>('progress');
  const [localSnapshot, setLocalSnapshot] =
    useState<TeacherDashboardSnapshot | null>(null);
  const [firestoreSnapshot, setFirestoreSnapshot] = useState<Classroom | null>(null);
  const [localError, setLocalError] = useState('');
  const [firestoreError, setFirestoreError] = useState('');
  const [localLoading, setLocalLoading] = useState(true);
  const [firestoreLoading, setFirestoreLoading] = useState(cloudEnabled);
  const [reportStudentId, setReportStudentId] = useState('class');
  const [reportFrom, setReportFrom] = useState('');
  const [reportTo, setReportTo] = useState('');

  const refreshLocal = useCallback(() => {
    try {
      setLocalSnapshot(getTeacherDashboardSnapshot());
      setLocalError('');
    } catch (cause) {
      setLocalSnapshot(null);
      setLocalError(
        cause instanceof Error
          ? cause.message
          : 'Unable to read teacher dashboard data from this browser.'
      );
    } finally {
      setLocalLoading(false);
    }
  }, []);

  const refreshFirestore = useCallback(async () => {
    setFirestoreLoading(true);
    setFirestoreError('');
    try {
      const current = await classroom('teacher');
      setFirestoreSnapshot(current);
      refreshDeviceRoster(current);
    } catch (cause) {
      setFirestoreSnapshot(null);
      setFirestoreError(cloudError(cause));
    } finally {
      setFirestoreLoading(false);
    }
  }, []);

  useEffect(() => {
    const frameId = window.requestAnimationFrame(() => {
      refreshLocal();
      if (cloudEnabled) void refreshFirestore();
    });
    const unsubscribe = subscribeToTeacherDashboard(refreshLocal);
    return () => {
      window.cancelAnimationFrame(frameId);
      unsubscribe();
    };
  }, [refreshFirestore, refreshLocal]);

  const usesFirestore = cloudEnabled && (tab === 'progress' || tab === 'reports');
  const snapshot = usesFirestore ? firestoreSnapshot : localSnapshot;
  const loading = usesFirestore ? firestoreLoading : localLoading;
  const error = usesFirestore ? firestoreError : localError;
  const refreshActive = () => {
    if (usesFirestore) void refreshFirestore();
    else refreshLocal();
  };

  const pendingCount = useMemo(
    () =>
      snapshot?.results.filter((result) => result.syncStatus === 'PENDING').length ??
      0,
    [snapshot]
  );

  const reportResults = useMemo(() => {
    if (!snapshot) return [];
    return snapshot.results.filter((result) => {
      const date = result.createdAt.slice(0, 10);
      return (
        (reportStudentId === 'class' || result.studentId === reportStudentId) &&
        (!reportFrom || date >= reportFrom) &&
        (!reportTo || date <= reportTo)
      );
    });
  }, [reportFrom, reportStudentId, reportTo, snapshot]);

  const dailyAccuracy = useMemo(() => {
    const groups = new Map<string, number[]>();
    for (const result of reportResults) {
      const date = result.createdAt.slice(0, 10);
      groups.set(date, [...(groups.get(date) ?? []), result.accuracy]);
    }
    return Array.from(groups.entries())
      .sort(([dateA], [dateB]) => dateA.localeCompare(dateB))
      .map(([date, accuracies]) => ({ date, accuracy: average(accuracies) ?? 0 }));
  }, [reportResults]);

  const isAssigned = useCallback(
    (studentId: string, activityId: string) =>
      localSnapshot?.assignments.some(
        (assignment) =>
          assignment.studentId === studentId &&
          assignment.activityId === activityId
      ) ?? false,
    [localSnapshot]
  );

  const handleAssignmentChange = (
    studentId: string,
    activityId: string,
    assigned: boolean
  ) => {
    try {
      setActivityAssigned(studentId, activityId, assigned);
      setLocalError('');
    } catch (cause) {
      setLocalError(
        cause instanceof Error ? cause.message : 'Unable to save activity assignment.'
      );
    }
  };

  const handleStarUpdate = (
    event: FormEvent<HTMLFormElement>,
    studentId: string
  ) => {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const rawStars = String(formData.get('totalStars') ?? '');
    const totalStars = Number(rawStars);
    try {
      if (!/^\d+$/.test(rawStars) || !Number.isSafeInteger(totalStars)) {
        throw new Error('Enter a non-negative whole number of stars.');
      }
      updateStudentStars(studentId, totalStars);
      setLocalError('');
    } catch (cause) {
      setLocalError(cause instanceof Error ? cause.message : 'Unable to save star total.');
    }
  };

  const handleExportReport = () => {
    if (!snapshot) return;
    const studentsById = new Map(
      snapshot.students.map((student) => [student.id, student.name])
    );
    const activitiesById = new Map(
      snapshot.activities.map((activity) => [activity.id, activity.title])
    );
    const headings = [
      'date',
      'student',
      'student_id',
      'activity',
      'activity_id',
      'attempts',
      'accuracy_percent',
      'completion_time_seconds',
      'stars_earned',
      'sync_status',
    ];
    const rows = reportResults.map((result) => [
      result.createdAt,
      studentsById.get(result.studentId) ?? `${result.studentId} (removed)`,
      result.studentId,
      activitiesById.get(result.activityId) ?? result.activityId,
      result.activityId,
      result.attempts,
      result.accuracy,
      result.completionTimeSec,
      result.starsEarned,
      result.syncStatus,
    ]);
    const csv = [headings, ...rows]
      .map((row) => row.map(csvCell).join(','))
      .join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `ppdk-teacher-report-${reportStudentId}-${new Date()
      .toISOString()
      .slice(0, 10)}.csv`;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  if (!snapshot) {
    return (
      <main className="min-h-screen bg-slate-50 p-6 text-slate-800">
        <p role={error ? 'alert' : 'status'} className="mx-auto max-w-5xl">
          {error || (loading
            ? usesFirestore
              ? 'Loading teacher data from Firestore…'
              : 'Loading local teacher data…'
            : 'Teacher dashboard data is unavailable.')}
        </p>
        {(error || !loading) && (
          <button
            type="button"
            onClick={refreshActive}
            className="mx-auto mt-3 block rounded-lg border border-slate-300 bg-white px-4 py-2 font-semibold"
          >
            {error ? 'Try again' : 'Refresh'}
          </button>
        )}
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-6 text-slate-800 sm:px-8">
      <div className="mx-auto max-w-6xl">
        <header className="mb-6 flex flex-wrap items-center justify-between gap-4 print:hidden">
          <div>
            <p className="text-sm font-bold text-violet-700">
              PPDK USM · {cloudEnabled ? 'Firebase mode' : 'Local prototype'}
            </p>
            <h1 className="text-3xl font-extrabold text-slate-900">Teacher dashboard</h1>
          </div>
          <div className="flex items-center gap-3">
            <span className="rounded-full bg-amber-100 px-3 py-2 text-sm font-bold text-amber-950">
              {cloudEnabled
                ? firestoreSnapshot
                  ? `${firestoreSnapshot.results.length} Firestore results`
                  : firestoreLoading
                    ? 'Loading Firestore results…'
                    : 'Firestore unavailable'
                : `${pendingCount} pending results`}
            </span>
            <Link
              href="/" onClick={() => void logout()}
              className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-slate-700 hover:bg-slate-50"
            >
              Home
            </Link>
          </div>
        </header>

        <p className="mb-5 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950 print:hidden">
          {cloudEnabled
            ? 'Progress and Reports load from Firestore; errors are shown without falling back to local demo data. Assignments and Rewards remain local to this browser. This dashboard does not provide secure staff authorization.'
            : 'This dashboard reads and writes this browser’s local data. It does not sync with a server or provide secure staff authorization.'}
        </p>

        {error && snapshot && (
          <p role="alert" className="mb-4 rounded-lg bg-rose-100 p-3 text-rose-900">
            {error}
          </p>
        )}
        {usesFirestore && firestoreLoading && snapshot && (
          <p role="status" className="mb-4 text-sm text-slate-600">
            Refreshing progress and report data from Firestore…
          </p>
        )}

        <nav
          aria-label="Teacher dashboard sections"
          role="tablist"
          className="mb-5 flex flex-wrap gap-2 print:hidden"
        >
          {TABS.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={tab === item.id}
              onClick={() => setTab(item.id)}
              className={`min-h-11 rounded-xl px-4 font-bold ${
                tab === item.id
                  ? 'bg-violet-800 text-white'
                  : 'border border-slate-300 bg-white text-slate-700 hover:bg-violet-50'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>

        {tab === 'progress' ? (
          <section
            role="tabpanel"
            aria-label="Student progress"
            className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"
          >
            <div className="flex flex-wrap items-end justify-between gap-2 p-5">
              <div>
                <h2 className="text-xl font-extrabold text-slate-900">Student progress</h2>
                <p className="mt-1 text-sm text-slate-600">
                  Accuracy and completion time are averages of recorded activity results.
                </p>
              </div>
              <button
                type="button"
                onClick={refreshActive}
                disabled={loading}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold hover:bg-slate-50"
              >
                {loading ? 'Refreshing…' : 'Refresh'}
              </button>
            </div>

            {snapshot.students.length === 0 ? (
              <p className="border-t border-slate-200 p-5 text-slate-600">
                {usesFirestore
                  ? 'No students are available in Firestore.'
                  : 'No students are available in local data.'}
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[760px] text-sm">
                  <thead className="bg-slate-100 text-xs uppercase tracking-wide text-slate-600">
                    <tr>
                      <th scope="col" className="px-4 py-3 text-left">Student</th>
                      <th scope="col" className="px-4 py-3 text-right">Attempts</th>
                      <th scope="col" className="px-4 py-3 text-right">Avg. accuracy</th>
                      <th scope="col" className="px-4 py-3 text-right">Avg. time</th>
                      <th scope="col" className="px-4 py-3 text-right">Stars</th>
                      <th scope="col" className="px-4 py-3 text-right">Sync status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {snapshot.students.map((student) => (
                      <StudentProgressRow
                        key={student.id}
                        student={student}
                        results={snapshot.results}
                      />
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        ) : tab === 'assign' ? (
          <section
            role="tabpanel"
            aria-label="Assign activities to students"
            className="space-y-4"
          >
            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <h2 className="text-xl font-extrabold text-slate-900">Assign activities</h2>
              <p className="mt-1 text-sm text-slate-600">
                Only checked activities will appear for that student. Changes are
                saved in this browser.
              </p>
            </div>
            {snapshot.students.length === 0 || snapshot.activities.length === 0 ? (
              <p className="rounded-xl border border-slate-200 bg-white p-5 text-slate-600">
                Add a student and load activities before creating assignments.
              </p>
            ) : (
              snapshot.students.map((student) => (
                <section
                  key={student.id}
                  aria-labelledby={`assign-${student.id}`}
                  className="rounded-2xl border border-slate-200 bg-white p-5"
                >
                  <h3
                    id={`assign-${student.id}`}
                    className="mb-3 font-extrabold text-slate-900"
                  >
                    <span className="mr-2" aria-hidden="true">{student.avatarUrl}</span>
                    {student.name}
                  </h3>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {snapshot.activities.map((activity) => {
                      const checked = isAssigned(student.id, activity.id);
                      return (
                        <label
                          key={activity.id}
                          className="flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border border-slate-200 px-3 py-2 hover:bg-violet-50"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(event) =>
                              handleAssignmentChange(
                                student.id,
                                activity.id,
                                event.target.checked
                              )
                            }
                            className="size-5 accent-violet-800"
                          />
                          <span aria-hidden="true">{activity.promptEmoji ?? '📘'}</span>
                          <span className="font-semibold text-slate-800">
                            {activity.title}
                          </span>
                          <span className="ml-auto text-xs capitalize text-slate-500">
                            {activity.format}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </section>
              ))
            )}
          </section>
        ) : tab === 'rewards' ? (
          <section
            role="tabpanel"
            aria-label="Student rewards"
            className="space-y-4"
          >
            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <h2 className="text-xl font-extrabold text-slate-900">Reward totals</h2>
              <p className="mt-1 text-sm text-slate-600">
                Set the student’s current star total. This does not edit past activity
                results or their recorded stars earned.
              </p>
            </div>
            {snapshot.students.length === 0 ? (
              <p className="rounded-xl border border-slate-200 bg-white p-5 text-slate-600">
                No students are available in local data.
              </p>
            ) : (
              <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
                {snapshot.students.map((student) => (
                  <form
                    key={`${student.id}-${student.totalStars}`}
                    onSubmit={(event) => handleStarUpdate(event, student.id)}
                    className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 p-4 last:border-b-0"
                  >
                    <div>
                      <p className="font-bold text-slate-900">
                        <span className="mr-2" aria-hidden="true">{student.avatarUrl}</span>
                        {student.name}
                      </p>
                      <p className="text-xs text-slate-500">{student.id}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <label
                        htmlFor={`stars-${student.id}`}
                        className="text-sm font-semibold text-slate-700"
                      >
                        Total stars
                      </label>
                      <input
                        id={`stars-${student.id}`}
                        name="totalStars"
                        type="number"
                        min="0"
                        step="1"
                        defaultValue={student.totalStars}
                        required
                        className="min-h-11 w-24 rounded-lg border border-slate-300 px-3 text-right tabular-nums"
                      />
                      <button
                        type="submit"
                        className="min-h-11 rounded-lg bg-violet-800 px-4 font-bold text-white hover:bg-violet-900"
                      >
                        Save
                      </button>
                    </div>
                  </form>
                ))}
              </div>
            )}
          </section>
        ) : tab === 'reports' ? (
          <section
            role="tabpanel"
            aria-label="Student and class reports"
            className="teacher-report rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
          >
            <div className="teacher-report-controls mb-5 grid gap-4 border-b border-slate-200 pb-5 sm:grid-cols-4 print:hidden">
              <div>
                <label
                  htmlFor="report-student"
                  className="block text-sm font-bold text-slate-700"
                >
                  Report
                </label>
                <select
                  id="report-student"
                  value={reportStudentId}
                  onChange={(event) => setReportStudentId(event.target.value)}
                  className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3"
                >
                  <option value="class">Whole class</option>
                  {snapshot.students.map((student) => (
                    <option key={student.id} value={student.id}>
                      {student.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label
                  htmlFor="report-from"
                  className="block text-sm font-bold text-slate-700"
                >
                  From date
                </label>
                <input
                  id="report-from"
                  type="date"
                  value={reportFrom}
                  onChange={(event) => setReportFrom(event.target.value)}
                  className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3"
                />
              </div>
              <div>
                <label
                  htmlFor="report-to"
                  className="block text-sm font-bold text-slate-700"
                >
                  To date
                </label>
                <input
                  id="report-to"
                  type="date"
                  value={reportTo}
                  onChange={(event) => setReportTo(event.target.value)}
                  className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3"
                />
              </div>
              <div className="flex items-end gap-2">
                <button
                  type="button"
                  onClick={refreshActive}
                  disabled={loading}
                  className="min-h-11 rounded-lg border border-slate-300 px-3 text-sm font-bold hover:bg-slate-50"
                >
                  {loading ? 'Refreshing…' : 'Refresh'}
                </button>
                <button
                  type="button"
                  onClick={handleExportReport}
                  className="min-h-11 flex-1 rounded-lg bg-violet-800 px-3 text-sm font-bold text-white hover:bg-violet-900"
                >
                  Export CSV
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="min-h-11 rounded-lg border border-slate-300 px-3 text-sm font-bold hover:bg-slate-50"
                >
                  Print
                </button>
              </div>
            </div>

            {reportFrom && reportTo && reportFrom > reportTo ? (
              <p role="alert" className="rounded-lg bg-rose-100 p-3 text-rose-900">
                The start date must be on or before the end date.
              </p>
            ) : (
              <>
                <div className="mb-6">
                  <h2 className="text-2xl font-extrabold text-slate-900">
                    {reportStudentId === 'class'
                      ? 'Class report'
                      : `Report: ${
                          snapshot.students.find(
                            (student) => student.id === reportStudentId
                          )?.name ?? 'Student'
                        }`}
                  </h2>
                  <p className="mt-1 text-sm text-slate-600">
                    Dates use the UTC date from each result timestamp. Accuracy is
                    averaged across completed activity results.
                  </p>
                </div>

                <div className="mb-6 grid gap-3 sm:grid-cols-4">
                  <div className="rounded-xl bg-slate-50 p-4">
                    <p className="text-xs font-bold uppercase text-slate-500">Results</p>
                    <p className="mt-1 text-2xl font-extrabold">{reportResults.length}</p>
                  </div>
                  <div className="rounded-xl bg-slate-50 p-4">
                    <p className="text-xs font-bold uppercase text-slate-500">Avg. accuracy</p>
                    <p className="mt-1 text-2xl font-extrabold">
                      {average(reportResults.map((result) => result.accuracy)) ?? '—'}
                      {reportResults.length > 0 ? '%' : ''}
                    </p>
                  </div>
                  <div className="rounded-xl bg-slate-50 p-4">
                    <p className="text-xs font-bold uppercase text-slate-500">Attempts</p>
                    <p className="mt-1 text-2xl font-extrabold">
                      {reportResults.reduce((total, result) => total + result.attempts, 0)}
                    </p>
                  </div>
                  <div className="rounded-xl bg-slate-50 p-4">
                    <p className="text-xs font-bold uppercase text-slate-500">Stars earned</p>
                    <p className="mt-1 text-2xl font-extrabold">
                      {reportResults.reduce(
                        (total, result) => total + result.starsEarned,
                        0
                      )}
                    </p>
                  </div>
                </div>

                <section aria-label="Daily accuracy chart" className="mb-7">
                  <h3 className="mb-3 font-bold text-slate-900">
                    Average accuracy by day
                  </h3>
                  {dailyAccuracy.length === 0 ? (
                    <p className="text-sm text-slate-600">No results in this date range.</p>
                  ) : (
                    <div className="flex min-h-52 items-end gap-3 overflow-x-auto rounded-xl bg-slate-50 p-4">
                      {dailyAccuracy.map(({ date, accuracy }) => (
                        <div
                          key={date}
                          className="flex min-w-14 flex-col items-center justify-end gap-2"
                          title={`${date}: ${accuracy}%`}
                        >
                          <span className="text-xs font-bold tabular-nums">{accuracy}%</span>
                          <div
                            className="w-8 rounded-t-md bg-violet-700"
                            style={{ height: `${Math.max(4, accuracy * 1.4)}px` }}
                            aria-hidden="true"
                          />
                          <span className="text-[10px] text-slate-600">{date.slice(5)}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                <div className="overflow-x-auto">
                  <table className="w-full min-w-[740px] text-sm">
                    <thead className="bg-slate-100 text-xs uppercase text-slate-600">
                      <tr>
                        <th scope="col" className="px-3 py-2 text-left">Date</th>
                        <th scope="col" className="px-3 py-2 text-left">Student</th>
                        <th scope="col" className="px-3 py-2 text-left">Activity</th>
                        <th scope="col" className="px-3 py-2 text-right">Attempts</th>
                        <th scope="col" className="px-3 py-2 text-right">Accuracy</th>
                        <th scope="col" className="px-3 py-2 text-right">Time</th>
                        <th scope="col" className="px-3 py-2 text-right">Stars</th>
                        <th scope="col" className="px-3 py-2 text-right">Sync</th>
                      </tr>
                    </thead>
                    <tbody>
                      {[...reportResults]
                        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
                        .map((result) => (
                          <tr key={result.recordId} className="border-t border-slate-200">
                            <td className="px-3 py-2">{result.createdAt.slice(0, 10)}</td>
                            <td className="px-3 py-2">
                              {snapshot.students.find(
                                (student) => student.id === result.studentId
                              )?.name ?? `${result.studentId} (removed)`}
                            </td>
                            <td className="px-3 py-2">
                              {snapshot.activities.find(
                                (activity) => activity.id === result.activityId
                              )?.title ?? result.activityId}
                            </td>
                            <td className="px-3 py-2 text-right">{result.attempts}</td>
                            <td className="px-3 py-2 text-right">{result.accuracy}%</td>
                            <td className="px-3 py-2 text-right">{result.completionTimeSec}s</td>
                            <td className="px-3 py-2 text-right">{result.starsEarned}</td>
                            <td className="px-3 py-2 text-right">{result.syncStatus}</td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </section>
        ) : (
          <section role="tabpanel" aria-label="Student profile management">
            <StaffProfileManager role="teacher" embedded />
          </section>
        )}
      </div>
    </main>
  );
}
