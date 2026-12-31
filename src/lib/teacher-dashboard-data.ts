import {
  getResults,
  getStudentStarTotal,
  readStoredActivities,
  readStoredStudents,
  setStudentStarTotal,
  type Activity,
  type ActivityResult,
  type Student,
} from '@/lib/data';
import {
  authorizeStudentProfile,
  readAuthorizedStudents,
  removeAuthorizedStudentProfile,
  type AuthorizedStudent,
  type StaffRole,
} from '@/lib/student-profiles';
import { readDeviceRoster, rosterChanged } from './picture-roster';
import { removeStudentAccount } from '@/lib/student-accounts';

export type { AuthorizedStudent, StaffRole };

export interface ActivityAssignment {
  studentId: string;
  activityId: string;
  assignedAt: string;
}

export interface TeacherDashboardSnapshot {
  students: Student[];
  activities: Activity[];
  results: ActivityResult[];
  assignments: ActivityAssignment[];
}

export const TEACHER_DASHBOARD_CHANGE_EVENT = 'ppdk:teacher-dashboard-change';

const ASSIGNMENTS_STORAGE_KEY = 'ppdk_teacher_activity_assignments';
const ASSIGNMENT_SETUP_STORAGE_KEY = 'ppdk_teacher_assignment_setup';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function assignmentKey(studentId: string, activityId: string): string {
  return `${studentId}\u0000${activityId}`;
}

function readAssignments(): ActivityAssignment[] {
  const raw = window.localStorage.getItem(ASSIGNMENTS_STORAGE_KEY);
  if (raw === null) return [];

  const parsed: unknown = JSON.parse(raw);
  if (!Array.isArray(parsed)) {
    throw new Error('Saved activity assignments have an invalid format.');
  }

  const seen = new Set<string>();
  const assignments = parsed.map((value): ActivityAssignment => {
    if (
      !isRecord(value) ||
      typeof value.studentId !== 'string' ||
      !value.studentId.trim() ||
      typeof value.activityId !== 'string' ||
      !value.activityId.trim() ||
      typeof value.assignedAt !== 'string' ||
      !Number.isFinite(Date.parse(value.assignedAt))
    ) {
      throw new Error('A saved activity assignment is missing required details.');
    }

    const key = assignmentKey(value.studentId, value.activityId);
    if (seen.has(key)) {
      throw new Error('Duplicate student/activity assignments were found.');
    }
    seen.add(key);

    return {
      studentId: value.studentId,
      activityId: value.activityId,
      assignedAt: value.assignedAt,
    };
  });

  return assignments;
}

function readConfiguredStudentIds(
  assignments: ActivityAssignment[]
): Set<string> {
  const raw = window.localStorage.getItem(ASSIGNMENT_SETUP_STORAGE_KEY);
  const configuredIds = new Set<string>();

  if (raw !== null) {
    const parsed: unknown = JSON.parse(raw);
    if (
      !Array.isArray(parsed) ||
      !parsed.every((id) => typeof id === 'string' && id.trim()) ||
      new Set(parsed).size !== parsed.length
    ) {
      throw new Error('Saved assignment setup has an invalid format.');
    }
    for (const id of parsed) configuredIds.add(id);
  }

  for (const assignment of assignments) {
    configuredIds.add(assignment.studentId);
  }
  return configuredIds;
}

function writeConfiguredStudentIds(studentIds: Set<string>): void {
  window.localStorage.setItem(
    ASSIGNMENT_SETUP_STORAGE_KEY,
    JSON.stringify(Array.from(studentIds))
  );
}

function notifyDashboardChanged(): void {
  window.dispatchEvent(new Event(TEACHER_DASHBOARD_CHANGE_EVENT));
}

export function getTeacherDashboardSnapshot(): TeacherDashboardSnapshot {
  const studentsById = new Map<string, Student>();

  for (const student of readStoredStudents()) {
    studentsById.set(student.id, student);
  }

  for (const profile of readAuthorizedStudents()) {
    if (!studentsById.has(profile.id)) {
      studentsById.set(profile.id, profile);
    }
  }

  const roster = readDeviceRoster();
  for (const student of roster?.students ?? []) studentsById.set(student.id, student);
  const activities = new Map(readStoredActivities().map(a => [a.id, a]));
  for (const activity of roster?.activities ?? []) activities.set(activity.id, activity);

  const students = Array.from(studentsById.values()).map((student) => ({
    ...student,
    totalStars: getStudentStarTotal(student.id, student.totalStars),
  }));

  return {
    students,
    activities: Array.from(activities.values()),
    results: getResults(),
    assignments: readAssignments(),
  };
}

export function getStudentActivities(
  studentId: string,
  availableActivities: Activity[] = readStoredActivities()
): {
  activities: Activity[];
  hasConfiguredAssignments: boolean;
} {
  const assignments = readAssignments();
  const configuredStudentIds = readConfiguredStudentIds(assignments);
  const hasConfiguredAssignments = configuredStudentIds.has(studentId);

  if (!hasConfiguredAssignments) {
    return { activities: availableActivities, hasConfiguredAssignments };
  }

  const assignedIds = new Set(
    assignments
      .filter((assignment) => assignment.studentId === studentId)
      .map((assignment) => assignment.activityId)
  );
  return {
    activities: availableActivities.filter((activity) => assignedIds.has(activity.id)),
    hasConfiguredAssignments,
  };
}

export function setActivityAssigned(
  studentId: string,
  activityId: string,
  assigned: boolean
): void {
  const snapshot = getTeacherDashboardSnapshot();
  if (!snapshot.students.some((student) => student.id === studentId)) {
    throw new Error('Unknown student.');
  }
  if (!snapshot.activities.some((activity) => activity.id === activityId)) {
    throw new Error('Unknown activity.');
  }

  const assignments = snapshot.assignments;
  const key = assignmentKey(studentId, activityId);
  const exists = assignments.some(
    (assignment) => assignmentKey(assignment.studentId, assignment.activityId) === key
  );
  if (exists === assigned) return;

  const updated = assigned
    ? [...assignments, { studentId, activityId, assignedAt: new Date().toISOString() }]
    : assignments.filter(
        (assignment) =>
          assignmentKey(assignment.studentId, assignment.activityId) !== key
      );

  const configuredStudentIds = readConfiguredStudentIds(assignments);
  configuredStudentIds.add(studentId);
  if (!assigned) writeConfiguredStudentIds(configuredStudentIds);
  window.localStorage.setItem(ASSIGNMENTS_STORAGE_KEY, JSON.stringify(updated));
  if (assigned) writeConfiguredStudentIds(configuredStudentIds);
  notifyDashboardChanged();
}

export function updateStudentStars(studentId: string, totalStars: number): void {
  const students = getTeacherDashboardSnapshot().students;
  if (!students.some((student) => student.id === studentId)) {
    throw new Error('Unknown student.');
  }
  if (!Number.isSafeInteger(totalStars) || totalStars < 0) {
    throw new Error('Star total must be a non-negative whole number.');
  }

  setStudentStarTotal(studentId, totalStars);
  notifyDashboardChanged();
}

export function getAuthorizedProfiles(): AuthorizedStudent[] {
  return readAuthorizedStudents();
}

export function authorizeProfile(
  name: string,
  avatarUrl: string,
  role: StaffRole
): AuthorizedStudent {
  const profile = authorizeStudentProfile(name, avatarUrl, role);
  notifyDashboardChanged();
  return profile;
}

export function revokeProfile(studentId: string): void {
  removeStudentAccount(studentId);
  removeAuthorizedStudentProfile(studentId);
  notifyDashboardChanged();
}

export function subscribeToTeacherDashboard(
  callback: () => void
): () => void {
  window.addEventListener('storage', callback);
  window.addEventListener(rosterChanged, callback);
  window.addEventListener(TEACHER_DASHBOARD_CHANGE_EVENT, callback);
  return () => {
    window.removeEventListener('storage', callback);
    window.removeEventListener(rosterChanged, callback);
    window.removeEventListener(TEACHER_DASHBOARD_CHANGE_EVENT, callback);
  };
}
