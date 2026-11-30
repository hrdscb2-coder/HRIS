export const ADMIN_EMAIL = 'hrdscb2@gmail.com';

// Synchronized verbatim with firebase-blueprint.json
export const BLUEPRINT_CONSTRAINTS = {
  UID_MAX: 128,
  UID_PATTERN: /^[a-zA-Z0-9_\-]+$/,
  RECORD_ID_MAX: 150,
  RECORD_ID_PATTERN: /^[a-zA-Z0-9_\-]+_\d{4}-\d{2}-\d{2}$/,
  EMAIL_MAX: 160,
  NAME_MAX: 100,
  PHOTO_URL_MAX: 500,
  EMPLOYEE_ID_MAX: 40,
  DEPARTMENT_MAX: 80,
  POSITION_MAX: 80,
  TIME_PATTERN: /^([01]\d|2[0-3]):[0-5]\d$/,
  DATE_KEY_PATTERN: /^\d{4}-\d{2}-\d{2}$/,
  MONTH_KEY_PATTERN: /^\d{4}-\d{2}$/,
  LOCAL_TIME_PATTERN: /^\d{2}:\d{2}:\d{2}$/,
  NOTE_MAX: 200,
  ORG_NAME_MAX: 100,
} as const;

export type UserRole = 'user' | 'admin';
export type UserStatus = 'active' | 'inactive';
export type AttendanceStatus = 'hadir' | 'terlambat' | 'selesai' | 'izin';

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  photoURL?: string;
  employeeId: string;
  department: string;
  position: string;
  workStartTime: string;
  workEndTime: string;
  role: UserRole;
  status: UserStatus;
  createdAt?: unknown;
  updatedAt?: unknown;
  // Local cache metadata (stripped before writing to Firestore)
  _cachedAtMs?: number;
}

export interface GpsCoordinateTag {
  latitude: number;
  longitude: number;
  accuracy: number;
  capturedAtMs: number;
}

export interface AttendanceRecord {
  recordId: string;
  userId: string;
  userName: string;
  userEmail: string;
  department: string;
  dateKey: string;
  monthKey: string;
  checkInDeviceIso: string;
  checkInDeviceLocal: string;
  checkInDeviceMs: number;
  checkInTimezone: string;
  checkInLat: number;
  checkInLng: number;
  checkInAccuracy: number;
  checkInNote: string;
  checkInOfflineQueued: boolean;
  hasCheckedOut: boolean;
  checkOutDeviceIso?: string;
  checkOutDeviceLocal?: string;
  checkOutDeviceMs?: number;
  checkOutTimezone?: string;
  checkOutLat?: number;
  checkOutLng?: number;
  checkOutAccuracy?: number;
  checkOutNote?: string;
  checkOutOfflineQueued?: boolean;
  workDurationMinutes: number;
  status: AttendanceStatus;
  lockedByDevice: boolean;
  adminNote?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
  // Client-side sync state flag (stripped before Firestore write)
  _pendingSync?: boolean;
}

export interface AttendanceSettings {
  organizationName: string;
  defaultWorkStart: string;
  defaultWorkEnd: string;
  lateToleranceMinutes: number;
  requireGpsLock: boolean;
  maxGpsAccuracyMeters: number;
  updatedBy: string;
  updatedAt?: unknown;
}

export interface OfflineSyncItem {
  id: string;
  type: 'check_in' | 'check_out';
  recordId: string;
  userId: string;
  dateKey: string;
  monthKey: string;
  queuedAtMs: number;
  payload: Partial<AttendanceRecord>;
  retryCount: number;
  lastError?: string;
}

export interface QuotaStats {
  firestoreReads: number;
  firestoreWrites: number;
  localCacheHits: number;
  lastServerFetchAt: number | null;
}
