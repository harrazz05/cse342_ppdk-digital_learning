export interface StudentAccount {
  studentId: string;
  username: string;
  passwordSalt: string;
  passwordHash: string;
}

const STUDENT_ACCOUNTS_STORAGE_KEY = 'ppdk_demo_student_accounts';

function readStudentAccounts(): StudentAccount[] {
  const raw = window.localStorage.getItem(STUDENT_ACCOUNTS_STORAGE_KEY);
  if (!raw) return [];

  const accounts: unknown = JSON.parse(raw);
  if (!Array.isArray(accounts)) {
    throw new Error('Saved student accounts have an invalid format.');
  }

  return accounts.map((account): StudentAccount => {
    if (
      typeof account !== 'object' ||
      account === null ||
      !('studentId' in account) ||
      typeof account.studentId !== 'string' ||
      !('username' in account) ||
      typeof account.username !== 'string' ||
      !('passwordSalt' in account) ||
      typeof account.passwordSalt !== 'string' ||
      !('passwordHash' in account) ||
      typeof account.passwordHash !== 'string'
    ) {
      throw new Error('A saved student account is missing required details.');
    }

    return {
      studentId: account.studentId,
      username: account.username,
      passwordSalt: account.passwordSalt,
      passwordHash: account.passwordHash,
    };
  });
}

async function hashPassword(password: string, salt: string): Promise<string> {
  const data = new TextEncoder().encode(`${salt}:${password}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, '0')
  ).join('');
}

export async function createStudentAccount(
  studentId: string,
  username: string,
  password: string
): Promise<void> {
  const normalizedUsername = username.trim().toLocaleLowerCase();
  const accounts = readStudentAccounts();
  if (
    accounts.some((account) => account.username === normalizedUsername)
  ) {
    throw new Error('That username is already in use. Please choose another.');
  }

  const passwordSalt = crypto.randomUUID();
  const passwordHash = await hashPassword(password, passwordSalt);
  window.localStorage.setItem(
    STUDENT_ACCOUNTS_STORAGE_KEY,
    JSON.stringify([
      ...accounts,
      {
        studentId,
        username: normalizedUsername,
        passwordSalt,
        passwordHash,
      },
    ])
  );
}

export async function verifyStudentAccount(
  username: string,
  password: string
): Promise<StudentAccount | null> {
  const normalizedUsername = username.trim().toLocaleLowerCase();
  const account = readStudentAccounts().find(
    (item) => item.username === normalizedUsername
  );
  if (!account) return null;

  const passwordHash = await hashPassword(password, account.passwordSalt);
  return passwordHash === account.passwordHash ? account : null;
}

export function removeStudentAccount(studentId: string): void {
  const accounts = readStudentAccounts();
  window.localStorage.setItem(
    STUDENT_ACCOUNTS_STORAGE_KEY,
    JSON.stringify(accounts.filter((account) => account.studentId !== studentId))
  );
}
