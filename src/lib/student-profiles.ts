import type { Student } from '@/lib/data';

export type StaffRole = 'teacher' | 'admin';

export interface AuthorizedStudent extends Student {
  authorizedBy: StaffRole;
  authorizedAt: string;
}

export const AUTHORIZED_STUDENTS_STORAGE_KEY = 'ppdk_authorized_student_profiles';
export const TEACHER_CODE_STORAGE_KEY = 'ppdk_demo_teacher_code';

function createTeacherCode(): string {
  return `PPDK-${crypto.randomUUID().replace(/-/g, '').slice(0, 6).toUpperCase()}`;
}

export function getOrCreateTeacherCode(): string {
  const savedCode = window.localStorage.getItem(TEACHER_CODE_STORAGE_KEY);
  if (savedCode) return savedCode;

  const code = createTeacherCode();
  window.localStorage.setItem(TEACHER_CODE_STORAGE_KEY, code);
  return code;
}

export function rotateTeacherCode(): string {
  const code = createTeacherCode();
  window.localStorage.setItem(TEACHER_CODE_STORAGE_KEY, code);
  return code;
}

export function isTeacherCodeValid(code: string): boolean {
  const savedCode = window.localStorage.getItem(TEACHER_CODE_STORAGE_KEY);
  return Boolean(savedCode && code.trim().toUpperCase() === savedCode);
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

export function authorizeStudentWithTeacherCode(
  name: string,
  avatarUrl: string,
  teacherCode: string
): AuthorizedStudent {
  if (!isTeacherCodeValid(teacherCode)) {
    throw new Error('That teacher code is not valid. Please check with your teacher.');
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
