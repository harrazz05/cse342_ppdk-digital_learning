export type DemoStaffRole = 'teacher' | 'admin';

export interface DemoStaffAccount {
  staffId: string;
  email: string;
  demoHash: string;
  role: DemoStaffRole;
}

export const DEMO_STAFF_ACCOUNTS: DemoStaffAccount[] = [
  {
    staffId: 'TCH-001',
    email: 'teacher.one@ppdk-usm.test',
    demoHash: '8a934c2806e26717410e23cd7ad035cd7dd82508bcdb8fffec14ee6d31fb0fa8',
    role: 'teacher',
  },
  {
    staffId: 'TCH-002',
    email: 'teacher.two@ppdk-usm.test',
    demoHash: 'c71c12b5f328f0f13084ffed9cb00a3dadda57399869b20ca0ec05b2fcf8cd97',
    role: 'teacher',
  },
  {
    staffId: 'TCH-003',
    email: 'teacher.three@ppdk-usm.test',
    demoHash: '7c35ddc56445b42332cd7e8075c745a5347fc7521ca5b80b988ed5c2f9b92587',
    role: 'teacher',
  },
  {
    staffId: 'ADM-001',
    email: 'admin@ppdk-usm.test',
    demoHash: 'ad10365c78adb142eb1d4c294bf3390c14d317b21c05d2324534267bfb068aba',
    role: 'admin',
  },
  {
    staffId: 'ADM-002',
    email: 'admin.backup@ppdk-usm.test',
    demoHash: 'ef1dcecbca34dd3737c7690cf30d6e2d9b123b68cfcec72da07153223166c15c',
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

/** Local demo compatibility only. Never grants Firebase permissions. */
export async function matchesDemo(account: DemoStaffAccount, password: string) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(password));
  return Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, '0')).join('') === account.demoHash;
}
