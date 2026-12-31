'use client';

import Link from 'next/link';
import CloudWorkspace, { type Workspace } from '../cloud-workspace';
import { changeProfile } from '@/lib/firestore';
import { logout } from '@/lib/firebase';
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import {
  addStudent,
  deleteStudent,
  getActivities,
  getPendingRecords,
  getResults,
  getStudents,
  initializeData,
  resetData,
  saveResult,
  syncPendingRecords,
  updateStudent,
  type Activity,
  type ActivityResult,
  type Domain,
  type Student,
  type SyncStatus,
} from '@/lib/data';
import {
  AUTHORIZED_STUDENTS_STORAGE_KEY,
  readAuthorizedStudents,
  type AuthorizedStudent,
} from '@/lib/student-profiles';

/* ============================================================================
 * 1. TYPES & CONSTANTS (STRICTLY NO `any`)
 * ============================================================================ */

type AdminTab = 'students' | 'staff' | 'config' | 'qa' | 'audit';
type QueueFilter = 'ALL' | SyncStatus;
type StaffRole = 'teacher' | 'admin';
type StaffStatus = 'active' | 'inactive';
type AuditLevel = 'info' | 'success' | 'warning' | 'error';

interface StaffAccount {
  id: string;
  name: string;
  email: string;
  role: StaffRole;
  assignedClass: string;
  status: StaffStatus;
  createdAt: string;
}

interface PlatformConfig {
  centerName: string;
  activeClass: string;
  environment: 'Classroom Prototype' | 'QA Sandbox';
  defaultSoundEnabled: boolean;
  autoSyncOnReconnect: boolean;
}

interface AuditLogEntry {
  id: string;
  timestamp: string;
  action: string;
  detail: string;
  level: AuditLevel;
}

interface ModalState {
  type: 'delete-student' | 'delete-staff' | 'reset-all';
  targetId?: string;
  targetName?: string;
}

interface ValidationResult<T> {
  ok: true;
  data: T;
}

interface ValidationError {
  ok: false;
  errors: Record<string, string>;
}

type ParseResult<T> = ValidationResult<T> | ValidationError;

const ADMIN_STORAGE_KEYS = {
  staff: 'ppdk_admin_staff',
  config: 'ppdk_admin_config',
  audit: 'ppdk_admin_audit_log',
} as const;

const AVATAR_OPTIONS = [
  '🦋',
  '🦁',
  '🐼',
  '🐬',
  '🐢',
  '🐰',
  '🦊',
  '🐻',
  '🐧',
  '🐨',
  '🐸',
  '🦉',
] as const;

const DEFAULT_STAFF: StaffAccount[] = [
  {
    id: 'staff-01',
    name: 'Cikgu Aminah',
    email: 'aminah@ppdk.usm.my',
    role: 'teacher',
    assignedClass: 'Bintang Class',
    status: 'active',
    createdAt: '2026-10-01T08:00:00.000Z',
  },
  {
    id: 'staff-02',
    name: 'Nazrul Hakim',
    email: 'admin@ppdk.usm.my',
    role: 'admin',
    assignedClass: 'All Classes',
    status: 'active',
    createdAt: '2026-10-01T08:05:00.000Z',
  },
];

const DEFAULT_CONFIG: PlatformConfig = {
  centerName: 'PPDK USM',
  activeClass: 'Bintang Class',
  environment: 'Classroom Prototype',
  defaultSoundEnabled: true,
  autoSyncOnReconnect: true,
};

const DOMAIN_LABELS: Record<Domain, string> = {
  literacy: 'Literacy',
  numeracy: 'Numeracy',
  cognitive: 'Cognitive',
  communication: 'Communication',
  social: 'Social',
};

const FOCUS =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900 focus-visible:ring-offset-2';

const INPUT_CLASS =
  'mt-1.5 w-full rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 shadow-xs transition-colors hover:border-zinc-300 focus:border-zinc-900 focus:outline-none focus:ring-2 focus:ring-zinc-900/10';

const BTN_PRIMARY = `${FOCUS} inline-flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-md bg-zinc-900 px-3.5 text-sm font-medium text-white shadow-xs transition-colors hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-50`;
const BTN_SECONDARY = `${FOCUS} inline-flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-md border border-zinc-200 bg-white px-3 text-sm font-medium text-zinc-900 shadow-xs transition-colors hover:bg-zinc-50 hover:border-zinc-300 disabled:cursor-not-allowed disabled:opacity-50`;
const BTN_DANGER = `${FOCUS} inline-flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-md bg-red-600 px-3.5 text-sm font-medium text-white shadow-xs transition-colors hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50`;
const BTN_DANGER_OUTLINE = `${FOCUS} inline-flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-md border border-red-200 bg-white px-3 text-sm font-medium text-red-700 shadow-xs transition-colors hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50`;
const BTN_GHOST_SM = `${FOCUS} inline-flex h-7 cursor-pointer items-center justify-center gap-1 rounded-md px-2 text-xs font-medium text-zinc-600 transition-colors hover:bg-zinc-100 hover:text-zinc-900`;

const MAX_AUDIT_ENTRIES = 100;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/* ============================================================================
 * 2. CRISP LUCIDE-STYLE ICON SET (ZERO EXTRA DEPENDENCIES)
 * ============================================================================ */

function Icon({
  children,
  className = 'size-4',
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <svg
      aria-hidden="true"
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`shrink-0 ${className}`}
    >
      {children}
    </svg>
  );
}

const Icons = {
  ArrowLeft: () => (
    <Icon>
      <path d="m12 19-7-7 7-7" />
      <path d="M19 12H5" />
    </Icon>
  ),
  Users: () => (
    <Icon>
      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
      <path d="M16 3.13a4 4 0 0 1 0 7.75" />
    </Icon>
  ),
  ShieldCheck: () => (
    <Icon>
      <path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" />
      <path d="m9 12 2 2 4-4" />
    </Icon>
  ),
  Settings: () => (
    <Icon>
      <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
      <circle cx="12" cy="12" r="3" />
    </Icon>
  ),
  Activity: () => (
    <Icon>
      <path d="M22 12h-2.48a2 2 0 0 0-1.93 1.46l-2.35 8.36a.25.25 0 0 1-.48 0L9.24 2.18a.25.25 0 0 0-.48 0l-2.35 8.36A2 2 0 0 1 4.49 12H2" />
    </Icon>
  ),
  ScrollText: () => (
    <Icon>
      <path d="M15 12h-5" />
      <path d="M15 8h-5" />
      <path d="M19 17V5a2 2 0 0 0-2-2H4" />
      <path d="M8 21h12a2 2 0 0 0 2-2v-1a1 1 0 0 0-1-1H11a1 1 0 0 0-1 1v1a2 2 0 1 1-4 0V5a2 2 0 1 0-4 0v2a1 1 0 0 0 1 1h3" />
    </Icon>
  ),
  Refresh: () => (
    <Icon className="size-3.5">
      <path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" />
      <path d="M21 3v5h-5" />
      <path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16" />
      <path d="M8 16H3v5" />
    </Icon>
  ),
  Plus: () => (
    <Icon className="size-3.5">
      <path d="M5 12h14" />
      <path d="M12 5v14" />
    </Icon>
  ),
  Pencil: () => (
    <Icon className="size-3.5">
      <path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z" />
    </Icon>
  ),
  Trash: () => (
    <Icon className="size-3.5">
      <path d="M3 6h18" />
      <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" />
      <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" />
    </Icon>
  ),
  Download: () => (
    <Icon className="size-3.5">
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
      <polyline points="7 10 12 15 17 10" />
      <line x1="12" x2="12" y1="15" y2="3" />
    </Icon>
  ),
  Star: () => (
    <Icon className="size-3.5 text-amber-500">
      <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
    </Icon>
  ),
  Database: () => (
    <Icon>
      <ellipse cx="12" cy="5" rx="9" ry="3" />
      <path d="M3 5v14a9 3 0 0 0 18 0V5" />
      <path d="M3 12a9 3 0 0 0 18 0" />
    </Icon>
  ),
  AlertTriangle: () => (
    <Icon>
      <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3" />
      <path d="M12 9v4" />
      <path d="M12 17h.01" />
    </Icon>
  ),
  Info: () => (
    <Icon className="size-4 text-zinc-500">
      <circle cx="12" cy="12" r="10" />
      <path d="M12 16v-4" />
      <path d="M12 8h.01" />
    </Icon>
  ),
  CheckCircle: () => (
    <Icon className="size-4 text-emerald-600">
      <circle cx="12" cy="12" r="10" />
      <path d="m9 12 2 2 4-4" />
    </Icon>
  ),
  RotateCcw: () => (
    <Icon className="size-3.5">
      <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
      <path d="M3 3v5h5" />
    </Icon>
  ),
  BookOpen: () => (
    <Icon className="size-4 text-zinc-500">
      <path d="M12 7v14" />
      <path d="M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z" />
    </Icon>
  ),
};

/* ============================================================================
 * 3. PURE HELPERS & VALIDATION
 * ============================================================================ */

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function makeId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function formatDateTime(iso: string): string {
  const parsed = Date.parse(iso);
  if (!Number.isFinite(parsed)) return iso;
  return new Date(parsed).toLocaleString('en-MY', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function isValidAvatar(avatar: string): boolean {
  const trimmed = avatar.trim();
  if (!trimmed) return false;
  if ((AVATAR_OPTIONS as readonly string[]).includes(trimmed)) return true;
  if (trimmed.startsWith('/')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function validateStudentInput(
  name: string,
  avatarUrl: string,
  existingStudents: Student[],
  editingId: string | null
): ParseResult<{ name: string; avatarUrl: string }> {
  const errors: Record<string, string> = {};
  const trimmedName = name.trim();
  const trimmedAvatar = avatarUrl.trim();

  if (trimmedName.length === 0) {
    errors.name = 'Student name is required.';
  } else if (trimmedName.length < 2) {
    errors.name = 'Student name must be at least 2 characters.';
  } else if (trimmedName.length > 40) {
    errors.name = 'Student name must be 40 characters or fewer.';
  } else if (
    existingStudents.some(
      (s) => s.id !== editingId && s.name.trim().toLowerCase() === trimmedName.toLowerCase()
    )
  ) {
    errors.name = 'Another student already uses this name.';
  }

  if (!isValidAvatar(trimmedAvatar)) {
    errors.avatarUrl = 'Choose a preset avatar or provide a valid https:// or / image path.';
  }

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, data: { name: trimmedName, avatarUrl: trimmedAvatar } };
}

function validateStaffInput(
  name: string,
  email: string,
  role: StaffRole,
  assignedClass: string,
  existingStaff: StaffAccount[],
  editingId: string | null
): ParseResult<{ name: string; email: string; role: StaffRole; assignedClass: string }> {
  const errors: Record<string, string> = {};
  const trimmedName = name.trim();
  const trimmedEmail = email.trim().toLowerCase();
  const trimmedClass = assignedClass.trim();

  if (trimmedName.length < 2 || trimmedName.length > 60) {
    errors.name = 'Staff name must be between 2 and 60 characters.';
  }
  if (!EMAIL_PATTERN.test(trimmedEmail)) {
    errors.email = 'Enter a valid staff email address.';
  } else if (
    existingStaff.some((s) => s.id !== editingId && s.email.toLowerCase() === trimmedEmail)
  ) {
    errors.email = 'A staff account with this email already exists.';
  }
  if (role !== 'teacher' && role !== 'admin') {
    errors.role = 'Role must be Teacher or Admin.';
  }
  if (trimmedClass.length < 2 || trimmedClass.length > 50) {
    errors.assignedClass = 'Assigned class must be between 2 and 50 characters.';
  }

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    data: { name: trimmedName, email: trimmedEmail, role, assignedClass: trimmedClass },
  };
}

function validateConfigInput(config: PlatformConfig): ParseResult<PlatformConfig> {
  const errors: Record<string, string> = {};
  const centerName = config.centerName.trim();
  const activeClass = config.activeClass.trim();

  if (centerName.length < 2 || centerName.length > 60) {
    errors.centerName = 'Center name must be between 2 and 60 characters.';
  }
  if (activeClass.length < 2 || activeClass.length > 50) {
    errors.activeClass = 'Active class name must be between 2 and 50 characters.';
  }

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    data: {
      centerName,
      activeClass,
      environment: config.environment,
      defaultSoundEnabled: config.defaultSoundEnabled,
      autoSyncOnReconnect: config.autoSyncOnReconnect,
    },
  };
}

function isValidStaffRow(value: unknown): value is StaffAccount {
  return (
    isRecord(value) &&
    isNonEmptyString(value.id) &&
    isNonEmptyString(value.name) &&
    isNonEmptyString(value.email) &&
    (value.role === 'teacher' || value.role === 'admin') &&
    isNonEmptyString(value.assignedClass) &&
    (value.status === 'active' || value.status === 'inactive') &&
    isNonEmptyString(value.createdAt)
  );
}

function isValidAuditRow(value: unknown): value is AuditLogEntry {
  return (
    isRecord(value) &&
    isNonEmptyString(value.id) &&
    isNonEmptyString(value.timestamp) &&
    isNonEmptyString(value.action) &&
    isNonEmptyString(value.detail) &&
    (value.level === 'info' ||
      value.level === 'success' ||
      value.level === 'warning' ||
      value.level === 'error')
  );
}

/* ============================================================================
 * 4. SAFE LOCAL STORAGE HELPERS (ADMIN-SCOPED KEYS ONLY)
 * ============================================================================ */

function readAdminStaff(): StaffAccount[] {
  const raw = window.localStorage.getItem(ADMIN_STORAGE_KEYS.staff);
  if (raw === null) {
    window.localStorage.setItem(ADMIN_STORAGE_KEYS.staff, JSON.stringify(DEFAULT_STAFF));
    return DEFAULT_STAFF;
  }
  const parsed: unknown = JSON.parse(raw);
  if (!Array.isArray(parsed) || !parsed.every(isValidStaffRow)) {
    throw new Error('Invalid staff records in local storage.');
  }
  return parsed;
}

function writeAdminStaff(rows: StaffAccount[]): void {
  window.localStorage.setItem(ADMIN_STORAGE_KEYS.staff, JSON.stringify(rows));
}

function readAdminConfig(): PlatformConfig {
  const raw = window.localStorage.getItem(ADMIN_STORAGE_KEYS.config);
  if (raw === null) {
    window.localStorage.setItem(ADMIN_STORAGE_KEYS.config, JSON.stringify(DEFAULT_CONFIG));
    return DEFAULT_CONFIG;
  }
  const parsed: unknown = JSON.parse(raw);
  if (
    !isRecord(parsed) ||
    !isNonEmptyString(parsed.centerName) ||
    !isNonEmptyString(parsed.activeClass) ||
    (parsed.environment !== 'Classroom Prototype' && parsed.environment !== 'QA Sandbox') ||
    typeof parsed.defaultSoundEnabled !== 'boolean' ||
    typeof parsed.autoSyncOnReconnect !== 'boolean'
  ) {
    throw new Error('Invalid platform configuration in local storage.');
  }
  return {
    centerName: parsed.centerName,
    activeClass: parsed.activeClass,
    environment: parsed.environment,
    defaultSoundEnabled: parsed.defaultSoundEnabled,
    autoSyncOnReconnect: parsed.autoSyncOnReconnect,
  };
}

function writeAdminConfig(config: PlatformConfig): void {
  window.localStorage.setItem(ADMIN_STORAGE_KEYS.config, JSON.stringify(config));
}

function readAuditLog(): AuditLogEntry[] {
  const raw = window.localStorage.getItem(ADMIN_STORAGE_KEYS.audit);
  if (raw === null) return [];
  const parsed: unknown = JSON.parse(raw);
  if (!Array.isArray(parsed) || !parsed.every(isValidAuditRow)) {
    throw new Error('Invalid audit log records in local storage.');
  }
  return parsed;
}

function appendAuditLog(action: string, detail: string, level: AuditLevel): AuditLogEntry[] {
  let existing: AuditLogEntry[] = [];
  try {
    existing = readAuditLog();
  } catch {
    existing = [];
  }
  const entry: AuditLogEntry = {
    id: makeId('aud'),
    timestamp: new Date().toISOString(),
    action,
    detail,
    level,
  };
  const updated = [entry, ...existing].slice(0, MAX_AUDIT_ENTRIES);
  try {
    window.localStorage.setItem(ADMIN_STORAGE_KEYS.audit, JSON.stringify(updated));
  } catch {
    // Keep UI responsive even if storage quota is full.
  }
  return updated;
}

function clearAdminKeys(): void {
  window.localStorage.removeItem(ADMIN_STORAGE_KEYS.staff);
  window.localStorage.removeItem(ADMIN_STORAGE_KEYS.config);
  window.localStorage.removeItem(ADMIN_STORAGE_KEYS.audit);
}

function syncAuthorizedStudent(id: string): void {
  try {
    const existing = readAuthorizedStudents();
    const students = getStudents().filter(student => student.id === id);
    const existingById = new Map(existing.map((profile) => [profile.id, profile]));
    const nowIso = new Date().toISOString();
    const synced: AuthorizedStudent[] = students.map((student) => {
      const prev = existingById.get(student.id);
      return {
        id: student.id,
        name: student.name,
        avatarUrl: student.avatarUrl,
        totalStars: student.totalStars,
        authorizedBy: prev?.authorizedBy ?? 'admin',
        authorizedAt: prev?.authorizedAt ?? nowIso,
      };
    });
    window.localStorage.setItem(
      AUTHORIZED_STUDENTS_STORAGE_KEY,
      JSON.stringify([...existing.filter(profile => profile.id !== id), ...synced])
    );
  } catch {
    // Keep admin actions working even if authorized profiles storage is unavailable.
  }
}

/* ============================================================================
 * 5. ONLINE STATUS HOOK
 * ============================================================================ */

function subscribeOnlineStatus(callback: () => void): () => void {
  window.addEventListener('online', callback);
  window.addEventListener('offline', callback);
  return () => {
    window.removeEventListener('online', callback);
    window.removeEventListener('offline', callback);
  };
}

function useOnlineStatus(): boolean {
  return useSyncExternalStore(
    subscribeOnlineStatus,
    () => navigator.onLine,
    () => true
  );
}

/* ============================================================================
 * 6. CLEAN OPEN-SOURCE PRIMITIVES (SHADCN / LUCIDE STYLE)
 * ============================================================================ */

function AvatarPreview({ avatarUrl, name }: { avatarUrl: string; name: string }) {
  const isImage = avatarUrl.startsWith('/') || avatarUrl.startsWith('https://');
  if (isImage) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={avatarUrl}
        alt={name}
        className="size-9 shrink-0 rounded-full border border-zinc-200 object-cover"
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      className="grid size-9 shrink-0 place-items-center rounded-full border border-zinc-200 bg-zinc-100 text-lg select-none"
    >
      {avatarUrl}
    </span>
  );
}

function MetricCard({
  label,
  value,
  hint,
  icon,
}: {
  label: string;
  value: number;
  hint: string;
  icon: ReactNode;
}) {
  return (
    <div className="rounded-lg border border-zinc-200 bg-white p-4 shadow-xs">
      <div className="flex items-center justify-between text-zinc-500">
        <p className="text-xs font-medium">{label}</p>
        {icon}
      </div>
      <p className="mt-2 text-2xl font-semibold tracking-tight text-zinc-900 tabular-nums">
        {value}
      </p>
      <p className="mt-0.5 text-xs text-zinc-500">{hint}</p>
    </div>
  );
}

function Badge({
  children,
  tone = 'neutral',
}: {
  children: ReactNode;
  tone?: 'neutral' | 'success' | 'warning' | 'danger';
}) {
  const map: Record<typeof tone, string> = {
    neutral: 'border-zinc-200 bg-zinc-100 text-zinc-700',
    success: 'border-emerald-200 bg-emerald-50 text-emerald-700',
    warning: 'border-amber-200 bg-amber-50 text-amber-700',
    danger: 'border-red-200 bg-red-50 text-red-700',
  };
  return (
    <span
      className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-medium ${map[tone]}`}
    >
      {children}
    </span>
  );
}

function EmptyState({
  icon,
  title,
  description,
  actionLabel,
  onAction,
}: {
  icon: ReactNode;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-zinc-300 bg-zinc-50/50 px-6 py-12 text-center">
      <div className="grid size-10 place-items-center rounded-md border border-zinc-200 bg-white text-zinc-500 shadow-xs">
        {icon}
      </div>
      <p className="mt-3 text-sm font-semibold text-zinc-900">{title}</p>
      <p className="mt-1 max-w-sm text-xs leading-relaxed text-zinc-500">{description}</p>
      {actionLabel && onAction && (
        <button type="button" onClick={onAction} className={`${BTN_SECONDARY} mt-4`}>
          {actionLabel}
        </button>
      )}
    </div>
  );
}

function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  message: string;
  confirmLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const titleId = useId();
  const descId = useId();
  const cancelRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (open) cancelRef.current?.focus();
  }, [open]);

  if (!open) return null;

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      onCancel();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/40 p-4 backdrop-blur-[2px]"
      role="presentation"
      onClick={onCancel}
      onKeyDown={handleKeyDown}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descId}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-lg border border-zinc-200 bg-white p-6 shadow-lg"
      >
        <h2 id={titleId} className="text-base font-semibold text-zinc-900">
          {title}
        </h2>
        <p id={descId} className="mt-2 text-sm leading-relaxed text-zinc-600">
          {message}
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <button ref={cancelRef} type="button" onClick={onCancel} className={BTN_SECONDARY}>
            Cancel
          </button>
          <button type="button" onClick={onConfirm} className={BTN_DANGER}>
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
 * 7. ADMIN PAGE
 * ============================================================================ */

export default function AdminPage() {
  return <CloudWorkspace role="admin">{cloud => <AdminPanel cloud={cloud} />}</CloudWorkspace>;
}

function AdminPanel({ cloud }: { cloud?: Workspace }) {
  const [syncing, setSyncing] = useState(false);
  const editRevision = useRef(0);
  const remote = cloud?.data;
  const isOnline = useOnlineStatus();

  const [isLoading, setIsLoading] = useState(true);
  const [storageError, setStorageError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<AdminTab>('students');
  const [statusMessage, setStatusMessage] = useState('');

  // Shared domain data from @/lib/data
  const [students, setStudents] = useState<Student[]>([]);
  const [activities, setActivities] = useState<Activity[]>([]);
  const [results, setResults] = useState<ActivityResult[]>([]);
  const [pendingCount, setPendingCount] = useState(0);

  // Admin-scoped prototype records
  const [staff, setStaff] = useState<StaffAccount[]>([]);
  const [config, setConfig] = useState<PlatformConfig>(DEFAULT_CONFIG);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);

  // Student form state
  const [editingStudentId, setEditingStudentId] = useState<string | null>(null);
  const [studentName, setStudentName] = useState('');
  const [studentAvatar, setStudentAvatar] = useState<string>(AVATAR_OPTIONS[0]);
  const [studentErrors, setStudentErrors] = useState<Record<string, string>>({});

  // Staff form state
  const [editingStaffId, setEditingStaffId] = useState<string | null>(null);
  const [staffName, setStaffName] = useState('');
  const [staffEmail, setStaffEmail] = useState('');
  const [staffRole, setStaffRole] = useState<StaffRole>('teacher');
  const [staffClass, setStaffClass] = useState('Bintang Class');
  const [staffErrors, setStaffErrors] = useState<Record<string, string>>({});

  // Config form state
  const [configDraft, setConfigDraft] = useState<PlatformConfig>(DEFAULT_CONFIG);
  const [configErrors, setConfigErrors] = useState<Record<string, string>>({});

  // QA filter & modal state
  const [queueFilter, setQueueFilter] = useState<QueueFilter>('ALL');
  const [modal, setModal] = useState<ModalState | null>(null);

  const loadAllData = useCallback((showReadyToast = false) => {
    try {
      initializeData();
      const loadedStudents = remote?.students ?? getStudents();
      const loadedActivities = remote?.activities ?? getActivities();
      const combined = new Map(remote?.results.map(row => [row.recordId, row]));
      for (const row of getResults()) {
        if (!remote || row.syncStatus === 'PENDING') combined.set(row.recordId, row);
      }
      const loadedResults = Array.from(combined.values());
      const loadedPending = getPendingRecords();
      const loadedStaff = readAdminStaff();
      const loadedConfig = readAdminConfig();
      const loadedAudit = readAuditLog();

      setStudents(loadedStudents);
      setActivities(loadedActivities);
      setResults(loadedResults);
      setPendingCount(loadedPending.length);
      setStaff(loadedStaff);
      setConfig(loadedConfig);
      setConfigDraft(loadedConfig);
      setAuditLogs(loadedAudit);
      setStorageError(null);
      if (showReadyToast) {
        setStatusMessage('Data refreshed from local storage.');
      }
    } catch (error) {
      const reason =
        error instanceof Error ? error.message : 'Unable to read browser local storage.';
      setStorageError(reason);
      setStatusMessage(`Storage error: ${reason}`);
    } finally {
      setIsLoading(false);
    }
  }, [remote, setConfigDraft]);

  useEffect(() => {
    const previousTitle = document.title;
    document.title = 'Admin · PPDK USM';
    const frame = window.requestAnimationFrame(() => loadAllData(false));
    const handleStorage = () => loadAllData(false);
    window.addEventListener('storage', handleStorage);
    return () => {
      document.title = previousTitle;
      window.cancelAnimationFrame(frame);
      window.removeEventListener('storage', handleStorage);
    };
  }, [loadAllData]);

  const studentMap = useMemo(() => {
    const map = new Map<string, Student>();
    for (const student of students) map.set(student.id, student);
    return map;
  }, [students]);

  const activityMap = useMemo(() => {
    const map = new Map<string, Activity>();
    for (const activity of activities) map.set(activity.id, activity);
    return map;
  }, [activities]);

  const attemptCountByStudent = useMemo(() => {
    const counts = new Map<string, number>();
    for (const row of results) {
      counts.set(row.studentId, (counts.get(row.studentId) ?? 0) + 1);
    }
    return counts;
  }, [results]);

  const syncedCount = results.length - pendingCount;

  const filteredResults = useMemo(() => {
    if (queueFilter === 'ALL') return results;
    return results.filter((row) => row.syncStatus === queueFilter);
  }, [results, queueFilter]);

  /* --------------------------------------------------------------------------
   * Handlers
   * -------------------------------------------------------------------------- */

  const resetStudentForm = () => {
    setEditingStudentId(null);
    setStudentName('');
    setStudentAvatar(AVATAR_OPTIONS[0]);
    setStudentErrors({});
  };

  const handleEditStudent = (student: Student) => {
    editRevision.current = remote?.students.find(s => s.id === student.id)?.revision ?? 0;
    setEditingStudentId(student.id);
    setStudentName(student.name);
    setStudentAvatar(student.avatarUrl);
    setStudentErrors({});
    setStatusMessage(`Editing ${student.name}.`);
  };

  const handleStudentSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const validation = validateStudentInput(
      studentName,
      studentAvatar,
      students,
      editingStudentId
    );
    if (!validation.ok) {
      setStudentErrors(validation.errors);
      setStatusMessage('Please fix the highlighted student profile fields.');
      return;
    }

    try {
      if (editingStudentId) {
        if (cloud) {
          const student = cloud.data.students.find(s => s.id === editingStudentId);
          if (!student) throw new Error('Refresh the student list.');
          await changeProfile({ ...student, ...validation.data }, editRevision.current);
          await cloud.refresh();
        } else {
          updateStudent(editingStudentId, validation.data);
          syncAuthorizedStudent(editingStudentId);
        }
        setAuditLogs(
          appendAuditLog(
            'STUDENT_UPDATED',
            `Updated ${validation.data.name} (${editingStudentId})`,
            'info'
          )
        );
        setStatusMessage(`Saved changes for ${validation.data.name}.`);
      } else {
        const newStudent: Student = {
          id: makeId('stu'),
          name: validation.data.name,
          avatarUrl: validation.data.avatarUrl,
          totalStars: 0,
        };
        if (cloud) {
          await changeProfile(newStudent);
          await cloud.refresh();
        } else {
          addStudent(newStudent);
          syncAuthorizedStudent(newStudent.id);
        }
        setAuditLogs(
          appendAuditLog(
            'STUDENT_CREATED',
            `Created ${newStudent.name} (${newStudent.id})`,
            'success'
          )
        );
        setStatusMessage(`Added ${newStudent.name}.`);
      }
      resetStudentForm();
      loadAllData(false);
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'Failed to save student.';
      setStudentErrors({ form: reason });
      setAuditLogs(appendAuditLog('STUDENT_SAVE_ERROR', reason, 'error'));
      setStatusMessage(`Could not save student: ${reason}`);
    }
  };

  const resetStaffForm = () => {
    setEditingStaffId(null);
    setStaffName('');
    setStaffEmail('');
    setStaffRole('teacher');
    setStaffClass(config.activeClass);
    setStaffErrors({});
  };

  const handleEditStaff = (account: StaffAccount) => {
    setEditingStaffId(account.id);
    setStaffName(account.name);
    setStaffEmail(account.email);
    setStaffRole(account.role);
    setStaffClass(account.assignedClass);
    setStaffErrors({});
  };

  const handleStaffSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const validation = validateStaffInput(
      staffName,
      staffEmail,
      staffRole,
      staffClass,
      staff,
      editingStaffId
    );
    if (!validation.ok) {
      setStaffErrors(validation.errors);
      setStatusMessage('Please fix the highlighted staff account fields.');
      return;
    }

    try {
      if (editingStaffId) {
        const updated = staff.map((row) =>
          row.id === editingStaffId ? { ...row, ...validation.data } : row
        );
        writeAdminStaff(updated);
        setStaff(updated);
        setAuditLogs(
          appendAuditLog(
            'STAFF_UPDATED',
            `Updated ${validation.data.name} (${validation.data.role})`,
            'info'
          )
        );
        setStatusMessage(`Updated ${validation.data.name}.`);
      } else {
        const created: StaffAccount = {
          id: makeId('staff'),
          ...validation.data,
          status: 'active',
          createdAt: new Date().toISOString(),
        };
        const updated = [created, ...staff];
        writeAdminStaff(updated);
        setStaff(updated);
        setAuditLogs(
          appendAuditLog(
            'STAFF_CREATED',
            `Added ${created.name} (${created.role})`,
            'success'
          )
        );
        setStatusMessage(`Added ${created.name}.`);
      }
      resetStaffForm();
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'Failed to save staff account.';
      setStaffErrors({ form: reason });
      setAuditLogs(appendAuditLog('STAFF_SAVE_ERROR', reason, 'error'));
    }
  };

  const handleToggleStaffStatus = (account: StaffAccount) => {
    const nextStatus: StaffStatus = account.status === 'active' ? 'inactive' : 'active';
    const updated = staff.map((row) =>
      row.id === account.id ? { ...row, status: nextStatus } : row
    );
    writeAdminStaff(updated);
    setStaff(updated);
    setAuditLogs(
      appendAuditLog(
        'STAFF_STATUS_CHANGED',
        `Set ${account.name} to ${nextStatus}`,
        'info'
      )
    );
    setStatusMessage(`${account.name} marked ${nextStatus}.`);
  };

  const handleConfigSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const validation = validateConfigInput(configDraft);
    if (!validation.ok) {
      setConfigErrors(validation.errors);
      setStatusMessage('Please fix the highlighted settings fields.');
      return;
    }

    try {
      writeAdminConfig(validation.data);
      setConfig(validation.data);
      setConfigDraft(validation.data);
      setConfigErrors({});
      setAuditLogs(
        appendAuditLog(
          'CONFIG_SAVED',
          `Saved ${validation.data.centerName} · ${validation.data.activeClass} (${validation.data.environment})`,
          'success'
        )
      );
      setStatusMessage('Settings saved.');
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'Failed to save settings.';
      setConfigErrors({ form: reason });
      setAuditLogs(appendAuditLog('CONFIG_SAVE_ERROR', reason, 'error'));
    }
  };

  const handleSeedSampleResults = () => {
    if (students.length === 0 || activities.length === 0) {
      setStatusMessage('Need at least one student and one activity before seeding records.');
      return;
    }
    try {
      let created = 0;
      const sampleCount = Math.min(3, activities.length);
      for (let index = 0; index < sampleCount; index += 1) {
        const student = students[index % students.length];
        const activity = activities[index];
        const accuracy = index === 0 ? 100 : index === 1 ? 75 : 50;
        const starsEarned = accuracy >= 90 ? 3 : accuracy >= 60 ? 2 : 1;
        const inserted = saveResult({
          recordId: makeId('qa'),
          studentId: student.id,
          activityId: activity.id,
          attempts: index + 1,
          accuracy,
          completionTimeSec: 18 + index * 9,
          starsEarned,
          syncStatus: 'PENDING',
          createdAt: new Date(Date.now() - index * 60_000).toISOString(),
        });
        if (inserted) created += 1;
      }
      setAuditLogs(
        appendAuditLog(
          'QA_SEED_RESULTS',
          `Seeded ${created} sample activity record(s) as PENDING.`,
          'success'
        )
      );
      loadAllData(false);
      setStatusMessage(`Seeded ${created} test ${created === 1 ? 'record' : 'records'}.`);
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'Failed to seed test records.';
      setAuditLogs(appendAuditLog('QA_SEED_ERROR', reason, 'error'));
      setStatusMessage(`Seed failed: ${reason}`);
    }
  };

  const handleManualSync = async () => {
    if (!isOnline) {
      setAuditLogs(
        appendAuditLog('SYNC_BLOCKED_OFFLINE', 'Sync skipped while device is offline.', 'warning')
      );
      setStatusMessage('Offline — pending records remain queued locally.');
      return;
    }
    try {
      setSyncing(true);
      setStatusMessage('Checking Firestore…');
      const synced = await syncPendingRecords();
      await cloud?.refresh();
      setAuditLogs(
        appendAuditLog(
          'MANUAL_SYNC',
          synced > 0
            ? `Synced ${synced} pending record(s) to Firestore.`
            : 'Queue checked; no pending records required sync.',
          synced > 0 ? 'success' : 'info'
        )
      );
      loadAllData(false);
      setStatusMessage(
        synced > 0
          ? `Synced ${synced} ${synced === 1 ? 'record' : 'records'}.`
          : 'All records are up to date.'
      );
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'Sync failed.';
      setAuditLogs(appendAuditLog('SYNC_ERROR', reason, 'error'));
      setStatusMessage(`Sync failed: ${reason}`);
      loadAllData(false);
    } finally {
      setSyncing(false);
    }
  };

  const handleExportAuditJson = () => {
    const payload = JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        environment: config.environment,
        centerName: config.centerName,
        totalAuditEntries: auditLogs.length,
        entries: auditLogs,
      },
      null,
      2
    );
    const blob = new Blob([payload], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `ppdk-admin-audit-log-${new Date().toISOString().slice(0, 10)}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
    setStatusMessage('Exported audit log JSON.');
  };

  const handleConfirmModal = async () => {
    if (!modal) return;
    try {
      if (modal.type === 'delete-student' && modal.targetId) {
        if (cloud) {
          const student = cloud.data.students.find(s => s.id === modal.targetId);
          if (!student) throw new Error('Refresh the student list.');
          await changeProfile(student, student.revision, false);
          await cloud.refresh();
        } else {
          deleteStudent(modal.targetId);
          syncAuthorizedStudent(modal.targetId);
        }
        if (editingStudentId === modal.targetId) resetStudentForm();
        setAuditLogs(
          appendAuditLog(
            'STUDENT_DELETED',
            `Removed profile ${modal.targetName ?? modal.targetId} (historical results preserved).`,
            'warning'
          )
        );
        setStatusMessage(`Removed ${modal.targetName ?? 'student'}. History preserved.`);
        loadAllData(false);
      } else if (modal.type === 'delete-staff' && modal.targetId) {
        const updated = staff.filter((row) => row.id !== modal.targetId);
        writeAdminStaff(updated);
        setStaff(updated);
        if (editingStaffId === modal.targetId) resetStaffForm();
        setAuditLogs(
          appendAuditLog(
            'STAFF_DELETED',
            `Removed staff account ${modal.targetName ?? modal.targetId}.`,
            'warning'
          )
        );
        setStatusMessage(`Removed ${modal.targetName ?? 'staff account'}.`);
      } else if (modal.type === 'reset-all') {
        resetData();
        clearAdminKeys();
        resetStudentForm();
        resetStaffForm();
        setAuditLogs(
          appendAuditLog(
            'SYSTEM_RESET',
            'Reset local prototype data back to default seed state.',
            'warning'
          )
        );
        loadAllData(false);
        setStatusMessage('Local prototype data reset to defaults.');
      }
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'Action failed.';
      setStatusMessage(`Action failed: ${reason}`);
    } finally {
      setModal(null);
    }
  };

  const navItems: { id: AdminTab; label: string; icon: ReactNode; count?: number }[] = [
    { id: 'students', label: 'Students', icon: <Icons.Users />, count: students.length },
    { id: 'staff', label: 'Staff Accounts', icon: <Icons.ShieldCheck />, count: staff.length },
    { id: 'config', label: 'Settings', icon: <Icons.Settings /> },
    { id: 'qa', label: 'Sync & QA', icon: <Icons.Activity />, count: pendingCount },
    { id: 'audit', label: 'Audit Logs', icon: <Icons.ScrollText />, count: auditLogs.length },
  ];

  const auditTone: Record<AuditLevel, 'neutral' | 'success' | 'warning' | 'danger'> = {
    info: 'neutral',
    success: 'success',
    warning: 'warning',
    error: 'danger',
  };

  const sectionMeta: Record<AdminTab, { title: string; subtitle: string }> = {
    students: {
      title: 'Students',
      subtitle: 'Manage learner profiles and picture-login avatars.',
    },
    staff: {
      title: 'Staff Accounts',
      subtitle: 'Simulated teacher and admin directory (no passwords stored in browser).',
    },
    config: {
      title: 'Settings',
      subtitle: 'Classroom environment, defaults, seed helpers, and loaded modules.',
    },
    qa: {
      title: 'Sync & QA',
      subtitle: 'Inspect offline-first queue records and verify PENDING → SYNCED transitions.',
    },
    audit: {
      title: 'Audit Logs',
      subtitle: `Recent admin mutations, settings updates, and sync events (max ${MAX_AUDIT_ENTRIES}).`,
    },
  };

  /* --------------------------------------------------------------------------
   * Loading State
   * -------------------------------------------------------------------------- */

  if (isLoading) {
    return (
      <div className="min-h-dvh bg-zinc-50 text-zinc-900">
        <div className="h-14 border-b border-zinc-200 bg-white" />
        <div
          className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6"
          aria-busy="true"
          aria-label="Loading admin panel"
        >
          <div className="h-7 w-48 animate-pulse rounded bg-zinc-200" />
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            {[0, 1, 2, 3].map((idx) => (
              <div key={idx} className="h-24 animate-pulse rounded-lg bg-zinc-200" />
            ))}
          </div>
          <div className="h-80 animate-pulse rounded-lg bg-zinc-200" />
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-dvh flex-col bg-zinc-50 font-sans text-zinc-900 antialiased">
      {/* Sticky Minimal Topbar */}
      <header className="sticky top-0 z-30 border-b border-zinc-200 bg-white/95 backdrop-blur-xs">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <Link
              href="/" onClick={() => void logout()}
              className={`${FOCUS} inline-flex h-8 items-center gap-1.5 rounded-md px-2 text-sm font-medium text-zinc-600 transition-colors hover:bg-zinc-100 hover:text-zinc-900`}
            >
              <Icons.ArrowLeft />
              <span className="hidden sm:inline">Home</span>
            </Link>
            <span aria-hidden="true" className="h-4 w-px bg-zinc-200" />
            <div className="flex min-w-0 items-center gap-2 text-sm">
              <span className="truncate font-semibold text-zinc-900">{config.centerName}</span>
              <span aria-hidden="true" className="text-zinc-300">
                /
              </span>
              <span className="truncate text-zinc-500">Admin</span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span
              role="status"
              className="inline-flex items-center gap-1.5 rounded-full border border-zinc-200 bg-white px-2.5 py-1 text-xs font-medium text-zinc-700"
            >
              <span
                aria-hidden="true"
                className={`size-1.5 rounded-full ${isOnline ? 'bg-emerald-500' : 'bg-amber-500'}`}
              />
              {isOnline ? 'Online' : 'Offline'}
            </span>
            <button
              type="button"
              onClick={handleManualSync}
              disabled={!isOnline || syncing}
              className={BTN_SECONDARY}
            >
              <Icons.Refresh />
              <span className="hidden sm:inline">Sync</span>
              <span className="tabular-nums text-zinc-500">({pendingCount})</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Shell: Sidebar (desktop) + Horizontal Tabs (mobile) */}
      <div className="mx-auto flex w-full max-w-7xl flex-1 flex-col lg:flex-row">
        <aside className="border-b border-zinc-200 bg-white lg:w-60 lg:shrink-0 lg:border-r lg:border-b-0">
          <nav
            aria-label="Admin sections"
            role="tablist"
            className="flex gap-1 overflow-x-auto p-2 lg:sticky lg:top-14 lg:flex-col lg:p-3"
          >
            {navItems.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => setActiveTab(item.id)}
                  className={`${FOCUS} flex h-9 shrink-0 cursor-pointer items-center justify-between gap-2.5 rounded-md px-3 text-sm font-medium transition-colors ${
                    isActive
                      ? 'bg-zinc-100 text-zinc-900'
                      : 'text-zinc-600 hover:bg-zinc-50 hover:text-zinc-900'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <span className={isActive ? 'text-zinc-900' : 'text-zinc-400'}>
                      {item.icon}
                    </span>
                    {item.label}
                  </span>
                  {typeof item.count === 'number' && (
                    <span
                      className={`rounded px-1.5 py-0.5 text-[11px] font-medium tabular-nums ${
                        isActive ? 'bg-white text-zinc-700 shadow-xs' : 'text-zinc-400'
                      }`}
                    >
                      {item.count}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          <div className="hidden border-t border-zinc-200 p-4 text-xs text-zinc-500 lg:block">
            <p className="font-medium text-zinc-700">{config.activeClass}</p>
            <p className="mt-0.5">{config.environment}</p>
            <p className="mt-2 leading-relaxed text-[11px]">
              Staff directory and settings are local. Firebase roles are managed separately.
            </p>
          </div>
        </aside>

        {/* Content Area */}
        <main className="min-w-0 flex-1 px-4 py-6 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-5xl space-y-6">
            {/* Page Heading */}
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h1 className="text-xl font-semibold tracking-tight text-zinc-900">
                  {sectionMeta[activeTab].title}
                </h1>
                <p className="mt-1 text-sm text-zinc-500">{sectionMeta[activeTab].subtitle}</p>
              </div>
              <button type="button" onClick={() => loadAllData(true)} className={BTN_SECONDARY}>
                <Icons.Refresh />
                Refresh
              </button>
            </div>

            {/* Storage Error Recovery Banner */}
            {storageError && (
              <section
                role="alert"
                className="flex flex-wrap items-start justify-between gap-3 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-900"
              >
                <div className="flex gap-2.5">
                  <Icons.AlertTriangle />
                  <div>
                    <p className="font-semibold">Local storage error</p>
                    <p className="mt-0.5 text-xs text-red-800">
                      {storageError} Existing records were preserved and not overwritten.
                    </p>
                  </div>
                </div>
                <div className="flex gap-2">
                  <button type="button" onClick={() => loadAllData(true)} className={BTN_SECONDARY}>
                    Retry
                  </button>
                  <button
                    type="button"
                    onClick={() => setModal({ type: 'reset-all' })}
                    className={BTN_DANGER}
                  >
                    Reset Data
                  </button>
                </div>
              </section>
            )}

            {/* Inline Status Feedback */}
            {statusMessage && (
              <div
                role="status"
                aria-live="polite"
                className="flex items-center gap-2 rounded-md border border-zinc-200 bg-white px-3.5 py-2 text-xs font-medium text-zinc-700 shadow-xs"
              >
                <Icons.CheckCircle />
                <span>{statusMessage}</span>
              </div>
            )}

            {/* Compact KPI Row */}
            <section aria-label="Platform metrics" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <MetricCard
                label="Students"
                value={students.length}
                hint="Active profiles"
                icon={<Icons.Users />}
              />
              <MetricCard
                label="Pending Sync"
                value={pendingCount}
                hint="Queued locally"
                icon={<Icons.Database />}
              />
              <MetricCard
                label="Synced Results"
                value={syncedCount}
                hint={cloud ? 'Firestore records' : 'Previously confirmed'}
                icon={<Icons.Activity />}
              />
              <MetricCard
                label="Activities"
                value={activities.length}
                hint={`${staff.length} staff accounts`}
                icon={<Icons.BookOpen />}
              />
            </section>

            {/* Mobile Prototype Note */}
            <div className="flex items-start gap-2 rounded-md border border-zinc-200 bg-white px-3.5 py-2.5 text-xs text-zinc-500 lg:hidden">
              <Icons.Info />
              <p>
                {cloud ? 'Cloud profiles and results · Local QA queue' : 'Local prototype · Firebase not configured'}
              </p>
            </div>

            {/* ==============================================================
             * TAB 1: STUDENTS
             * ============================================================== */}
            {activeTab === 'students' && (
              <section
                aria-label="Student profiles management"
                className="grid gap-6 xl:grid-cols-[320px_1fr]"
              >
                <form
                  onSubmit={handleStudentSubmit}
                  noValidate
                  className="h-fit rounded-lg border border-zinc-200 bg-white p-5 shadow-xs"
                >
                  <h2 className="text-sm font-semibold text-zinc-900">
                    {editingStudentId ? 'Edit profile' : 'New student'}
                  </h2>
                  <p className="mt-1 text-xs text-zinc-500">
                    Fresh IDs prevent collisions with historical results.
                  </p>

                  <div className="mt-4 space-y-4">
                    <div>
                      <label
                        htmlFor="student-name"
                        className="block text-xs font-medium text-zinc-700"
                      >
                        Display name
                      </label>
                      <input
                        id="student-name"
                        type="text"
                        value={studentName}
                        onChange={(e) => {
                          setStudentName(e.target.value);
                          setStudentErrors((prev) => ({ ...prev, name: '' }));
                        }}
                        placeholder="e.g. Aina"
                        aria-invalid={Boolean(studentErrors.name)}
                        aria-describedby={studentErrors.name ? 'student-name-error' : undefined}
                        className={INPUT_CLASS}
                      />
                      {studentErrors.name && (
                        <p id="student-name-error" className="mt-1 text-xs text-red-600">
                          {studentErrors.name}
                        </p>
                      )}
                    </div>

                    <fieldset>
                      <legend className="text-xs font-medium text-zinc-700">Avatar</legend>
                      <div className="mt-2 grid grid-cols-6 gap-1.5">
                        {AVATAR_OPTIONS.map((emoji) => {
                          const selected = studentAvatar === emoji;
                          return (
                            <button
                              key={emoji}
                              type="button"
                              onClick={() => {
                                setStudentAvatar(emoji);
                                setStudentErrors((prev) => ({ ...prev, avatarUrl: '' }));
                              }}
                              aria-pressed={selected}
                              aria-label={`Select avatar ${emoji}`}
                              className={`${FOCUS} grid h-9 cursor-pointer place-items-center rounded-md border text-lg transition-colors ${
                                selected
                                  ? 'border-zinc-900 bg-zinc-100'
                                  : 'border-zinc-200 bg-white hover:bg-zinc-50'
                              }`}
                            >
                              {emoji}
                            </button>
                          );
                        })}
                      </div>
                      {studentErrors.avatarUrl && (
                        <p className="mt-1 text-xs text-red-600">{studentErrors.avatarUrl}</p>
                      )}
                    </fieldset>

                    {studentErrors.form && (
                      <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                        {studentErrors.form}
                      </p>
                    )}

                    <div className="flex gap-2 pt-1">
                      <button type="submit" className={`${BTN_PRIMARY} flex-1`}>
                        {editingStudentId ? (
                          'Save changes'
                        ) : (
                          <>
                            <Icons.Plus />
                            Add student
                          </>
                        )}
                      </button>
                      {editingStudentId && (
                        <button type="button" onClick={resetStudentForm} className={BTN_SECONDARY}>
                          Cancel
                        </button>
                      )}
                    </div>
                  </div>
                </form>

                <div className="overflow-hidden rounded-lg border border-zinc-200 bg-white shadow-xs">
                  <div className="flex items-center justify-between border-b border-zinc-200 px-4 py-3">
                    <h2 className="text-sm font-semibold text-zinc-900">
                      Roster{' '}
                      <span className="ml-1 font-normal text-zinc-500 tabular-nums">
                        ({students.length})
                      </span>
                    </h2>
                  </div>

                  {students.length === 0 ? (
                    <div className="p-4">
                      <EmptyState
                        icon={<Icons.Users />}
                        title="No students registered"
                        description="Add a student profile using the form or restore default demo records."
                        actionLabel="Restore demo data"
                        onAction={() => setModal({ type: 'reset-all' })}
                      />
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[480px] border-collapse text-left text-sm">
                        <thead>
                          <tr className="border-b border-zinc-200 bg-zinc-50/80 text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                            <th className="px-4 py-2.5">Student</th>
                            <th className="px-4 py-2.5">ID</th>
                            <th className="px-4 py-2.5">Stars</th>
                            <th className="px-4 py-2.5">Records</th>
                            <th className="px-4 py-2.5 text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-zinc-200">
                          {students.map((student) => {
                            const attempts = attemptCountByStudent.get(student.id) ?? 0;
                            return (
                              <tr
                                key={student.id}
                                className="transition-colors hover:bg-zinc-50/70"
                              >
                                <td className="px-4 py-3">
                                  <div className="flex items-center gap-3">
                                    <AvatarPreview
                                      avatarUrl={student.avatarUrl}
                                      name={student.name}
                                    />
                                    <span className="font-medium text-zinc-900">
                                      {student.name}
                                    </span>
                                  </div>
                                </td>
                                <td className="px-4 py-3 font-mono text-xs text-zinc-500">
                                  {student.id}
                                </td>
                                <td className="px-4 py-3">
                                  <span className="inline-flex items-center gap-1 text-sm font-medium text-zinc-700 tabular-nums">
                                    <Icons.Star />
                                    {student.totalStars}
                                  </span>
                                </td>
                                <td className="px-4 py-3 text-sm text-zinc-600 tabular-nums">
                                  {attempts}
                                </td>
                                <td className="px-4 py-3 text-right">
                                  <div className="inline-flex items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() => handleEditStudent(student)}
                                      className={BTN_GHOST_SM}
                                      aria-label={`Edit ${student.name}`}
                                    >
                                      <Icons.Pencil />
                                      Edit
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setModal({
                                          type: 'delete-student',
                                          targetId: student.id,
                                          targetName: student.name,
                                        })
                                      }
                                      className={`${BTN_GHOST_SM} hover:bg-red-50 hover:text-red-700`}
                                      aria-label={`Remove ${student.name}`}
                                    >
                                      <Icons.Trash />
                                      Remove
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </section>
            )}

            {/* ==============================================================
             * TAB 2: STAFF ACCOUNTS
             * ============================================================== */}
            {activeTab === 'staff' && (
              <section
                aria-label="Staff accounts management"
                className="grid gap-6 xl:grid-cols-[320px_1fr]"
              >
                <form
                  onSubmit={handleStaffSubmit}
                  noValidate
                  className="h-fit rounded-lg border border-zinc-200 bg-white p-5 shadow-xs"
                >
                  <h2 className="text-sm font-semibold text-zinc-900">
                    {editingStaffId ? 'Edit staff member' : 'New staff account'}
                  </h2>
                  <p className="mt-1 text-xs text-zinc-500">
                    Directory only — authentication credentials stay server-side in production.
                  </p>

                  <div className="mt-4 space-y-4">
                    <div>
                      <label htmlFor="staff-name" className="block text-xs font-medium text-zinc-700">
                        Full name
                      </label>
                      <input
                        id="staff-name"
                        type="text"
                        value={staffName}
                        onChange={(e) => {
                          setStaffName(e.target.value);
                          setStaffErrors((prev) => ({ ...prev, name: '' }));
                        }}
                        placeholder="e.g. Cikgu Farah"
                        aria-invalid={Boolean(staffErrors.name)}
                        className={INPUT_CLASS}
                      />
                      {staffErrors.name && (
                        <p className="mt-1 text-xs text-red-600">{staffErrors.name}</p>
                      )}
                    </div>

                    <div>
                      <label
                        htmlFor="staff-email"
                        className="block text-xs font-medium text-zinc-700"
                      >
                        Email
                      </label>
                      <input
                        id="staff-email"
                        type="email"
                        value={staffEmail}
                        onChange={(e) => {
                          setStaffEmail(e.target.value);
                          setStaffErrors((prev) => ({ ...prev, email: '' }));
                        }}
                        placeholder="name@ppdk.usm.my"
                        aria-invalid={Boolean(staffErrors.email)}
                        className={INPUT_CLASS}
                      />
                      {staffErrors.email && (
                        <p className="mt-1 text-xs text-red-600">{staffErrors.email}</p>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label
                          htmlFor="staff-role"
                          className="block text-xs font-medium text-zinc-700"
                        >
                          Role
                        </label>
                        <select
                          id="staff-role"
                          value={staffRole}
                          onChange={(e) => setStaffRole(e.target.value as StaffRole)}
                          className={INPUT_CLASS}
                        >
                          <option value="teacher">Teacher</option>
                          <option value="admin">Admin</option>
                        </select>
                      </div>
                      <div>
                        <label
                          htmlFor="staff-class"
                          className="block text-xs font-medium text-zinc-700"
                        >
                          Class
                        </label>
                        <input
                          id="staff-class"
                          type="text"
                          value={staffClass}
                          onChange={(e) => {
                            setStaffClass(e.target.value);
                            setStaffErrors((prev) => ({ ...prev, assignedClass: '' }));
                          }}
                          className={INPUT_CLASS}
                        />
                      </div>
                    </div>
                    {staffErrors.assignedClass && (
                      <p className="text-xs text-red-600">{staffErrors.assignedClass}</p>
                    )}
                    {staffErrors.form && (
                      <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                        {staffErrors.form}
                      </p>
                    )}

                    <div className="flex gap-2 pt-1">
                      <button type="submit" className={`${BTN_PRIMARY} flex-1`}>
                        {editingStaffId ? 'Save changes' : 'Add staff'}
                      </button>
                      {editingStaffId && (
                        <button type="button" onClick={resetStaffForm} className={BTN_SECONDARY}>
                          Cancel
                        </button>
                      )}
                    </div>
                  </div>
                </form>

                <div className="overflow-hidden rounded-lg border border-zinc-200 bg-white shadow-xs">
                  <div className="border-b border-zinc-200 px-4 py-3">
                    <h2 className="text-sm font-semibold text-zinc-900">
                      Directory{' '}
                      <span className="ml-1 font-normal text-zinc-500 tabular-nums">
                        ({staff.length})
                      </span>
                    </h2>
                  </div>

                  {staff.length === 0 ? (
                    <div className="p-4">
                      <EmptyState
                        icon={<Icons.ShieldCheck />}
                        title="No staff accounts"
                        description="Create a teacher or administrator entry using the form."
                      />
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[540px] border-collapse text-left text-sm">
                        <thead>
                          <tr className="border-b border-zinc-200 bg-zinc-50/80 text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                            <th className="px-4 py-2.5">Member</th>
                            <th className="px-4 py-2.5">Role</th>
                            <th className="px-4 py-2.5">Class</th>
                            <th className="px-4 py-2.5">Status</th>
                            <th className="px-4 py-2.5 text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-zinc-200">
                          {staff.map((account) => (
                            <tr
                              key={account.id}
                              className="transition-colors hover:bg-zinc-50/70"
                            >
                              <td className="px-4 py-3">
                                <p className="font-medium text-zinc-900">{account.name}</p>
                                <p className="text-xs text-zinc-500">{account.email}</p>
                              </td>
                              <td className="px-4 py-3">
                                <Badge>
                                  <span className="capitalize">{account.role}</span>
                                </Badge>
                              </td>
                              <td className="px-4 py-3 text-zinc-600">{account.assignedClass}</td>
                              <td className="px-4 py-3">
                                <Badge tone={account.status === 'active' ? 'success' : 'neutral'}>
                                  <span className="capitalize">{account.status}</span>
                                </Badge>
                              </td>
                              <td className="px-4 py-3 text-right">
                                <div className="inline-flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => handleEditStaff(account)}
                                    className={BTN_GHOST_SM}
                                  >
                                    Edit
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleToggleStaffStatus(account)}
                                    className={BTN_GHOST_SM}
                                  >
                                    {account.status === 'active' ? 'Disable' : 'Enable'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setModal({
                                        type: 'delete-staff',
                                        targetId: account.id,
                                        targetName: account.name,
                                      })
                                    }
                                    className={`${BTN_GHOST_SM} hover:bg-red-50 hover:text-red-700`}
                                  >
                                    Remove
                                  </button>
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </section>
            )}

            {/* ==============================================================
             * TAB 3: SETTINGS
             * ============================================================== */}
            {activeTab === 'config' && (
              <section
                aria-label="Class and platform configuration"
                className="grid gap-6 lg:grid-cols-2"
              >
                <form
                  onSubmit={handleConfigSubmit}
                  noValidate
                  className="rounded-lg border border-zinc-200 bg-white p-5 shadow-xs"
                >
                  <h2 className="text-sm font-semibold text-zinc-900">Environment &amp; class</h2>
                  <p className="mt-1 text-xs text-zinc-500">
                    Defaults applied to this browser instance.
                  </p>

                  <div className="mt-4 space-y-4">
                    <div>
                      <label
                        htmlFor="center-name"
                        className="block text-xs font-medium text-zinc-700"
                      >
                        Center name
                      </label>
                      <input
                        id="center-name"
                        type="text"
                        value={configDraft.centerName}
                        onChange={(e) => {
                          setConfigDraft((prev) => ({ ...prev, centerName: e.target.value }));
                          setConfigErrors((prev) => ({ ...prev, centerName: '' }));
                        }}
                        className={INPUT_CLASS}
                      />
                      {configErrors.centerName && (
                        <p className="mt-1 text-xs text-red-600">{configErrors.centerName}</p>
                      )}
                    </div>

                    <div>
                      <label
                        htmlFor="active-class"
                        className="block text-xs font-medium text-zinc-700"
                      >
                        Active class group
                      </label>
                      <input
                        id="active-class"
                        type="text"
                        value={configDraft.activeClass}
                        onChange={(e) => {
                          setConfigDraft((prev) => ({ ...prev, activeClass: e.target.value }));
                          setConfigErrors((prev) => ({ ...prev, activeClass: '' }));
                        }}
                        className={INPUT_CLASS}
                      />
                      {configErrors.activeClass && (
                        <p className="mt-1 text-xs text-red-600">{configErrors.activeClass}</p>
                      )}
                    </div>

                    <div>
                      <label htmlFor="env-mode" className="block text-xs font-medium text-zinc-700">
                        Mode
                      </label>
                      <select
                        id="env-mode"
                        value={configDraft.environment}
                        onChange={(e) =>
                          setConfigDraft((prev) => ({
                            ...prev,
                            environment: e.target.value as PlatformConfig['environment'],
                          }))
                        }
                        className={INPUT_CLASS}
                      >
                        <option value="Classroom Prototype">Classroom Prototype</option>
                        <option value="QA Sandbox">QA Sandbox</option>
                      </select>
                    </div>

                    <div className="space-y-2.5 border-t border-zinc-200 pt-4">
                      <label className="flex cursor-pointer items-start gap-2.5 text-sm">
                        <input
                          type="checkbox"
                          checked={configDraft.defaultSoundEnabled}
                          onChange={(e) =>
                            setConfigDraft((prev) => ({
                              ...prev,
                              defaultSoundEnabled: e.target.checked,
                            }))
                          }
                          className="mt-0.5 size-4 rounded border-zinc-300 accent-zinc-900"
                        />
                        <span>
                          <span className="block text-xs font-medium text-zinc-900">
                            Audio cues enabled by default
                          </span>
                          <span className="block text-xs text-zinc-500">
                            Turn on sound feedback for new learner sessions.
                          </span>
                        </span>
                      </label>

                      <label className="flex cursor-pointer items-start gap-2.5 text-sm">
                        <input
                          type="checkbox"
                          checked={configDraft.autoSyncOnReconnect}
                          onChange={(e) =>
                            setConfigDraft((prev) => ({
                              ...prev,
                              autoSyncOnReconnect: e.target.checked,
                            }))
                          }
                          className="mt-0.5 size-4 rounded border-zinc-300 accent-zinc-900"
                        />
                        <span>
                          <span className="block text-xs font-medium text-zinc-900">
                            Auto-sync on reconnect
                          </span>
                          <span className="block text-xs text-zinc-500">
                            Flush queued PENDING records when connectivity returns.
                          </span>
                        </span>
                      </label>
                    </div>

                    {configErrors.form && (
                      <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                        {configErrors.form}
                      </p>
                    )}

                    <button type="submit" className={BTN_PRIMARY}>
                      Save settings
                    </button>
                  </div>
                </form>

                <div className="space-y-6">
                  <div className="rounded-lg border border-zinc-200 bg-white p-5 shadow-xs">
                    <h2 className="text-sm font-semibold text-zinc-900">
                      Loaded activities{' '}
                      <span className="ml-1 font-normal text-zinc-500 tabular-nums">
                        ({activities.length})
                      </span>
                    </h2>
                    <p className="mt-1 text-xs text-zinc-500">
                      Read-only modules from{' '}
                      <code className="rounded bg-zinc-100 px-1">@/lib/data</code>.
                    </p>
                    {activities.length === 0 ? (
                      <p className="mt-3 text-xs text-zinc-500">No activities loaded.</p>
                    ) : (
                      <ul className="mt-3 divide-y divide-zinc-200 rounded-md border border-zinc-200">
                        {activities.map((activity) => (
                          <li
                            key={activity.id}
                            className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-sm"
                          >
                            <span className="font-medium text-zinc-900">{activity.title}</span>
                            <span className="flex items-center gap-1.5">
                              <Badge>{DOMAIN_LABELS[activity.domain]}</Badge>
                              <Badge>
                                <span className="capitalize">{activity.format}</span>
                              </Badge>
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  <div className="rounded-lg border border-red-200 bg-white p-5 shadow-xs">
                    <h2 className="text-sm font-semibold text-zinc-900">Data controls</h2>
                    <p className="mt-1 text-xs text-zinc-500">
                      Seed sample records for QA or reset local browser storage to defaults.
                    </p>
                    <div className="mt-4 flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={handleSeedSampleResults}
                        className={BTN_SECONDARY}
                      >
                        <Icons.Plus />
                        Seed 3 PENDING records
                      </button>
                      <button
                        type="button"
                        onClick={() => setModal({ type: 'reset-all' })}
                        className={BTN_DANGER_OUTLINE}
                      >
                        <Icons.RotateCcw />
                        Reset local data
                      </button>
                    </div>
                  </div>
                </div>
              </section>
            )}

            {/* ==============================================================
             * TAB 4: SYNC & QA
             * ============================================================== */}
            {activeTab === 'qa' && (
              <section
                aria-label="Offline and online QA verification"
                className="overflow-hidden rounded-lg border border-zinc-200 bg-white shadow-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200 px-4 py-3">
                  <div className="inline-flex rounded-md border border-zinc-200 bg-zinc-50 p-0.5">
                    {(['ALL', 'PENDING', 'SYNCED'] as const).map((filter) => (
                      <button
                        key={filter}
                        type="button"
                        onClick={() => setQueueFilter(filter)}
                        aria-pressed={queueFilter === filter}
                        className={`${FOCUS} cursor-pointer rounded px-2.5 py-1 text-xs font-medium transition-colors ${
                          queueFilter === filter
                            ? 'bg-white text-zinc-900 shadow-xs'
                            : 'text-zinc-500 hover:text-zinc-900'
                        }`}
                      >
                        {filter === 'ALL' ? 'All' : filter}
                      </button>
                    ))}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={handleSeedSampleResults}
                      className={BTN_SECONDARY}
                    >
                      <Icons.Plus />
                      Seed records
                    </button>
                    <button
                      type="button"
                      onClick={handleManualSync}
                      disabled={!isOnline || syncing}
                      className={BTN_PRIMARY}
                    >
                      <Icons.Refresh />
                      Run sync
                    </button>
                  </div>
                </div>

                {filteredResults.length === 0 ? (
                  <div className="p-4">
                    <EmptyState
                      icon={<Icons.Activity />}
                      title="No records in queue"
                      description="Play an activity as a student or seed sample PENDING records to verify offline sync behavior."
                      actionLabel="Seed 3 test records"
                      onAction={handleSeedSampleResults}
                    />
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[640px] border-collapse text-left text-sm">
                      <thead>
                        <tr className="border-b border-zinc-200 bg-zinc-50/80 text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                          <th className="px-4 py-2.5">Record</th>
                          <th className="px-4 py-2.5">Student</th>
                          <th className="px-4 py-2.5">Activity</th>
                          <th className="px-4 py-2.5">Metrics</th>
                          <th className="px-4 py-2.5">Status</th>
                          <th className="px-4 py-2.5 text-right">Recorded</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-zinc-200">
                        {filteredResults.map((row) => {
                          const student = studentMap.get(row.studentId);
                          const activity = activityMap.get(row.activityId);
                          return (
                            <tr
                              key={row.recordId}
                              className="transition-colors hover:bg-zinc-50/70"
                            >
                              <td className="px-4 py-3 font-mono text-xs text-zinc-500">
                                {row.recordId}
                              </td>
                              <td className="px-4 py-3 font-medium text-zinc-900">
                                {student ? student.name : `${row.studentId} (removed)`}
                              </td>
                              <td className="px-4 py-3 text-zinc-700">
                                {activity ? activity.title : row.activityId}
                              </td>
                              <td className="px-4 py-3 text-xs text-zinc-600 tabular-nums">
                                {row.accuracy}% · {row.attempts} tries · {row.completionTimeSec}s ·{' '}
                                {row.starsEarned}★
                              </td>
                              <td className="px-4 py-3">
                                <Badge tone={row.syncStatus === 'SYNCED' ? 'success' : 'warning'}>
                                  {row.syncStatus}
                                </Badge>
                              </td>
                              <td className="px-4 py-3 text-right font-mono text-xs text-zinc-500 tabular-nums">
                                {formatDateTime(row.createdAt)}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            )}

            {/* ==============================================================
             * TAB 5: AUDIT LOGS
             * ============================================================== */}
            {activeTab === 'audit' && (
              <section
                aria-label="Admin audit logs"
                className="overflow-hidden rounded-lg border border-zinc-200 bg-white shadow-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 px-4 py-3">
                  <h2 className="text-sm font-semibold text-zinc-900">
                    Event history{' '}
                    <span className="ml-1 font-normal text-zinc-500 tabular-nums">
                      ({auditLogs.length})
                    </span>
                  </h2>
                  <button
                    type="button"
                    onClick={handleExportAuditJson}
                    disabled={auditLogs.length === 0}
                    className={BTN_SECONDARY}
                  >
                    <Icons.Download />
                    Export JSON
                  </button>
                </div>

                {auditLogs.length === 0 ? (
                  <div className="p-4">
                    <EmptyState
                      icon={<Icons.ScrollText />}
                      title="No events recorded"
                      description="Student edits, staff changes, configuration saves, seed/reset actions, and sync attempts appear here automatically."
                    />
                  </div>
                ) : (
                  <ul className="divide-y divide-zinc-200">
                    {auditLogs.map((entry) => (
                      <li
                        key={entry.id}
                        className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm transition-colors hover:bg-zinc-50/70"
                      >
                        <div className="flex min-w-0 flex-wrap items-center gap-2.5">
                          <Badge tone={auditTone[entry.level]}>{entry.action}</Badge>
                          <span className="text-zinc-700">{entry.detail}</span>
                        </div>
                        <time
                          className="font-mono text-xs text-zinc-400 tabular-nums"
                          dateTime={entry.timestamp}
                        >
                          {formatDateTime(entry.timestamp)}
                        </time>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            )}
          </div>
        </main>
      </div>

      {/* Confirmation Dialog */}
      <ConfirmDialog
        open={modal !== null}
        title={
          modal?.type === 'reset-all'
            ? 'Reset all local prototype data?'
            : modal?.type === 'delete-staff'
              ? 'Remove staff account?'
              : 'Remove student profile?'
        }
        message={
          modal?.type === 'reset-all'
            ? 'This clears local students, activity results, star totals, staff directory changes, settings, and audit logs, then restores default demo records.'
            : modal?.type === 'delete-staff'
              ? `Remove ${modal?.targetName ?? 'this staff account'} from the local directory?`
              : `Remove ${modal?.targetName ?? 'this student'} from the roster? Historical activity results remain preserved for reporting.`
        }
        confirmLabel={modal?.type === 'reset-all' ? 'Reset everything' : 'Remove'}
        onConfirm={handleConfirmModal}
        onCancel={() => setModal(null)}
      />
    </div>
  );
}
