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

// Only staff removal of legacy records remains supported.
export function removeStudentAccount(studentId: string): void {
  const accounts = readStudentAccounts();
  window.localStorage.setItem(
    STUDENT_ACCOUNTS_STORAGE_KEY,
    JSON.stringify(accounts.filter((account) => account.studentId !== studentId))
  );
}
