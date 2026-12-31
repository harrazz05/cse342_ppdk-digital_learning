export type DemoStaffRole = 'teacher' | 'admin';

export interface DemoStaffAccount {
  staffId: string;
  email: string;
  password: string;
  role: DemoStaffRole;
}

export const DEMO_STAFF_ACCOUNTS: DemoStaffAccount[] = [
  {
    staffId: 'TCH-001',
    email: 'teacher.one@ppdk-usm.test',
    password: 'LearnTeacher123!',
    role: 'teacher',
  },
  {
    staffId: 'TCH-002',
    email: 'teacher.two@ppdk-usm.test',
    password: 'LearnTeacher456!',
    role: 'teacher',
  },
  {
    staffId: 'TCH-003',
    email: 'teacher.three@ppdk-usm.test',
    password: 'LearnTeacher789!',
    role: 'teacher',
  },
  {
    staffId: 'ADM-001',
    email: 'admin@ppdk-usm.test',
    password: 'PPDKAdmin123!',
    role: 'admin',
  },
  {
    staffId: 'ADM-002',
    email: 'admin.backup@ppdk-usm.test',
    password: 'PPDKAdmin456!',
    role: 'admin',
  },
];

export function isStaffIdValid(staffId: string): boolean {
  const normalizedStaffId = staffId.trim().toLocaleUpperCase();
  return DEMO_STAFF_ACCOUNTS.some(
    (account) => account.staffId === normalizedStaffId
  );
}

export function isTeacherIdValid(staffId: string): boolean {
  const normalizedStaffId = staffId.trim().toLocaleUpperCase();
  return DEMO_STAFF_ACCOUNTS.some(
    (account) =>
      account.role === 'teacher' && account.staffId === normalizedStaffId
  );
}
