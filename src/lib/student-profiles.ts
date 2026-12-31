import type { Student } from '@/lib/data';
import {
  isStaffIdValid,
  isTeacherIdValid,
} from '@/lib/demo-staff-accounts';

export type StaffRole = 'teacher' | 'admin';

export interface AuthorizedStudent extends Student {
  authorizedBy: StaffRole;
  authorizedAt: string;
}

export const AUTHORIZED_STUDENTS_STORAGE_KEY = 'ppdk_authorized_student_profiles';

export function isPictureLoginAccessValid(access: string): boolean {
  return isStaffIdValid(access);
}

export function isTeacherIdValidForSignup(staffId: string): boolean {
  return isTeacherIdValid(staffId);
}

export function readAuthorizedStudents(): AuthorizedStudent[] {
  const raw = window.localStorage.getItem(AUTHORIZED_STUDENTS_STORAGE_KEY);
  if (!raw) return [];

  const profiles: unknown = JSON.parse(raw);
  if (!Array.isArray(profiles)) {
    throw new Error('Saved student profiles have an invalid format.');
  }

  return profiles.map((profile): AuthorizedStudent => {
    if (
      typeof profile !== 'object' ||
      profile === null ||
      !('id' in profile) ||
      typeof profile.id !== 'string' ||
      !('name' in profile) ||
      typeof profile.name !== 'string' ||
      !('avatarUrl' in profile) ||
      typeof profile.avatarUrl !== 'string' ||
      !('totalStars' in profile) ||
      typeof profile.totalStars !== 'number' ||
      !('authorizedBy' in profile) ||
      (profile.authorizedBy !== 'teacher' && profile.authorizedBy !== 'admin') ||
      !('authorizedAt' in profile) ||
      typeof profile.authorizedAt !== 'string'
    ) {
      throw new Error('A saved student profile is missing authorization details.');
    }

    return {
      id: profile.id,
      name: profile.name,
      avatarUrl: profile.avatarUrl,
      totalStars: profile.totalStars,
      authorizedBy: profile.authorizedBy,
      authorizedAt: profile.authorizedAt,
    };
  });
}

export function authorizeStudentProfile(
  name: string,
  avatarUrl: string,
  authorizedBy: StaffRole
): AuthorizedStudent {
  const profiles = readAuthorizedStudents();
  const normalizedName = name.trim();

  if (profiles.some((profile) => profile.name.toLocaleLowerCase() === normalizedName.toLocaleLowerCase())) {
    throw new Error('A student profile with this name already exists.');
  }

  const student: AuthorizedStudent = {
    id: `stu-${crypto.randomUUID()}`,
    name: normalizedName,
    avatarUrl,
    totalStars: 0,
    authorizedBy,
    authorizedAt: new Date().toISOString(),
  };

  window.localStorage.setItem(
    AUTHORIZED_STUDENTS_STORAGE_KEY,
    JSON.stringify([...profiles, student])
  );
  return student;
}

export function authorizeStudentWithTeacherId(
  name: string,
  avatarUrl: string,
  teacherId: string
): AuthorizedStudent {
  if (!isTeacherIdValidForSignup(teacherId)) {
    throw new Error('That teacher ID is not valid. Please check with your teacher.');
  }
  return authorizeStudentProfile(name, avatarUrl, 'teacher');
}

export function removeAuthorizedStudentProfile(id: string): void {
  const profiles = readAuthorizedStudents();
  window.localStorage.setItem(
    AUTHORIZED_STUDENTS_STORAGE_KEY,
    JSON.stringify(profiles.filter((profile) => profile.id !== id))
  );
}
