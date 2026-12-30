'use client';

import Link from 'next/link';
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

/* ============================================================================
 * 1. LOCAL ADMIN TYPES & CONSTANTS (STRICTLY NO `any`)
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

const FOCUS_RING =
  'focus-visible:outline-4 focus-visible:outline-offset-2 focus-visible:outline-violet-800';

const MAX_AUDIT_ENTRIES = 100;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/* ============================================================================
 * 2. PURE HELPERS & VALIDATION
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
    errors.avatarUrl = 'Choose a preset avatar or provide a safe https:// or / image path.';
  }

  if (Object.keys(errors).length > 0) {
    return { ok: false, errors };
  }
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

  if (Object.keys(errors).length > 0) {
    return { ok: false, errors };
  }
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

  if (Object.keys(errors).length > 0) {
    return { ok: false, errors };
  }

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
 * 3. SAFE LOCAL STORAGE HELPERS (ADMIN-SCOPED KEYS ONLY)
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

/* ============================================================================
 * 4. ONLINE STATUS HOOK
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
 * 5. SMALL REUSABLE UI COMPONENTS
 * ============================================================================ */

function AvatarPreview({ avatarUrl, name }: { avatarUrl: string; name: string }) {
  const isImage = avatarUrl.startsWith('/') || avatarUrl.startsWith('https://');
  if (isImage) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={avatarUrl}
        alt={name}
        className="size-12 shrink-0 rounded-2xl border-2 border-violet-200 object-cover"
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      className="grid size-12 shrink-0 place-items-center rounded-2xl border-2 border-violet-200 bg-violet-50 text-2xl select-none"
    >
      {avatarUrl}
    </span>
  );
}

function SummaryCard({
  label,
  value,
  tone,
  sublabel,
}: {
  label: string;
  value: number;
  tone: 'slate' | 'emerald' | 'amber' | 'violet';
  sublabel?: string;
}) {
  const styles: Record<typeof tone, string> = {
    slate: 'border-slate-200 bg-white text-[#142f54]',
    emerald: 'border-emerald-200 bg-emerald-50 text-emerald-950',
    amber: 'border-amber-200 bg-amber-50 text-amber-950',
    violet: 'border-violet-200 bg-violet-50 text-violet-950',
  };
  return (
    <div className={`rounded-2xl border-2 p-4 shadow-xs ${styles[tone]}`}>
      <p className="text-xs font-bold uppercase tracking-wide opacity-80">{label}</p>
      <p className="mt-1 text-3xl font-black">{value}</p>
      {sublabel && <p className="mt-0.5 text-xs font-medium opacity-80">{sublabel}</p>}
    </div>
  );
}

function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
}: {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 px-6 py-10 text-center">
      <p className="text-lg font-extrabold text-[#142f54]">{title}</p>
      <p className="mx-auto mt-1 max-w-md text-sm text-slate-600">{description}</p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className={`${FOCUS_RING} mt-4 min-h-11 cursor-pointer rounded-xl bg-violet-700 px-5 text-sm font-bold text-white hover:bg-violet-800`}
        >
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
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
        className="w-full max-w-md rounded-3xl border-2 border-slate-200 bg-white p-6 shadow-xl"
      >
        <h2 id={titleId} className="text-xl font-extrabold text-[#142f54]">
          {title}
        </h2>
        <p id={descId} className="mt-2 text-sm leading-relaxed text-slate-700">
          {message}
        </p>
        <div className="mt-6 flex flex-wrap justify-end gap-3">
          <button
            ref={cancelRef}
            type="button"
            onClick={onCancel}
            className={`${FOCUS_RING} min-h-11 cursor-pointer rounded-xl border border-slate-300 bg-white px-4 text-sm font-bold text-slate-800 hover:bg-slate-100`}
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={`${FOCUS_RING} min-h-11 cursor-pointer rounded-xl bg-rose-700 px-5 text-sm font-bold text-white hover:bg-rose-800`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
 * 6. ADMIN PAGE
 * ============================================================================ */

export default function AdminPage() {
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

  // QA filter & dialog state
  const [queueFilter, setQueueFilter] = useState<QueueFilter>('ALL');
  const [modal, setModal] = useState<ModalState | null>(null);

  const loadAllData = useCallback((showReadyToast = false) => {
    try {
      initializeData();
      const loadedStudents = getStudents();
      const loadedActivities = getActivities();
      const loadedResults = getResults();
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
  }, []);

  useEffect(() => {
    const previousTitle = document.title;
    document.title = 'Admin Panel · PPDK USM';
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
   * Student CRUD handlers
   * -------------------------------------------------------------------------- */

  const resetStudentForm = () => {
    setEditingStudentId(null);
    setStudentName('');
    setStudentAvatar(AVATAR_OPTIONS[0]);
    setStudentErrors({});
  };

  const handleEditStudent = (student: Student) => {
    setEditingStudentId(student.id);
    setStudentName(student.name);
    setStudentAvatar(student.avatarUrl);
    setStudentErrors({});
    setStatusMessage(`Editing profile for ${student.name}.`);
  };

  const handleStudentSubmit = (event: FormEvent<HTMLFormElement>) => {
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
        updateStudent(editingStudentId, validation.data);
        setAuditLogs(
          appendAuditLog(
            'STUDENT_UPDATED',
            `Updated ${validation.data.name} (${editingStudentId})`,
            'info'
          )
        );
        setStatusMessage(`Updated profile for ${validation.data.name}.`);
      } else {
        const newStudent: Student = {
          id: makeId('stu'),
          name: validation.data.name,
          avatarUrl: validation.data.avatarUrl,
          totalStars: 0,
        };
        addStudent(newStudent);
        setAuditLogs(
          appendAuditLog(
            'STUDENT_CREATED',
            `Created ${newStudent.name} (${newStudent.id})`,
            'success'
          )
        );
        setStatusMessage(`Added student ${newStudent.name}.`);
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

  /* --------------------------------------------------------------------------
   * Staff account handlers (Assignment 1 System Admin requirement)
   * -------------------------------------------------------------------------- */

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
        setStatusMessage(`Updated staff account for ${validation.data.name}.`);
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
        setStatusMessage(`Added staff account for ${created.name}.`);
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
    setStatusMessage(`${account.name} is now ${nextStatus}.`);
  };

  /* --------------------------------------------------------------------------
   * Platform configuration handler
   * -------------------------------------------------------------------------- */

  const handleConfigSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const validation = validateConfigInput(configDraft);
    if (!validation.ok) {
      setConfigErrors(validation.errors);
      setStatusMessage('Please fix the highlighted platform settings.');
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
      setStatusMessage('Platform configuration saved.');
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'Failed to save settings.';
      setConfigErrors({ form: reason });
      setAuditLogs(appendAuditLog('CONFIG_SAVE_ERROR', reason, 'error'));
    }
  };

  /* --------------------------------------------------------------------------
   * QA, Seed, Sync & Reset handlers
   * -------------------------------------------------------------------------- */

  const handleSeedSampleResults = () => {
    if (students.length === 0 || activities.length === 0) {
      setStatusMessage('Need at least one student and one activity before seeding test records.');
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
          `Seeded ${created} sample activity records as PENDING.`,
          'success'
        )
      );
      loadAllData(false);
      setStatusMessage(`Seeded ${created} sample test ${created === 1 ? 'record' : 'records'}.`);
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'Failed to seed test records.';
      setAuditLogs(appendAuditLog('QA_SEED_ERROR', reason, 'error'));
      setStatusMessage(`Seed failed: ${reason}`);
    }
  };

  const handleManualSync = () => {
    if (!isOnline) {
      setAuditLogs(
        appendAuditLog('SYNC_BLOCKED_OFFLINE', 'Sync skipped while device is offline.', 'warning')
      );
      setStatusMessage('Device is offline. Pending records stay safely queued on this device.');
      return;
    }
    try {
      const synced = syncPendingRecords();
      setAuditLogs(
        appendAuditLog(
          'MANUAL_SYNC',
          synced > 0
            ? `Synced ${synced} pending record(s) to simulated remote store.`
            : 'Queue checked; no pending records required sync.',
          synced > 0 ? 'success' : 'info'
        )
      );
      loadAllData(false);
      setStatusMessage(
        synced > 0
          ? `Synced ${synced} ${synced === 1 ? 'record' : 'records'}.`
          : 'All records are already synced.'
      );
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'Sync failed.';
      setAuditLogs(appendAuditLog('SYNC_ERROR', reason, 'error'));
      setStatusMessage(`Sync failed: ${reason}`);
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
    setStatusMessage('Audit log exported as JSON.');
  };

  const handleConfirmModal = () => {
    if (!modal) return;
    try {
      if (modal.type === 'delete-student' && modal.targetId) {
        deleteStudent(modal.targetId);
        if (editingStudentId === modal.targetId) resetStudentForm();
        setAuditLogs(
          appendAuditLog(
            'STUDENT_DELETED',
            `Removed profile ${modal.targetName ?? modal.targetId} (historical results preserved).`,
            'warning'
          )
        );
        setStatusMessage(`Removed ${modal.targetName ?? 'student'}. Historical results were kept.`);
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
        setStatusMessage(`Removed staff account ${modal.targetName ?? ''}.`);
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
        setStatusMessage('All local prototype data has been reset to defaults.');
      }
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'Action failed.';
      setStatusMessage(`Action failed: ${reason}`);
    } finally {
      setModal(null);
    }
  };

  const tabs: { id: AdminTab; label: string; count?: number }[] = [
    { id: 'students', label: 'Students', count: students.length },
    { id: 'staff', label: 'Staff Accounts', count: staff.length },
    { id: 'config', label: 'Class & Settings' },
    { id: 'qa', label: 'Offline / Sync QA', count: pendingCount },
    { id: 'audit', label: 'Audit Logs', count: auditLogs.length },
  ];

  const levelStyles: Record<AuditLevel, string> = {
    info: 'bg-sky-100 text-sky-900 border-sky-200',
    success: 'bg-emerald-100 text-emerald-900 border-emerald-200',
    warning: 'bg-amber-100 text-amber-950 border-amber-300',
    error: 'bg-rose-100 text-rose-900 border-rose-300',
  };

  /* --------------------------------------------------------------------------
   * Loading & Error Edge States
   * -------------------------------------------------------------------------- */

  if (isLoading) {
    return (
      <main className="min-h-dvh bg-[#f6f9ff] px-4 py-8 text-[#142f54] sm:px-8">
        <div className="mx-auto max-w-6xl space-y-6" aria-busy="true" aria-label="Loading admin panel">
          <div className="h-16 animate-pulse rounded-2xl bg-slate-200" />
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            {[0, 1, 2, 3].map((idx) => (
              <div key={idx} className="h-24 animate-pulse rounded-2xl bg-slate-200" />
            ))}
          </div>
          <div className="h-80 animate-pulse rounded-3xl bg-slate-200" />
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-dvh bg-[#f6f9ff] px-4 py-6 font-sans text-[#142f54] sm:px-8 sm:py-8">
      <div className="mx-auto max-w-6xl space-y-6">
        {/* Header */}
        <header className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border-2 border-violet-200 bg-white p-4 shadow-xs sm:p-5">
          <div className="flex flex-wrap items-center gap-3">
            <Link
              href="/"
              className={`${FOCUS_RING} inline-flex min-h-11 items-center gap-2 rounded-xl border border-slate-300 bg-slate-50 px-4 text-sm font-bold text-[#142f54] hover:bg-slate-100`}
            >
              <span aria-hidden="true">←</span>
              Home
            </Link>
            <div>
              <h1 className="text-2xl font-black tracking-tight sm:text-3xl">Admin Panel</h1>
              <p className="text-sm text-slate-600">
                {config.centerName} · {config.activeClass} · {config.environment}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span
              role="status"
              className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-bold ${
                isOnline
                  ? 'border-emerald-300 bg-emerald-100 text-emerald-900'
                  : 'border-amber-300 bg-amber-100 text-amber-950'
              }`}
            >
              <span aria-hidden="true" className="size-2.5 rounded-full bg-current" />
              {isOnline ? 'Online' : 'Offline Mode'}
            </span>
            <button
              type="button"
              onClick={handleManualSync}
              disabled={!isOnline}
              className={`${FOCUS_RING} min-h-11 cursor-pointer rounded-xl border border-violet-300 bg-violet-50 px-4 text-sm font-bold text-violet-950 hover:bg-violet-100 disabled:cursor-not-allowed disabled:opacity-60`}
            >
              Sync Queue ({pendingCount})
            </button>
          </div>
        </header>

        {/* Prototype Security Transparency Notice */}
        <aside
          aria-label="Prototype scope notice"
          className="rounded-2xl border border-violet-200 bg-violet-50/80 px-4 py-3 text-sm text-violet-950"
        >
          <strong>Prototype Notice:</strong> This Admin Panel runs locally with browser{' '}
          <code className="rounded bg-white px-1 py-0.5 text-xs">localStorage</code> and simulated
          sync. Server-side RBAC authentication, PostgreSQL RLS, and rate limiting are documented
          production requirements and are not enforced in the browser.
        </aside>

        {/* Storage Error Recovery Banner */}
        {storageError && (
          <section
            role="alert"
            className="rounded-2xl border-2 border-rose-300 bg-rose-50 p-4 text-rose-950"
          >
            <h2 className="text-base font-extrabold">Local storage data error</h2>
            <p className="mt-1 text-sm">{storageError}</p>
            <p className="mt-1 text-xs">
              Existing data was preserved and not overwritten automatically. You can retry reading
              or explicitly reset all local demo data.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => loadAllData(true)}
                className={`${FOCUS_RING} min-h-10 cursor-pointer rounded-xl border border-rose-300 bg-white px-4 text-sm font-bold text-rose-900 hover:bg-rose-100`}
              >
                Retry Read
              </button>
              <button
                type="button"
                onClick={() => setModal({ type: 'reset-all' })}
                className={`${FOCUS_RING} min-h-10 cursor-pointer rounded-xl bg-rose-700 px-4 text-sm font-bold text-white hover:bg-rose-800`}
              >
                Reset Local Data
              </button>
            </div>
          </section>
        )}

        {/* Live Status Announcement */}
        {statusMessage && (
          <p
            role="status"
            aria-live="polite"
            className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 shadow-xs"
          >
            {statusMessage}
          </p>
        )}

        {/* Summary KPI Strip */}
        <section aria-label="Platform summary" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <SummaryCard label="Students" value={students.length} tone="violet" sublabel="Profiles" />
          <SummaryCard
            label="Pending Sync"
            value={pendingCount}
            tone="amber"
            sublabel="Queued locally"
          />
          <SummaryCard
            label="Synced Results"
            value={syncedCount}
            tone="emerald"
            sublabel="Simulated remote"
          />
          <SummaryCard
            label="Activities"
            value={activities.length}
            tone="slate"
            sublabel={`${staff.length} staff accounts`}
          />
        </section>

        {/* Tab Navigation */}
        <nav
          aria-label="Admin sections"
          className="flex gap-2 overflow-x-auto pb-1"
          role="tablist"
        >
          {tabs.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setActiveTab(tab.id)}
                className={`${FOCUS_RING} min-h-11 shrink-0 cursor-pointer rounded-xl border-2 px-4 text-sm font-bold transition ${
                  isActive
                    ? 'border-violet-700 bg-violet-700 text-white shadow-xs'
                    : 'border-slate-200 bg-white text-slate-800 hover:bg-violet-50'
                }`}
              >
                {tab.label}
                {typeof tab.count === 'number' && (
                  <span
                    className={`ml-2 rounded-full px-2 py-0.5 text-xs ${
                      isActive ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    {tab.count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* ==================================================================
         * TAB 1: STUDENT PROFILES (CRUD + AVATAR PICKER)
         * ================================================================== */}
        {activeTab === 'students' && (
          <section
            aria-label="Student profiles management"
            className="grid gap-6 lg:grid-cols-[360px_1fr]"
          >
            <form
              onSubmit={handleStudentSubmit}
              noValidate
              className="rounded-3xl border-2 border-slate-200 bg-white p-5 shadow-xs"
            >
              <h2 className="text-lg font-extrabold">
                {editingStudentId ? 'Edit Student Profile' : 'Add Student Profile'}
              </h2>
              <p className="mt-1 text-xs text-slate-600">
                New students receive a fresh unique ID so historical scores never collide.
              </p>

              <div className="mt-4 space-y-4">
                <div>
                  <label htmlFor="student-name" className="block text-sm font-bold text-slate-800">
                    Student Name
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
                    className={`${FOCUS_RING} mt-1 w-full rounded-xl border-2 border-slate-300 bg-white px-3.5 py-2.5 text-sm text-[#142f54]`}
                  />
                  {studentErrors.name && (
                    <p id="student-name-error" className="mt-1 text-xs font-semibold text-rose-700">
                      {studentErrors.name}
                    </p>
                  )}
                </div>

                <fieldset>
                  <legend className="text-sm font-bold text-slate-800">Choose Avatar</legend>
                  <div className="mt-2 grid grid-cols-6 gap-2">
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
                          className={`${FOCUS_RING} grid h-11 cursor-pointer place-items-center rounded-xl border-2 text-xl transition ${
                            selected
                              ? 'border-violet-700 bg-violet-100 scale-105'
                              : 'border-slate-200 bg-slate-50 hover:bg-violet-50'
                          }`}
                        >
                          {emoji}
                        </button>
                      );
                    })}
                  </div>
                  {studentErrors.avatarUrl && (
                    <p className="mt-1 text-xs font-semibold text-rose-700">
                      {studentErrors.avatarUrl}
                    </p>
                  )}
                </fieldset>

                {studentErrors.form && (
                  <p className="rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-800">
                    {studentErrors.form}
                  </p>
                )}

                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="submit"
                    className={`${FOCUS_RING} min-h-11 flex-1 cursor-pointer rounded-xl bg-violet-700 px-4 text-sm font-bold text-white hover:bg-violet-800`}
                  >
                    {editingStudentId ? 'Save Changes' : 'Add Student'}
                  </button>
                  {editingStudentId && (
                    <button
                      type="button"
                      onClick={resetStudentForm}
                      className={`${FOCUS_RING} min-h-11 cursor-pointer rounded-xl border border-slate-300 bg-white px-4 text-sm font-bold text-slate-700 hover:bg-slate-100`}
                    >
                      Cancel
                    </button>
                  )}
                </div>
              </div>
            </form>

            <div className="rounded-3xl border-2 border-slate-200 bg-white p-5 shadow-xs">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-lg font-extrabold">Registered Students ({students.length})</h2>
                <button
                  type="button"
                  onClick={() => loadAllData(true)}
                  className={`${FOCUS_RING} min-h-10 cursor-pointer rounded-xl border border-slate-300 bg-slate-50 px-3 text-xs font-bold text-slate-700 hover:bg-slate-100`}
                >
                  Refresh
                </button>
              </div>

              {students.length === 0 ? (
                <EmptyState
                  title="No student profiles yet"
                  description="Add a learner using the form, or reset local data to restore the default demo roster."
                  actionLabel="Restore Demo Data"
                  onAction={() => setModal({ type: 'reset-all' })}
                />
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  {students.map((student) => {
                    const attempts = attemptCountByStudent.get(student.id) ?? 0;
                    return (
                      <article
                        key={student.id}
                        className="flex flex-col justify-between gap-3 rounded-2xl border-2 border-slate-200 bg-slate-50/70 p-4"
                      >
                        <div className="flex items-center gap-3">
                          <AvatarPreview avatarUrl={student.avatarUrl} name={student.name} />
                          <div className="min-w-0">
                            <h3 className="truncate text-base font-extrabold text-[#142f54]">
                              {student.name}
                            </h3>
                            <p className="text-xs font-mono text-slate-600">{student.id}</p>
                            <p className="mt-1 text-xs font-bold text-amber-800">
                              ⭐ {student.totalStars} stars · {attempts}{' '}
                              {attempts === 1 ? 'record' : 'records'}
                            </p>
                          </div>
                        </div>

                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => handleEditStudent(student)}
                            className={`${FOCUS_RING} min-h-10 flex-1 cursor-pointer rounded-xl border border-violet-300 bg-white px-3 text-xs font-bold text-violet-900 hover:bg-violet-50`}
                          >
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
                            className={`${FOCUS_RING} min-h-10 flex-1 cursor-pointer rounded-xl border border-rose-300 bg-white px-3 text-xs font-bold text-rose-800 hover:bg-rose-50`}
                          >
                            Remove
                          </button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          </section>
        )}

        {/* ==================================================================
         * TAB 2: STAFF ACCOUNTS (ASSIGNMENT 1 SYSTEM ADMIN)
         * ================================================================== */}
        {activeTab === 'staff' && (
          <section
            aria-label="Staff accounts management"
            className="grid gap-6 lg:grid-cols-[360px_1fr]"
          >
            <form
              onSubmit={handleStaffSubmit}
              noValidate
              className="rounded-3xl border-2 border-slate-200 bg-white p-5 shadow-xs"
            >
              <h2 className="text-lg font-extrabold">
                {editingStaffId ? 'Edit Staff Account' : 'Add Staff Account'}
              </h2>
              <p className="mt-1 text-xs text-slate-600">
                Simulated directory for teachers and admins (no passwords stored in localStorage).
              </p>

              <div className="mt-4 space-y-4">
                <div>
                  <label htmlFor="staff-name" className="block text-sm font-bold text-slate-800">
                    Full Name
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
                    className={`${FOCUS_RING} mt-1 w-full rounded-xl border-2 border-slate-300 bg-white px-3.5 py-2.5 text-sm`}
                  />
                  {staffErrors.name && (
                    <p className="mt-1 text-xs font-semibold text-rose-700">{staffErrors.name}</p>
                  )}
                </div>

                <div>
                  <label htmlFor="staff-email" className="block text-sm font-bold text-slate-800">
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
                    className={`${FOCUS_RING} mt-1 w-full rounded-xl border-2 border-slate-300 bg-white px-3.5 py-2.5 text-sm`}
                  />
                  {staffErrors.email && (
                    <p className="mt-1 text-xs font-semibold text-rose-700">{staffErrors.email}</p>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="staff-role" className="block text-sm font-bold text-slate-800">
                      Role
                    </label>
                    <select
                      id="staff-role"
                      value={staffRole}
                      onChange={(e) => setStaffRole(e.target.value as StaffRole)}
                      className={`${FOCUS_RING} mt-1 w-full rounded-xl border-2 border-slate-300 bg-white px-3 py-2.5 text-sm`}
                    >
                      <option value="teacher">Teacher</option>
                      <option value="admin">Admin</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="staff-class" className="block text-sm font-bold text-slate-800">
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
                      className={`${FOCUS_RING} mt-1 w-full rounded-xl border-2 border-slate-300 bg-white px-3 py-2.5 text-sm`}
                    />
                  </div>
                </div>
                {staffErrors.assignedClass && (
                  <p className="text-xs font-semibold text-rose-700">{staffErrors.assignedClass}</p>
                )}

                {staffErrors.form && (
                  <p className="rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-800">
                    {staffErrors.form}
                  </p>
                )}

                <div className="flex flex-wrap gap-2">
                  <button
                    type="submit"
                    className={`${FOCUS_RING} min-h-11 flex-1 cursor-pointer rounded-xl bg-violet-700 px-4 text-sm font-bold text-white hover:bg-violet-800`}
                  >
                    {editingStaffId ? 'Save Changes' : 'Add Staff'}
                  </button>
                  {editingStaffId && (
                    <button
                      type="button"
                      onClick={resetStaffForm}
                      className={`${FOCUS_RING} min-h-11 cursor-pointer rounded-xl border border-slate-300 bg-white px-4 text-sm font-bold text-slate-700 hover:bg-slate-100`}
                    >
                      Cancel
                    </button>
                  )}
                </div>
              </div>
            </form>

            <div className="rounded-3xl border-2 border-slate-200 bg-white p-5 shadow-xs">
              <h2 className="mb-4 text-lg font-extrabold">Staff Directory ({staff.length})</h2>
              {staff.length === 0 ? (
                <EmptyState
                  title="No staff accounts listed"
                  description="Create a teacher or administrator profile using the form."
                />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[540px] border-collapse text-left text-sm">
                    <thead>
                      <tr className="border-b-2 border-slate-200 text-xs uppercase tracking-wide text-slate-600">
                        <th className="py-2 pr-3">Name</th>
                        <th className="py-2 pr-3">Role</th>
                        <th className="py-2 pr-3">Class</th>
                        <th className="py-2 pr-3">Status</th>
                        <th className="py-2 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {staff.map((account) => (
                        <tr key={account.id}>
                          <td className="py-3 pr-3">
                            <p className="font-bold text-[#142f54]">{account.name}</p>
                            <p className="text-xs text-slate-600">{account.email}</p>
                          </td>
                          <td className="py-3 pr-3">
                            <span className="rounded-full bg-violet-100 px-2.5 py-0.5 text-xs font-bold capitalize text-violet-900">
                              {account.role}
                            </span>
                          </td>
                          <td className="py-3 pr-3 text-slate-700">{account.assignedClass}</td>
                          <td className="py-3 pr-3">
                            <span
                              className={`rounded-full px-2.5 py-0.5 text-xs font-bold capitalize ${
                                account.status === 'active'
                                  ? 'bg-emerald-100 text-emerald-900'
                                  : 'bg-slate-200 text-slate-700'
                              }`}
                            >
                              {account.status}
                            </span>
                          </td>
                          <td className="py-3 text-right">
                            <div className="inline-flex gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleEditStaff(account)}
                                className={`${FOCUS_RING} cursor-pointer rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-bold hover:bg-slate-100`}
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => handleToggleStaffStatus(account)}
                                className={`${FOCUS_RING} cursor-pointer rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-bold hover:bg-slate-100`}
                              >
                                {account.status === 'active' ? 'Deactivate' : 'Activate'}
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
                                className={`${FOCUS_RING} cursor-pointer rounded-lg border border-rose-300 bg-white px-2.5 py-1 text-xs font-bold text-rose-800 hover:bg-rose-50`}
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

        {/* ==================================================================
         * TAB 3: CLASS, ENVIRONMENT & PLATFORM CONFIG
         * ================================================================== */}
        {activeTab === 'config' && (
          <section
            aria-label="Class and platform configuration"
            className="grid gap-6 lg:grid-cols-2"
          >
            <form
              onSubmit={handleConfigSubmit}
              noValidate
              className="rounded-3xl border-2 border-slate-200 bg-white p-5 shadow-xs"
            >
              <h2 className="text-lg font-extrabold">Classes &amp; Environment</h2>
              <p className="mt-1 text-xs text-slate-600">
                Configures the classroom context stored on this device.
              </p>

              <div className="mt-4 space-y-4">
                <div>
                  <label htmlFor="center-name" className="block text-sm font-bold text-slate-800">
                    Center Name
                  </label>
                  <input
                    id="center-name"
                    type="text"
                    value={configDraft.centerName}
                    onChange={(e) => {
                      setConfigDraft((prev) => ({ ...prev, centerName: e.target.value }));
                      setConfigErrors((prev) => ({ ...prev, centerName: '' }));
                    }}
                    className={`${FOCUS_RING} mt-1 w-full rounded-xl border-2 border-slate-300 bg-white px-3.5 py-2.5 text-sm`}
                  />
                  {configErrors.centerName && (
                    <p className="mt-1 text-xs font-semibold text-rose-700">
                      {configErrors.centerName}
                    </p>
                  )}
                </div>

                <div>
                  <label htmlFor="active-class" className="block text-sm font-bold text-slate-800">
                    Active Class Group
                  </label>
                  <input
                    id="active-class"
                    type="text"
                    value={configDraft.activeClass}
                    onChange={(e) => {
                      setConfigDraft((prev) => ({ ...prev, activeClass: e.target.value }));
                      setConfigErrors((prev) => ({ ...prev, activeClass: '' }));
                    }}
                    className={`${FOCUS_RING} mt-1 w-full rounded-xl border-2 border-slate-300 bg-white px-3.5 py-2.5 text-sm`}
                  />
                  {configErrors.activeClass && (
                    <p className="mt-1 text-xs font-semibold text-rose-700">
                      {configErrors.activeClass}
                    </p>
                  )}
                </div>

                <div>
                  <label htmlFor="env-mode" className="block text-sm font-bold text-slate-800">
                    Environment Mode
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
                    className={`${FOCUS_RING} mt-1 w-full rounded-xl border-2 border-slate-300 bg-white px-3 py-2.5 text-sm`}
                  >
                    <option value="Classroom Prototype">Classroom Prototype</option>
                    <option value="QA Sandbox">QA Sandbox</option>
                  </select>
                </div>

                <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm font-semibold">
                  <input
                    type="checkbox"
                    checked={configDraft.defaultSoundEnabled}
                    onChange={(e) =>
                      setConfigDraft((prev) => ({
                        ...prev,
                        defaultSoundEnabled: e.target.checked,
                      }))
                    }
                    className="size-4 accent-violet-700"
                  />
                  Enable audio cues by default for new sessions
                </label>

                <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm font-semibold">
                  <input
                    type="checkbox"
                    checked={configDraft.autoSyncOnReconnect}
                    onChange={(e) =>
                      setConfigDraft((prev) => ({
                        ...prev,
                        autoSyncOnReconnect: e.target.checked,
                      }))
                    }
                    className="size-4 accent-violet-700"
                  />
                  Auto-sync queued results when Wi-Fi reconnects
                </label>

                <button
                  type="submit"
                  className={`${FOCUS_RING} min-h-11 w-full cursor-pointer rounded-xl bg-violet-700 px-5 text-sm font-bold text-white hover:bg-violet-800`}
                >
                  Save Settings
                </button>
              </div>
            </form>

            <div className="space-y-6">
              <div className="rounded-3xl border-2 border-slate-200 bg-white p-5 shadow-xs">
                <h2 className="text-lg font-extrabold">Seed &amp; Reset Controls</h2>
                <p className="mt-1 text-sm text-slate-600">
                  Quick helpers for Assignment 2 QA demonstrations. Resetting clears all local
                  records after confirmation.
                </p>
                <div className="mt-4 flex flex-wrap gap-3">
                  <button
                    type="button"
                    onClick={handleSeedSampleResults}
                    className={`${FOCUS_RING} min-h-11 cursor-pointer rounded-xl border-2 border-emerald-600 bg-emerald-50 px-4 text-sm font-bold text-emerald-950 hover:bg-emerald-100`}
                  >
                    Seed 3 Test Records (PENDING)
                  </button>
                  <button
                    type="button"
                    onClick={() => setModal({ type: 'reset-all' })}
                    className={`${FOCUS_RING} min-h-11 cursor-pointer rounded-xl border-2 border-rose-600 bg-rose-50 px-4 text-sm font-bold text-rose-950 hover:bg-rose-100`}
                  >
                    Reset All Local Data
                  </button>
                </div>
              </div>

              <div className="rounded-3xl border-2 border-slate-200 bg-white p-5 shadow-xs">
                <h2 className="text-lg font-extrabold">
                  Loaded Learning Modules ({activities.length})
                </h2>
                <p className="mt-1 text-xs text-slate-600">
                  Read-only view from <code className="rounded bg-slate-100 px-1">@/lib/data</code>.
                </p>
                {activities.length === 0 ? (
                  <p className="mt-3 text-sm text-slate-600">No activities available.</p>
                ) : (
                  <ul className="mt-3 space-y-2">
                    {activities.map((activity) => (
                      <li
                        key={activity.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm"
                      >
                        <span className="font-bold text-[#142f54]">{activity.title}</span>
                        <span className="flex gap-1.5 text-xs font-bold">
                          <span className="rounded-full bg-sky-100 px-2 py-0.5 text-sky-900">
                            {DOMAIN_LABELS[activity.domain]}
                          </span>
                          <span className="rounded-full bg-slate-200 px-2 py-0.5 capitalize text-slate-800">
                            {activity.format}
                          </span>
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </section>
        )}

        {/* ==================================================================
         * TAB 4: OFFLINE / ONLINE QA VERIFICATION
         * ================================================================== */}
        {activeTab === 'qa' && (
          <section
            aria-label="Offline and online QA verification"
            className="rounded-3xl border-2 border-slate-200 bg-white p-5 shadow-xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-extrabold">Sync Queue &amp; QA Verification</h2>
                <p className="text-xs text-slate-600">
                  Verify <code className="rounded bg-slate-100 px-1">PENDING → SYNCED</code>{' '}
                  transitions during offline/online classroom tests.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleSeedSampleResults}
                  className={`${FOCUS_RING} min-h-10 cursor-pointer rounded-xl border border-emerald-400 bg-emerald-50 px-3.5 text-xs font-bold text-emerald-950 hover:bg-emerald-100`}
                >
                  + Seed PENDING
                </button>
                <button
                  type="button"
                  onClick={handleManualSync}
                  disabled={!isOnline}
                  className={`${FOCUS_RING} min-h-10 cursor-pointer rounded-xl bg-violet-700 px-4 text-xs font-bold text-white hover:bg-violet-800 disabled:cursor-not-allowed disabled:opacity-50`}
                >
                  Run Sync Now
                </button>
              </div>
            </div>

            <div className="mt-4 flex flex-wrap gap-2">
              {(['ALL', 'PENDING', 'SYNCED'] as const).map((filter) => (
                <button
                  key={filter}
                  type="button"
                  onClick={() => setQueueFilter(filter)}
                  aria-pressed={queueFilter === filter}
                  className={`${FOCUS_RING} min-h-9 cursor-pointer rounded-full border px-3.5 text-xs font-bold ${
                    queueFilter === filter
                      ? 'border-violet-700 bg-violet-700 text-white'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {filter}
                </button>
              ))}
            </div>

            <div className="mt-4">
              {filteredResults.length === 0 ? (
                <EmptyState
                  title="No matching activity records"
                  description="Complete an activity as a student or seed sample PENDING records to test offline resilience and sync."
                  actionLabel="Seed 3 Test Records"
                  onAction={handleSeedSampleResults}
                />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[640px] border-collapse text-left text-sm">
                    <thead>
                      <tr className="border-b-2 border-slate-200 text-xs uppercase tracking-wide text-slate-600">
                        <th className="py-2 pr-3">Record</th>
                        <th className="py-2 pr-3">Student</th>
                        <th className="py-2 pr-3">Activity</th>
                        <th className="py-2 pr-3">Metrics</th>
                        <th className="py-2 pr-3">Status</th>
                        <th className="py-2">Recorded</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {filteredResults.map((row) => {
                        const student = studentMap.get(row.studentId);
                        const activity = activityMap.get(row.activityId);
                        return (
                          <tr key={row.recordId}>
                            <td className="py-2.5 pr-3 font-mono text-xs text-slate-600">
                              {row.recordId}
                            </td>
                            <td className="py-2.5 pr-3 font-semibold">
                              {student ? student.name : `${row.studentId} (removed)`}
                            </td>
                            <td className="py-2.5 pr-3">
                              {activity ? activity.title : row.activityId}
                            </td>
                            <td className="py-2.5 pr-3 text-xs text-slate-700">
                              {row.accuracy}% · {row.attempts} tries · {row.completionTimeSec}s · ⭐
                              {row.starsEarned}
                            </td>
                            <td className="py-2.5 pr-3">
                              <span
                                className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                                  row.syncStatus === 'SYNCED'
                                    ? 'bg-emerald-100 text-emerald-900'
                                    : 'bg-amber-100 text-amber-950'
                                }`}
                              >
                                {row.syncStatus}
                              </span>
                            </td>
                            <td className="py-2.5 text-xs text-slate-600">
                              {formatDateTime(row.createdAt)}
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

        {/* ==================================================================
         * TAB 5: AUDIT LOGS (ASSIGNMENT 1 SYSTEM ADMIN)
         * ================================================================== */}
        {activeTab === 'audit' && (
          <section
            aria-label="Admin audit logs"
            className="rounded-3xl border-2 border-slate-200 bg-white p-5 shadow-xs"
          >
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-lg font-extrabold">Audit Log ({auditLogs.length})</h2>
                <p className="text-xs text-slate-600">
                  Tracks admin profile changes, settings updates, seed/reset actions, and sync
                  events on this device (max {MAX_AUDIT_ENTRIES} entries).
                </p>
              </div>
              <button
                type="button"
                onClick={handleExportAuditJson}
                disabled={auditLogs.length === 0}
                className={`${FOCUS_RING} min-h-10 cursor-pointer rounded-xl border border-slate-300 bg-slate-50 px-4 text-xs font-bold text-slate-800 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50`}
              >
                Export JSON
              </button>
            </div>

            {auditLogs.length === 0 ? (
              <EmptyState
                title="No audit events yet"
                description="Actions such as adding a student, changing settings, seeding QA records, or syncing will appear here with timestamps."
              />
            ) : (
              <ul className="space-y-2">
                {auditLogs.map((entry) => (
                  <li
                    key={entry.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-slate-50/70 px-4 py-3 text-sm"
                  >
                    <div className="min-w-0">
                      <span
                        className={`mr-2 inline-block rounded-full border px-2 py-0.5 text-[11px] font-bold uppercase ${levelStyles[entry.level]}`}
                      >
                        {entry.action}
                      </span>
                      <span className="text-slate-800">{entry.detail}</span>
                    </div>
                    <time className="text-xs font-mono text-slate-600" dateTime={entry.timestamp}>
                      {formatDateTime(entry.timestamp)}
                    </time>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}
      </div>

      {/* Confirmation Modal */}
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
            ? 'This will clear all local students, activity results, star totals, staff directory changes, settings, and audit logs, then restore default demo data.'
            : modal?.type === 'delete-staff'
              ? `Remove ${modal?.targetName ?? 'this staff account'} from the local directory?`
              : `Remove ${modal?.targetName ?? 'this student'} from the roster? Historical activity results remain preserved for reporting.`
        }
        confirmLabel={modal?.type === 'reset-all' ? 'Yes, Reset Everything' : 'Yes, Remove'}
        onConfirm={handleConfirmModal}
        onCancel={() => setModal(null)}
      />
    </main>
  );
}
