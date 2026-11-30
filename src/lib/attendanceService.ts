import { type User as FirebaseUser } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  ADMIN_EMAIL,
  BLUEPRINT_CONSTRAINTS,
  type AttendanceRecord,
  type AttendanceSettings,
  type AttendanceStatus,
  type GpsCoordinateTag,
  type OfflineSyncItem,
  type UserProfile,
} from '../types/attendance';
import { db, handleFirestoreError, OperationType } from './firebase';
import {
  enqueueOfflineItem,
  getCachedAdminMonthAttendance,
  getCachedAllUsers,
  getCachedProfile,
  getCachedSettings,
  getCachedUserMonthAttendance,
  getOfflineQueue,
  recordCacheHit,
  recordFirestoreRead,
  recordFirestoreWrite,
  setCachedAdminMonthAttendance,
  setCachedAllUsers,
  setCachedProfile,
  setCachedSettings,
  setCachedUserMonthAttendance,
  setOfflineQueue,
  upsertCachedAdminAttendanceRecord,
  upsertCachedUserAttendanceRecord,
} from './cacheManager';

// --- Time & Formatting Helpers (Device-Locked) ---
export function getDeviceTimeSnapshot(now = new Date()): {
  dateKey: string;
  monthKey: string;
  localTime: string;
  iso: string;
  ms: number;
  timezone: string;
} {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  const ss = String(now.getSeconds()).padStart(2, '0');

  let tz = 'Local';
  try {
    tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Local';
  } catch {
    tz = 'Local';
  }

  return {
    dateKey: `${y}-${m}-${d}`,
    monthKey: `${y}-${m}`,
    localTime: `${hh}:${mm}:${ss}`,
    iso: now.toISOString(),
    ms: now.getTime(),
    timezone: tz.slice(0, 60),
  };
}

export function clampStr(val: string, maxLen: number): string {
  return val.trim().slice(0, maxLen);
}

export function parseTimeToMinutes(hhmm: string): number {
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (Number.isNaN(h) || Number.isNaN(m)) return 8 * 60;
  return h * 60 + m;
}

export function computeCheckInStatus(
  localTimeHHMMSS: string,
  workStartHHMM: string,
  lateToleranceMinutes: number
): AttendanceStatus {
  const [hh, mm] = localTimeHHMMSS.split(':').map(Number);
  const actualMins = hh * 60 + mm;
  const startMins = parseTimeToMinutes(workStartHHMM) + lateToleranceMinutes;
  return actualMins > startMins ? 'terlambat' : 'hadir';
}

export function formatDuration(minutes: number): string {
  if (!minutes || minutes <= 0) return '0j 0m';
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${h}j ${m}m`;
}

// --- Settings Fetch (Cache-First) ---
export const DEFAULT_SETTINGS: AttendanceSettings = {
  organizationName: 'PT Sinar Cakra Buana',
  defaultWorkStart: '08:00',
  defaultWorkEnd: '17:00',
  lateToleranceMinutes: 15,
  requireGpsLock: true,
  maxGpsAccuracyMeters: 500,
  updatedBy: ADMIN_EMAIL,
};

export async function getAttendanceSettings(forceServer = false): Promise<AttendanceSettings> {
  if (!forceServer) {
    const cached = getCachedSettings();
    if (cached) {
      recordCacheHit(1);
      return cached;
    }
  }

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    const stale = getCachedSettings(true);
    return stale || DEFAULT_SETTINGS;
  }

  try {
    const ref = doc(db, 'settings', 'attendance');
    const snap = await getDoc(ref);
    recordFirestoreRead(1);
    if (snap.exists()) {
      const data = snap.data() as AttendanceSettings;
      setCachedSettings(data);
      return data;
    }
    setCachedSettings(DEFAULT_SETTINGS);
    return DEFAULT_SETTINGS;
  } catch (err) {
    const stale = getCachedSettings(true);
    if (stale) return stale;
    // Non-admin might fail if doc doesn't exist yet; fallback safely
    console.warn('Settings fallback used:', err);
    return DEFAULT_SETTINGS;
  }
}

export async function saveAttendanceSettings(
  settings: AttendanceSettings,
  actorEmail: string
): Promise<AttendanceSettings> {
  const clean: AttendanceSettings = {
    organizationName: clampStr(settings.organizationName || 'Organisasi', BLUEPRINT_CONSTRAINTS.ORG_NAME_MAX),
    defaultWorkStart: BLUEPRINT_CONSTRAINTS.TIME_PATTERN.test(settings.defaultWorkStart)
      ? settings.defaultWorkStart
      : '08:00',
    defaultWorkEnd: BLUEPRINT_CONSTRAINTS.TIME_PATTERN.test(settings.defaultWorkEnd)
      ? settings.defaultWorkEnd
      : '17:00',
    lateToleranceMinutes: Math.max(0, Math.min(120, Math.round(settings.lateToleranceMinutes))),
    requireGpsLock: Boolean(settings.requireGpsLock),
    maxGpsAccuracyMeters: Math.max(10, Math.min(5000, Math.round(settings.maxGpsAccuracyMeters))),
    updatedBy: clampStr(actorEmail, BLUEPRINT_CONSTRAINTS.EMAIL_MAX),
  };

  try {
    await setDoc(doc(db, 'settings', 'attendance'), {
      ...clean,
      updatedAt: serverTimestamp(),
    });
    recordFirestoreWrite(1);
    setCachedSettings(clean);
    return clean;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'settings/attendance');
  }
}

// --- User Profile (Cache-First + Auto-Provision) ---
export async function getOrCreateUserProfile(
  fbUser: FirebaseUser,
  forceServer = false
): Promise<UserProfile> {
  if (!forceServer) {
    const cached = getCachedProfile(fbUser.uid);
    if (cached) {
      recordCacheHit(1);
      return cached;
    }
  }

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    const stale = getCachedProfile(fbUser.uid, true);
    if (stale) return stale;
  }

  const userPath = `users/${fbUser.uid}`;
  const userRef = doc(db, 'users', fbUser.uid);
  try {
    const snap = await getDoc(userRef);
    recordFirestoreRead(1);
    if (snap.exists()) {
      const profile = snap.data() as UserProfile;
      setCachedProfile(fbUser.uid, profile);
      return profile;
    }
  } catch (err) {
    const stale = getCachedProfile(fbUser.uid, true);
    if (stale) return stale;
    handleFirestoreError(err, OperationType.GET, userPath);
  }

  // First time login -> create profile
  const isDefaultAdmin = fbUser.email?.toLowerCase() === ADMIN_EMAIL && fbUser.emailVerified;
  const newProfile: UserProfile = {
    uid: fbUser.uid,
    email: clampStr(fbUser.email || '', BLUEPRINT_CONSTRAINTS.EMAIL_MAX),
    displayName: clampStr(
      fbUser.displayName || fbUser.email?.split('@')[0] || 'Karyawan',
      BLUEPRINT_CONSTRAINTS.NAME_MAX
    ),
    photoURL: fbUser.photoURL ? clampStr(fbUser.photoURL, BLUEPRINT_CONSTRAINTS.PHOTO_URL_MAX) : '',
    employeeId: '',
    department: isDefaultAdmin ? 'HR & Manajemen' : 'Umum',
    position: isDefaultAdmin ? 'Administrator Kehadiran' : 'Staf',
    workStartTime: '08:00',
    workEndTime: '17:00',
    role: isDefaultAdmin ? 'admin' : 'user',
    status: 'active',
  };

  try {
    await setDoc(userRef, {
      ...newProfile,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    recordFirestoreWrite(1);
    setCachedProfile(fbUser.uid, newProfile);
    return newProfile;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, userPath);
  }
}

export async function updateOwnProfile(
  uid: string,
  updates: Pick<UserProfile, 'displayName' | 'employeeId' | 'department' | 'position'>,
  currentProfile: UserProfile
): Promise<UserProfile> {
  const cleanUpdates = {
    displayName: clampStr(updates.displayName || currentProfile.displayName, BLUEPRINT_CONSTRAINTS.NAME_MAX),
    employeeId: clampStr(updates.employeeId || '', BLUEPRINT_CONSTRAINTS.EMPLOYEE_ID_MAX),
    department: clampStr(updates.department || '', BLUEPRINT_CONSTRAINTS.DEPARTMENT_MAX),
    position: clampStr(updates.position || '', BLUEPRINT_CONSTRAINTS.POSITION_MAX),
    photoURL: currentProfile.photoURL || '',
  };

  const userPath = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      ...cleanUpdates,
      updatedAt: serverTimestamp(),
    });
    recordFirestoreWrite(1);
    const merged: UserProfile = { ...currentProfile, ...cleanUpdates };
    setCachedProfile(uid, merged);
    return merged;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, userPath);
  }
}

export async function adminUpdateUserProfile(
  targetUser: UserProfile,
  updates: Partial<
    Pick<
      UserProfile,
      'displayName' | 'employeeId' | 'department' | 'position' | 'workStartTime' | 'workEndTime' | 'role' | 'status'
    >
  >
): Promise<UserProfile> {
  const cleanUpdates = {
    displayName: clampStr(updates.displayName ?? targetUser.displayName, BLUEPRINT_CONSTRAINTS.NAME_MAX),
    employeeId: clampStr(updates.employeeId ?? targetUser.employeeId, BLUEPRINT_CONSTRAINTS.EMPLOYEE_ID_MAX),
    department: clampStr(updates.department ?? targetUser.department, BLUEPRINT_CONSTRAINTS.DEPARTMENT_MAX),
    position: clampStr(updates.position ?? targetUser.position, BLUEPRINT_CONSTRAINTS.POSITION_MAX),
    workStartTime: BLUEPRINT_CONSTRAINTS.TIME_PATTERN.test(updates.workStartTime || '')
      ? (updates.workStartTime as string)
      : targetUser.workStartTime,
    workEndTime: BLUEPRINT_CONSTRAINTS.TIME_PATTERN.test(updates.workEndTime || '')
      ? (updates.workEndTime as string)
      : targetUser.workEndTime,
    role: updates.role ?? targetUser.role,
    status: updates.status ?? targetUser.status,
    photoURL: targetUser.photoURL || '',
  };

  const userPath = `users/${targetUser.uid}`;
  try {
    await updateDoc(doc(db, 'users', targetUser.uid), {
      ...cleanUpdates,
      updatedAt: serverTimestamp(),
    });
    recordFirestoreWrite(1);
    const merged: UserProfile = { ...targetUser, ...cleanUpdates };
    // Update admin cache if present
    const allUsers = getCachedAllUsers(true);
    if (allUsers) {
      setCachedAllUsers(allUsers.map((u) => (u.uid === merged.uid ? merged : u)));
    }
    return merged;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, userPath);
  }
}

// --- Monthly User Attendance (Cache-First + Offline Overlay) ---
function mergeWithOfflineQueue(
  records: AttendanceRecord[],
  uid: string,
  monthKey: string
): AttendanceRecord[] {
  const queue = getOfflineQueue().filter(
    (item) => item.userId === uid && item.monthKey === monthKey
  );
  if (queue.length === 0) return records;

  const map = new Map<string, AttendanceRecord>();
  records.forEach((r) => map.set(r.recordId, { ...r }));

  for (const item of queue) {
    const existing = map.get(item.recordId);
    if (item.type === 'check_in') {
      map.set(item.recordId, {
        ...(item.payload as AttendanceRecord),
        _pendingSync: true,
      });
    } else if (item.type === 'check_out' && existing) {
      map.set(item.recordId, {
        ...existing,
        ...(item.payload as Partial<AttendanceRecord>),
        _pendingSync: true,
      });
    }
  }

  return Array.from(map.values()).sort((a, b) => a.dateKey.localeCompare(b.dateKey));
}

export async function getUserMonthlyAttendance(
  uid: string,
  monthKey: string,
  forceServer = false
): Promise<AttendanceRecord[]> {
  if (!forceServer) {
    const cached = getCachedUserMonthAttendance(uid, monthKey);
    if (cached) {
      recordCacheHit(1);
      return mergeWithOfflineQueue(cached, uid, monthKey);
    }
  }

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    const stale = getCachedUserMonthAttendance(uid, monthKey, true) || [];
    return mergeWithOfflineQueue(stale, uid, monthKey);
  }

  const attPath = 'attendance';
  try {
    // Single-field where() avoids composite index requirements on fresh Firestore DBs
    const q = query(collection(db, attPath), where('userId', '==', uid));
    const snap = await getDocs(q);
    recordFirestoreRead(Math.max(1, snap.size));

    const allRecords: AttendanceRecord[] = snap.docs.map(
      (d) => d.data() as AttendanceRecord
    );

    // Group and cache every month found so subsequent month switches use 0 reads
    const byMonth = new Map<string, AttendanceRecord[]>();
    byMonth.set(monthKey, []);
    for (const rec of allRecords) {
      const bucket = byMonth.get(rec.monthKey) || [];
      bucket.push(rec);
      byMonth.set(rec.monthKey, bucket);
    }
    byMonth.forEach((monthRecs, mKey) => {
      setCachedUserMonthAttendance(uid, mKey, monthRecs);
    });

    const targetList = byMonth.get(monthKey) || [];
    return mergeWithOfflineQueue(targetList, uid, monthKey);
  } catch (err) {
    const stale = getCachedUserMonthAttendance(uid, monthKey, true);
    if (stale) return mergeWithOfflineQueue(stale, uid, monthKey);
    handleFirestoreError(err, OperationType.LIST, attPath);
  }
}

// --- Check-In & Check-Out (Device Time Lock + GPS + Offline Queue) ---
export async function submitCheckIn(params: {
  profile: UserProfile;
  gps: GpsCoordinateTag;
  note: string;
  settings: AttendanceSettings;
}): Promise<{ record: AttendanceRecord; queuedOffline: boolean }> {
  const { profile, gps, note, settings } = params;
  const snap = getDeviceTimeSnapshot();
  const recordId = `${profile.uid}_${snap.dateKey}`;
  const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine;
  const status = computeCheckInStatus(
    snap.localTime,
    profile.workStartTime || settings.defaultWorkStart,
    settings.lateToleranceMinutes
  );

  const baseRecord: AttendanceRecord = {
    recordId,
    userId: profile.uid,
    userName: clampStr(profile.displayName, BLUEPRINT_CONSTRAINTS.NAME_MAX),
    userEmail: clampStr(profile.email, BLUEPRINT_CONSTRAINTS.EMAIL_MAX),
    department: clampStr(profile.department || 'Umum', BLUEPRINT_CONSTRAINTS.DEPARTMENT_MAX),
    dateKey: snap.dateKey,
    monthKey: snap.monthKey,
    checkInDeviceIso: snap.iso,
    checkInDeviceLocal: snap.localTime,
    checkInDeviceMs: snap.ms,
    checkInTimezone: snap.timezone,
    checkInLat: gps.latitude,
    checkInLng: gps.longitude,
    checkInAccuracy: gps.accuracy,
    checkInNote: clampStr(note, BLUEPRINT_CONSTRAINTS.NOTE_MAX),
    checkInOfflineQueued: !isOnline,
    hasCheckedOut: false,
    workDurationMinutes: 0,
    status,
    lockedByDevice: true,
  };

  if (!isOnline) {
    enqueueOfflineItem({
      id: `in_${recordId}_${snap.ms}`,
      type: 'check_in',
      recordId,
      userId: profile.uid,
      dateKey: snap.dateKey,
      monthKey: snap.monthKey,
      queuedAtMs: snap.ms,
      payload: baseRecord,
      retryCount: 0,
    });
    const localRecord = { ...baseRecord, _pendingSync: true };
    upsertCachedUserAttendanceRecord(localRecord);
    return { record: localRecord, queuedOffline: true };
  }

  const docPath = `attendance/${recordId}`;
  try {
    await setDoc(doc(db, 'attendance', recordId), {
      ...baseRecord,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    recordFirestoreWrite(1);
    upsertCachedUserAttendanceRecord(baseRecord);
    upsertCachedAdminAttendanceRecord(baseRecord);
    return { record: baseRecord, queuedOffline: false };
  } catch (err) {
    // Fallback to offline queue if network drops mid-flight
    if (!navigator.onLine || (err instanceof Error && err.message.toLowerCase().includes('offline'))) {
      const offlinePayload = { ...baseRecord, checkInOfflineQueued: true };
      enqueueOfflineItem({
        id: `in_${recordId}_${snap.ms}`,
        type: 'check_in',
        recordId,
        userId: profile.uid,
        dateKey: snap.dateKey,
        monthKey: snap.monthKey,
        queuedAtMs: snap.ms,
        payload: offlinePayload,
        retryCount: 0,
      });
      const localRecord = { ...offlinePayload, _pendingSync: true };
      upsertCachedUserAttendanceRecord(localRecord);
      return { record: localRecord, queuedOffline: true };
    }
    handleFirestoreError(err, OperationType.CREATE, docPath);
  }
}

export async function submitCheckOut(params: {
  existingRecord: AttendanceRecord;
  gps: GpsCoordinateTag;
  note: string;
}): Promise<{ record: AttendanceRecord; queuedOffline: boolean }> {
  const { existingRecord, gps, note } = params;
  const snap = getDeviceTimeSnapshot();
  const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine;
  const durationMins = Math.max(
    0,
    Math.min(1440, Math.round((snap.ms - existingRecord.checkInDeviceMs) / 60000))
  );

  const checkOutFields: Partial<AttendanceRecord> = {
    hasCheckedOut: true,
    checkOutDeviceIso: snap.iso,
    checkOutDeviceLocal: snap.localTime,
    checkOutDeviceMs: snap.ms,
    checkOutTimezone: snap.timezone,
    checkOutLat: gps.latitude,
    checkOutLng: gps.longitude,
    checkOutAccuracy: gps.accuracy,
    checkOutNote: clampStr(note, BLUEPRINT_CONSTRAINTS.NOTE_MAX),
    checkOutOfflineQueued: !isOnline,
    workDurationMinutes: durationMins,
    status: existingRecord.status === 'terlambat' ? 'terlambat' : 'selesai',
  };

  const mergedRecord: AttendanceRecord = {
    ...existingRecord,
    ...checkOutFields,
    _pendingSync: !isOnline,
  };

  if (!isOnline) {
    enqueueOfflineItem({
      id: `out_${existingRecord.recordId}_${snap.ms}`,
      type: 'check_out',
      recordId: existingRecord.recordId,
      userId: existingRecord.userId,
      dateKey: existingRecord.dateKey,
      monthKey: existingRecord.monthKey,
      queuedAtMs: snap.ms,
      payload: checkOutFields,
      retryCount: 0,
    });
    upsertCachedUserAttendanceRecord(mergedRecord);
    return { record: mergedRecord, queuedOffline: true };
  }

  const docPath = `attendance/${existingRecord.recordId}`;
  try {
    await updateDoc(doc(db, 'attendance', existingRecord.recordId), {
      ...checkOutFields,
      updatedAt: serverTimestamp(),
    });
    recordFirestoreWrite(1);
    const cleanSynced: AttendanceRecord = { ...mergedRecord, _pendingSync: false };
    upsertCachedUserAttendanceRecord(cleanSynced);
    upsertCachedAdminAttendanceRecord(cleanSynced);
    return { record: cleanSynced, queuedOffline: false };
  } catch (err) {
    if (!navigator.onLine || (err instanceof Error && err.message.toLowerCase().includes('offline'))) {
      const offlineFields = { ...checkOutFields, checkOutOfflineQueued: true };
      enqueueOfflineItem({
        id: `out_${existingRecord.recordId}_${snap.ms}`,
        type: 'check_out',
        recordId: existingRecord.recordId,
        userId: existingRecord.userId,
        dateKey: existingRecord.dateKey,
        monthKey: existingRecord.monthKey,
        queuedAtMs: snap.ms,
        payload: offlineFields,
        retryCount: 0,
      });
      const localRecord = { ...existingRecord, ...offlineFields, _pendingSync: true };
      upsertCachedUserAttendanceRecord(localRecord);
      return { record: localRecord, queuedOffline: true };
    }
    handleFirestoreError(err, OperationType.UPDATE, docPath);
  }
}

// --- Offline Queue Synchronization ---
export async function syncOfflineQueue(): Promise<{
  syncedCount: number;
  remainingCount: number;
  errors: string[];
}> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    const q = getOfflineQueue();
    return { syncedCount: 0, remainingCount: q.length, errors: ['Perangkat masih offline.'] };
  }

  const queue = getOfflineQueue();
  if (queue.length === 0) {
    return { syncedCount: 0, remainingCount: 0, errors: [] };
  }

  let syncedCount = 0;
  const remaining: OfflineSyncItem[] = [];
  const errors: string[] = [];

  for (const item of queue) {
    try {
      const ref = doc(db, 'attendance', item.recordId);
      if (item.type === 'check_in') {
        const cleanPayload = { ...item.payload };
        delete cleanPayload._pendingSync;
        await setDoc(ref, {
          ...cleanPayload,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        recordFirestoreWrite(1);
        upsertCachedUserAttendanceRecord(cleanPayload as AttendanceRecord);
        upsertCachedAdminAttendanceRecord(cleanPayload as AttendanceRecord);
      } else {
        const cleanFields = { ...item.payload };
        delete cleanFields._pendingSync;
        await updateDoc(ref, {
          ...cleanFields,
          updatedAt: serverTimestamp(),
        });
        recordFirestoreWrite(1);
        const cachedMonth = getCachedUserMonthAttendance(item.userId, item.monthKey, true) || [];
        const target = cachedMonth.find((r) => r.recordId === item.recordId);
        if (target) {
          const updated = { ...target, ...cleanFields, _pendingSync: false };
          upsertCachedUserAttendanceRecord(updated);
          upsertCachedAdminAttendanceRecord(updated);
        }
      }
      syncedCount += 1;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      errors.push(`${item.dateKey} (${item.type}): ${msg}`);
      remaining.push({
        ...item,
        retryCount: item.retryCount + 1,
        lastError: msg,
      });
    }
  }

  setOfflineQueue(remaining);
  return {
    syncedCount,
    remainingCount: remaining.length,
    errors,
  };
}

// --- Admin Queries (Month-Scoped & Cached) ---
export async function adminGetAllUsers(forceServer = false): Promise<UserProfile[]> {
  if (!forceServer) {
    const cached = getCachedAllUsers();
    if (cached) {
      recordCacheHit(1);
      return cached;
    }
  }

  const path = 'users';
  try {
    const snap = await getDocs(collection(db, path));
    recordFirestoreRead(Math.max(1, snap.size));
    const list = snap.docs
      .map((d) => d.data() as UserProfile)
      .sort((a, b) => a.displayName.localeCompare(b.displayName));
    setCachedAllUsers(list);
    return list;
  } catch (err) {
    const stale = getCachedAllUsers(true);
    if (stale) return stale;
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function adminGetMonthlyAttendance(
  monthKey: string,
  forceServer = false
): Promise<AttendanceRecord[]> {
  if (!forceServer) {
    const cached = getCachedAdminMonthAttendance(monthKey);
    if (cached) {
      recordCacheHit(1);
      return cached;
    }
  }

  const path = 'attendance';
  try {
    const q = query(collection(db, path), where('monthKey', '==', monthKey));
    const snap = await getDocs(q);
    recordFirestoreRead(Math.max(1, snap.size));
    const list = snap.docs
      .map((d) => d.data() as AttendanceRecord)
      .sort((a, b) => b.dateKey.localeCompare(a.dateKey) || a.userName.localeCompare(b.userName));
    setCachedAdminMonthAttendance(monthKey, list);
    return list;
  } catch (err) {
    const stale = getCachedAdminMonthAttendance(monthKey, true);
    if (stale) return stale;
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function adminUpdateAttendanceRecord(
  record: AttendanceRecord,
  updates: { status: AttendanceStatus; adminNote: string }
): Promise<AttendanceRecord> {
  const cleanNote = clampStr(updates.adminNote, BLUEPRINT_CONSTRAINTS.NOTE_MAX);
  const path = `attendance/${record.recordId}`;
  try {
    await updateDoc(doc(db, 'attendance', record.recordId), {
      status: updates.status,
      adminNote: cleanNote,
      updatedAt: serverTimestamp(),
    });
    recordFirestoreWrite(1);
    const updated: AttendanceRecord = {
      ...record,
      status: updates.status,
      adminNote: cleanNote,
    };
    upsertCachedAdminAttendanceRecord(updated);
    upsertCachedUserAttendanceRecord(updated);
    return updated;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}
