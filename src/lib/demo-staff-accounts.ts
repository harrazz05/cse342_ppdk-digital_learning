export type DemoStaffRole = 'teacher' | 'admin';

export interface DemoStaffAccount {
  email: string;
  password: string;
  role: DemoStaffRole;
}

export const DEMO_STAFF_ACCOUNTS: DemoStaffAccount[] = [
  {
    email: 'teacher.one@ppdk-usm.test',
    password: 'LearnTeacher123!',
    role: 'teacher',
  },
  {
    email: 'teacher.two@ppdk-usm.test',
    password: 'LearnTeacher456!',
    role: 'teacher',
  },
  {
    email: 'teacher.three@ppdk-usm.test',
    password: 'LearnTeacher789!',
    role: 'teacher',
  },
  {
    email: 'admin@ppdk-usm.test',
    password: 'PPDKAdmin123!',
    role: 'admin',
  },
  {
    email: 'admin.backup@ppdk-usm.test',
    password: 'PPDKAdmin456!',
    role: 'admin',
  },
];
