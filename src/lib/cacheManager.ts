import type {
  AttendanceRecord,
  AttendanceSettings,
  OfflineSyncItem,
  QuotaStats,
  UserProfile,
} from '../types/attendance';

const PREFIX = 'hadirku_v1';
const PROFILE_TTL_MS = 30 * 60 * 1000; // 30 minutes local cache TTL
const MONTH_TTL_MS = 10 * 60 * 1000; // 10 minutes for current month, longer for past months
const PAST_MONTH_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours for completed past months
const SETTINGS_TTL_MS = 60 * 60 * 1000; // 1 hour

interface CacheEnvelope<T> {
  data: T;
  cachedAtMs: number;
}

function readStorage<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function writeStorage<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (err) {
    console.warn('LocalStorage quota warning:', err);
  }
}

// --- Session Quota & Cache Telemetry (Real Counts) ---
let sessionStats: QuotaStats = {
  firestoreReads: 0,
  firestoreWrites: 0,
  localCacheHits: 0,
  lastServerFetchAt: null,
};

const statsListeners = new Set<(stats: QuotaStats) => void>();

export function subscribeQuotaStats(listener: (stats: QuotaStats) => void): () => void {
  statsListeners.add(listener);
  listener({ ...sessionStats });
  return () => statsListeners.delete(listener);
}

function emitStats(): void {
  const snapshot = { ...sessionStats };
  statsListeners.forEach((fn) => fn(snapshot));
}

export function recordFirestoreRead(count = 1): void {
  sessionStats = {
    ...sessionStats,
    firestoreReads: sessionStats.firestoreReads + count,
    lastServerFetchAt: Date.now(),
  };
  emitStats();
}

export function recordFirestoreWrite(count = 1): void {
  sessionStats = {
    ...sessionStats,
    firestoreWrites: sessionStats.firestoreWrites + count,
  };
  emitStats();
}

export function recordCacheHit(count = 1): void {
  sessionStats = {
    ...sessionStats,
    localCacheHits: sessionStats.localCacheHits + count,
  };
  emitStats();
}

// --- Profile Cache ---
export function getCachedProfile(uid: string, ignoreTtl = false): UserProfile | null {
  const env = readStorage<CacheEnvelope<UserProfile>>(`${PREFIX}_profile_${uid}`);
  if (!env) return null;
  if (!ignoreTtl && Date.now() - env.cachedAtMs > PROFILE_TTL_MS) return null;
  return env.data;
}

export function setCachedProfile(uid: string, profile: UserProfile): void {
  writeStorage<CacheEnvelope<UserProfile>>(`${PREFIX}_profile_${uid}`, {
    data: profile,
    cachedAtMs: Date.now(),
  });
}

// --- Settings Cache ---
export function getCachedSettings(ignoreTtl = false): AttendanceSettings | null {
  const env = readStorage<CacheEnvelope<AttendanceSettings>>(`${PREFIX}_settings`);
  if (!env) return null;
  if (!ignoreTtl && Date.now() - env.cachedAtMs > SETTINGS_TTL_MS) return null;
  return env.data;
}

export function setCachedSettings(settings: AttendanceSettings): void {
  writeStorage<CacheEnvelope<AttendanceSettings>>(`${PREFIX}_settings`, {
    data: settings,
    cachedAtMs: Date.now(),
  });
}

// --- Monthly Attendance Cache (per user + monthKey) ---
export function getCurrentMonthKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function getCachedUserMonthAttendance(
  uid: string,
  monthKey: string,
  ignoreTtl = false
): AttendanceRecord[] | null {
  const env = readStorage<CacheEnvelope<AttendanceRecord[]>>(
    `${PREFIX}_att_${uid}_${monthKey}`
  );
  if (!env) return null;
  const isCurrent = monthKey === getCurrentMonthKey();
  const ttl = isCurrent ? MONTH_TTL_MS : PAST_MONTH_TTL_MS;
  if (!ignoreTtl && Date.now() - env.cachedAtMs > ttl) return null;
  return env.data;
}

export function setCachedUserMonthAttendance(
  uid: string,
  monthKey: string,
  records: AttendanceRecord[]
): void {
  const sorted = [...records].sort((a, b) => a.dateKey.localeCompare(b.dateKey));
  writeStorage<CacheEnvelope<AttendanceRecord[]>>(`${PREFIX}_att_${uid}_${monthKey}`, {
    data: sorted,
    cachedAtMs: Date.now(),
  });
}

export function upsertCachedUserAttendanceRecord(record: AttendanceRecord): void {
  const existing =
    getCachedUserMonthAttendance(record.userId, record.monthKey, true) || [];
  const idx = existing.findIndex((r) => r.recordId === record.recordId);
  if (idx >= 0) {
    existing[idx] = record;
  } else {
    existing.push(record);
  }
  setCachedUserMonthAttendance(record.userId, record.monthKey, existing);
}

// --- Admin All-Users & All-Attendance Cache ---
export function getCachedAllUsers(ignoreTtl = false): UserProfile[] | null {
  const env = readStorage<CacheEnvelope<UserProfile[]>>(`${PREFIX}_admin_users`);
  if (!env) return null;
  if (!ignoreTtl && Date.now() - env.cachedAtMs > PROFILE_TTL_MS) return null;
  return env.data;
}

export function setCachedAllUsers(users: UserProfile[]): void {
  writeStorage<CacheEnvelope<UserProfile[]>>(`${PREFIX}_admin_users`, {
    data: users,
    cachedAtMs: Date.now(),
  });
}

export function getCachedAdminMonthAttendance(
  monthKey: string,
  ignoreTtl = false
): AttendanceRecord[] | null {
  const env = readStorage<CacheEnvelope<AttendanceRecord[]>>(
    `${PREFIX}_admin_att_${monthKey}`
  );
  if (!env) return null;
  const isCurrent = monthKey === getCurrentMonthKey();
  const ttl = isCurrent ? MONTH_TTL_MS : PAST_MONTH_TTL_MS;
  if (!ignoreTtl && Date.now() - env.cachedAtMs > ttl) return null;
  return env.data;
}

export function setCachedAdminMonthAttendance(
  monthKey: string,
  records: AttendanceRecord[]
): void {
  writeStorage<CacheEnvelope<AttendanceRecord[]>>(`${PREFIX}_admin_att_${monthKey}`, {
    data: records,
    cachedAtMs: Date.now(),
  });
}

export function upsertCachedAdminAttendanceRecord(record: AttendanceRecord): void {
  const existing = getCachedAdminMonthAttendance(record.monthKey, true);
  if (!existing) return;
  const idx = existing.findIndex((r) => r.recordId === record.recordId);
  if (idx >= 0) {
    existing[idx] = record;
  } else {
    existing.push(record);
  }
  setCachedAdminMonthAttendance(record.monthKey, existing);
}

// --- Offline Sync Queue (FIFO) ---
const QUEUE_KEY = `${PREFIX}_offline_queue`;

export function getOfflineQueue(): OfflineSyncItem[] {
  return readStorage<OfflineSyncItem[]>(QUEUE_KEY) || [];
}

export function setOfflineQueue(items: OfflineSyncItem[]): void {
  writeStorage<OfflineSyncItem[]>(QUEUE_KEY, items);
}

export function enqueueOfflineItem(item: OfflineSyncItem): OfflineSyncItem[] {
  const queue = getOfflineQueue();
  queue.push(item);
  setOfflineQueue(queue);
  return queue;
}

export function clearUserCaches(uid: string): void {
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(PREFIX) && (k.includes(uid) || k.includes('_admin_'))) {
        keysToRemove.push(k);
      }
    }
    keysToRemove.forEach((k) => localStorage.removeItem(k));
  } catch {
    // ignore
  }
}
