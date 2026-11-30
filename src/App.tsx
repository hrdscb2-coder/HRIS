import { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  FileText,
  LayoutDashboard,
  LogOut,
  RefreshCw,
  ShieldCheck,
  UserCog,
  Users,
  Wifi,
  WifiOff,
} from 'lucide-react';
import {
  ADMIN_EMAIL,
  type AttendanceRecord,
  type AttendanceSettings,
  type OfflineSyncItem,
  type QuotaStats,
  type UserProfile,
} from './types/attendance';
import { auth, googleProvider } from './lib/firebase';
import {
  clearUserCaches,
  getCurrentMonthKey,
  getOfflineQueue,
  subscribeQuotaStats,
} from './lib/cacheManager';
import {
  adminGetAllUsers,
  DEFAULT_SETTINGS,
  formatDuration,
  getAttendanceSettings,
  getDeviceTimeSnapshot,
  getOrCreateUserProfile,
  getUserMonthlyAttendance,
  syncOfflineQueue,
} from './lib/attendanceService';
import { formatMonthLabel } from './lib/pdfReportService';
import { AttendanceClockPanel } from './components/AttendanceClockPanel';
import { DailyRecapChart } from './components/DailyRecapChart';
import { MonthlyHistoryAndPdf } from './components/MonthlyHistoryAndPdf';
import { AccountManagementView } from './components/AccountManagementView';
import { AdminControlCenter } from './components/AdminControlCenter';
import { LoginScreen } from './components/LoginScreen';

type ActiveWindow =
  | 'dashboard'
  | 'history_pdf'
  | 'account'
  | 'admin_attendance'
  | 'admin_accounts';

export default function App() {
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [settings, setSettings] = useState<AttendanceSettings>(DEFAULT_SETTINGS);
  const [monthKey, setMonthKey] = useState<string>(() => getCurrentMonthKey());
  const [records, setRecords] = useState<AttendanceRecord[]>([]);
  const [loadingData, setLoadingData] = useState(false);

  const [activeWindow, setActiveWindow] = useState<ActiveWindow>('dashboard');
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine
  );
  const [offlineQueue, setOfflineQueue] = useState<OfflineSyncItem[]>(() =>
    getOfflineQueue()
  );
  const [syncing, setSyncing] = useState(false);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [dataError, setDataError] = useState<string | null>(null);
  const [quotaStats, setQuotaStats] = useState<QuotaStats>({
    firestoreReads: 0,
    firestoreWrites: 0,
    localCacheHits: 0,
    lastServerFetchAt: null,
  });

  // Admin cross-window employee inspection
  const [allUsers, setAllUsers] = useState<UserProfile[]>([]);
  const [inspectedUser, setInspectedUser] = useState<UserProfile | null>(null);

  const isAdmin = Boolean(
    profile &&
      ((authUser?.email?.toLowerCase() === ADMIN_EMAIL && authUser.emailVerified) ||
        profile.role === 'admin')
  );

  // Subscribe to session quota stats
  useEffect(() => {
    return subscribeQuotaStats(setQuotaStats);
  }, []);

  // Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setAuthUser(user);
      if (!user) {
        setProfile(null);
        setRecords([]);
        setInspectedUser(null);
        setDataError(null);
        setAuthReady(true);
        return;
      }

      try {
        setLoginError(null);
        const [prof, cfg] = await Promise.all([
          getOrCreateUserProfile(user, false),
          getAttendanceSettings(false),
        ]);
        setProfile(prof);
        setSettings(cfg);
      } catch (err) {
        console.error('Initialization error:', err);
        setLoginError(
          err instanceof Error
            ? err.message
            : 'Gagal memuat profil akun dari Firestore.'
        );
      } finally {
        setAuthReady(true);
      }
    });
    return () => unsub();
  }, []);

  const targetProfile = inspectedUser || profile;

  const loadMonthData = useCallback(
    async (uid: string, targetMonth: string, forceServer = false) => {
      setLoadingData(true);
      setDataError(null);
      try {
        const data = await getUserMonthlyAttendance(uid, targetMonth, forceServer);
        setRecords(data);
        setOfflineQueue(getOfflineQueue());
      } catch (err) {
        console.error('Load monthly attendance error:', err);
        setDataError(
          err instanceof Error
            ? err.message
            : 'Gagal memuat data kehadiran bulanan.'
        );
      } finally {
        setLoadingData(false);
      }
    },
    []
  );

  useEffect(() => {
    if (targetProfile) {
      void loadMonthData(targetProfile.uid, monthKey, false);
    }
  }, [targetProfile, monthKey, loadMonthData]);

  // Preload user directory when Admin is active (cached)
  useEffect(() => {
    if (isAdmin) {
      void adminGetAllUsers(false).then(setAllUsers).catch(() => undefined);
    }
  }, [isAdmin]);

  const handleSyncQueue = useCallback(async () => {
    if (!navigator.onLine) return;
    const current = getOfflineQueue();
    if (current.length === 0) return;

    setSyncing(true);
    try {
      const result = await syncOfflineQueue();
      setOfflineQueue(getOfflineQueue());
      if (result.syncedCount > 0) {
        setSyncNotice(
          `${result.syncedCount} data presensi offline berhasil disinkronkan ke Firestore.`
        );
        if (targetProfile) {
          await loadMonthData(targetProfile.uid, monthKey, true);
        }
      } else if (result.errors.length > 0) {
        setDataError(result.errors[0]);
      }
    } catch (err) {
      setDataError(
        err instanceof Error ? err.message : 'Gagal menyinkronkan antrean offline.'
      );
    } finally {
      setSyncing(false);
    }
  }, [loadMonthData, monthKey, targetProfile]);

  // Network online/offline listeners + auto-sync when online returns
  useEffect(() => {
    const onOnline = () => {
      setIsOnline(true);
      void handleSyncQueue();
    };
    const onOffline = () => {
      setIsOnline(false);
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [handleSyncQueue]);

  // Trigger sync on startup if online and queue has items
  useEffect(() => {
    if (authReady && authUser && isOnline && offlineQueue.length > 0) {
      void handleSyncQueue();
    }
  }, [authReady, authUser, isOnline, offlineQueue.length, handleSyncQueue]);

  const handleGoogleLogin = async () => {
    setLoginLoading(true);
    setLoginError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal masuk dengan Google.';
      setLoginError(msg);
    } finally {
      setLoginLoading(false);
    }
  };

  const handleSignOut = async () => {
    if (profile) {
      clearUserCaches(profile.uid);
    }
    await signOut(auth);
    setActiveWindow('dashboard');
    setInspectedUser(null);
  };

  const todayDateKey = getDeviceTimeSnapshot().dateKey;
  const todayRecord = useMemo(() => {
    if (!profile || inspectedUser) return null;
    return records.find((r) => r.dateKey === todayDateKey) || null;
  }, [records, todayDateKey, profile, inspectedUser]);

  // Monthly KPIs
  const kpis = useMemo(() => {
    const total = records.length;
    const onTime = records.filter(
      (r) => r.status === 'hadir' || r.status === 'selesai'
    ).length;
    const late = records.filter((r) => r.status === 'terlambat').length;
    const finished = records.filter((r) => r.hasCheckedOut && r.workDurationMinutes > 0);
    const avgMins =
      finished.length > 0
        ? Math.round(
            finished.reduce((sum, r) => sum + r.workDurationMinutes, 0) / finished.length
          )
        : 0;
    return { total, onTime, late, avgMins };
  }, [records]);

  const handleAttendanceUpdated = (updated: AttendanceRecord) => {
    setRecords((prev) => {
      const idx = prev.findIndex((r) => r.recordId === updated.recordId);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = updated;
        return next;
      }
      return [...prev, updated].sort((a, b) => a.dateKey.localeCompare(b.dateKey));
    });
    setOfflineQueue(getOfflineQueue());
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="text-sm text-slate-600">Memuat sesi HadirKu...</div>
      </div>
    );
  }

  if (!authUser || !profile) {
    return (
      <LoginScreen
        onGoogleLogin={handleGoogleLogin}
        loading={loginLoading}
        error={loginError}
      />
    );
  }

  const navItems: { id: ActiveWindow; label: string; icon: typeof LayoutDashboard; adminOnly?: boolean }[] = [
    { id: 'dashboard', label: 'Dashboard & Presensi', icon: LayoutDashboard },
    { id: 'history_pdf', label: 'Riwayat & PDF', icon: FileText },
    { id: 'account', label: 'Kelola Akun', icon: UserCog },
    { id: 'admin_attendance', label: 'Semua Kehadiran', icon: ShieldCheck, adminOnly: true },
    { id: 'admin_accounts', label: 'Akun & Pengaturan', icon: Users, adminOnly: true },
  ];

  const visibleNav = navItems.filter((item) => !item.adminOnly || isAdmin);

  const windowTitleMap: Record<ActiveWindow, string> = {
    dashboard: 'Dashboard & Presensi',
    history_pdf: 'Riwayat & Laporan PDF',
    account: 'Kelola Akun & Cache',
    admin_attendance: 'Admin / Semua Kehadiran',
    admin_accounts: 'Admin / Akun & Pengaturan',
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col lg:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col bg-white border-r border-slate-200 shrink-0">
        <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200">
          <span className="text-lg font-bold tracking-tight text-slate-900 font-display whitespace-nowrap">
            HadirKu
          </span>
          <span className="text-[11px] font-mono text-slate-500 whitespace-nowrap">
            {isAdmin ? 'Admin' : 'Karyawan'}
          </span>
        </div>

        <nav className="flex-1 p-3 space-y-1">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            const active = activeWindow === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveWindow(item.id)}
                className={`w-full flex items-center gap-2.5 px-3 py-2.5 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 space-y-2.5 text-xs">
          <div className="min-w-0">
            <div className="font-medium text-slate-900 truncate">{profile.displayName}</div>
            <div className="text-[11px] text-slate-500 truncate">{profile.email}</div>
          </div>
          <div className="flex items-center justify-between text-[11px] text-slate-500 pt-1">
            <span>Cache Hit: <strong className="font-mono text-slate-800">{quotaStats.localCacheHits}</strong></span>
            <span>Baca DB: <strong className="font-mono text-slate-800">{quotaStats.firestoreReads}</strong></span>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="h-16 bg-white border-b border-slate-200 px-4 lg:px-8 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <span className="lg:hidden text-base font-bold text-slate-900 font-display whitespace-nowrap">
              HadirKu
            </span>
            <span className="hidden lg:inline text-sm font-medium text-slate-800 truncate">
              {windowTitleMap[activeWindow]}
            </span>
            {inspectedUser && (activeWindow === 'dashboard' || activeWindow === 'history_pdf') && (
              <span className="text-xs text-blue-700 font-medium truncate">
                · Inspeksi: {inspectedUser.displayName}
              </span>
            )}
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <span
              className={`inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap ${
                isOnline ? 'text-emerald-700' : 'text-amber-700'
              }`}
            >
              {isOnline ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">{isOnline ? 'Online' : 'Offline'}</span>
            </span>

            {offlineQueue.length > 0 && (
              <button
                type="button"
                onClick={() => void handleSyncQueue()}
                disabled={!isOnline || syncing}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-lg hover:bg-amber-100 disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
              >
                <RefreshCw className={`w-3 h-3 ${syncing ? 'animate-spin' : ''}`} />
                <span className="tabular-nums">Sinkron ({offlineQueue.length})</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => void handleSignOut()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Keluar</span>
            </button>
          </div>
        </header>

        {/* Mobile Navigation Strip (Compact, <= 15% height) */}
        <nav className="lg:hidden bg-white border-b border-slate-200 px-3 py-2 flex items-center gap-1.5 overflow-x-auto">
          {visibleNav.map((item) => {
            const active = activeWindow === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveWindow(item.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 bg-slate-100'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Viewport Body */}
        <main className="flex-1 p-4 lg:p-8 max-w-6xl w-full mx-auto space-y-6">
          {dataError && (
            <div className="px-4 py-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 flex items-center justify-between gap-4">
              <span className="break-words">{dataError}</span>
              <button
                type="button"
                onClick={() => setDataError(null)}
                className="font-medium underline cursor-pointer shrink-0"
              >
                Tutup
              </button>
            </div>
          )}

          {syncNotice && (
            <div className="px-4 py-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center justify-between">
              <span>{syncNotice}</span>
              <button
                type="button"
                onClick={() => setSyncNotice(null)}
                className="font-medium underline cursor-pointer ml-4"
              >
                Tutup
              </button>
            </div>
          )}

          {/* Admin Cross-Window Inspector Bar on Dashboard & History */}
          {isAdmin && (activeWindow === 'dashboard' || activeWindow === 'history_pdf') && (
            <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2 text-slate-700">
                <ShieldCheck className="w-4 h-4 text-blue-700 shrink-0" />
                <span>Mode Admin ({profile.email}): Lihat jendela karyawan mana saja</span>
              </div>
              <div className="flex items-center gap-2">
                <select
                  aria-label="Pilih karyawan untuk inspeksi"
                  value={inspectedUser?.uid || profile.uid}
                  onChange={(e) => {
                    const uid = e.target.value;
                    if (uid === profile.uid) {
                      setInspectedUser(null);
                    } else {
                      const found = allUsers.find((u) => u.uid === uid) || null;
                      setInspectedUser(found);
                    }
                  }}
                  className="px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
                >
                  <option value={profile.uid}>Akun Saya ({profile.displayName})</option>
                  {allUsers
                    .filter((u) => u.uid !== profile.uid)
                    .map((u) => (
                      <option key={u.uid} value={u.uid}>
                        {u.displayName} ({u.department || 'Umum'})
                      </option>
                    ))}
                </select>
                {inspectedUser && (
                  <button
                    type="button"
                    onClick={() => setInspectedUser(null)}
                    className="px-2.5 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
                  >
                    Kembali ke Akun Saya
                  </button>
                )}
              </div>
            </div>
          )}

          {activeWindow === 'dashboard' && targetProfile && (
            <>
              {!inspectedUser && (
                <AttendanceClockPanel
                  profile={profile}
                  todayRecord={todayRecord}
                  settings={settings}
                  isOnline={isOnline}
                  onAttendanceUpdated={handleAttendanceUpdated}
                />
              )}

              {/* 4-Column KPI Strip */}
              <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <span className="text-xs text-slate-500 block">
                    Total Hadir ({formatMonthLabel(monthKey)})
                  </span>
                  <span className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-slate-900 block">
                    {kpis.total} <span className="text-xs font-normal text-slate-500">hari</span>
                  </span>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <span className="text-xs text-slate-500 block">Tepat Waktu</span>
                  <span className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-emerald-700 block">
                    {kpis.onTime} <span className="text-xs font-normal text-slate-500">hari</span>
                  </span>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <span className="text-xs text-slate-500 block">Terlambat</span>
                  <span className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-amber-700 block">
                    {kpis.late} <span className="text-xs font-normal text-slate-500">hari</span>
                  </span>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <span className="text-xs text-slate-500 block">Rata-rata Durasi</span>
                  <span className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-slate-900 block">
                    {formatDuration(kpis.avgMins)}
                  </span>
                </div>
              </section>

              {/* Month Picker + Refresh for Dashboard Chart */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="text-xs text-slate-500">
                  {loadingData
                    ? 'Memuat grafik rekap harian...'
                    : `Menampilkan ${records.length} hari tercatat untuk ${targetProfile.displayName}`}
                </span>
                <div className="flex items-center gap-2">
                  <input
                    type="month"
                    value={monthKey}
                    onChange={(e) => e.target.value && setMonthKey(e.target.value)}
                    aria-label="Pilih bulan grafik"
                    className="px-3 py-1.5 text-xs font-mono bg-white border border-slate-200 rounded-lg"
                  />
                  <button
                    type="button"
                    onClick={() => void loadMonthData(targetProfile.uid, monthKey, true)}
                    disabled={loadingData}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${loadingData ? 'animate-spin' : ''}`} />
                    <span>Segarkan</span>
                  </button>
                </div>
              </div>

              <DailyRecapChart records={records} monthKey={monthKey} />
            </>
          )}

          {activeWindow === 'history_pdf' && targetProfile && (
            <MonthlyHistoryAndPdf
              profile={targetProfile}
              records={records}
              monthKey={monthKey}
              onMonthChange={setMonthKey}
              onRefreshFromServer={() => loadMonthData(targetProfile.uid, monthKey, true)}
              refreshing={loadingData}
              settings={settings}
            />
          )}

          {activeWindow === 'account' && (
            <AccountManagementView
              profile={profile}
              onProfileUpdated={setProfile}
              quotaStats={quotaStats}
              offlineQueue={offlineQueue}
              isOnline={isOnline}
              syncing={syncing}
              onSyncNow={handleSyncQueue}
            />
          )}

          {activeWindow === 'admin_attendance' && isAdmin && (
            <AdminControlCenter
              mode="attendance"
              adminProfile={profile}
              monthKey={monthKey}
              onMonthChange={setMonthKey}
              settings={settings}
              onSettingsUpdated={setSettings}
              onInspectEmployee={(emp) => {
                setInspectedUser(emp);
                setActiveWindow('dashboard');
              }}
            />
          )}

          {activeWindow === 'admin_accounts' && isAdmin && (
            <AdminControlCenter
              mode="accounts"
              adminProfile={profile}
              monthKey={monthKey}
              onMonthChange={setMonthKey}
              settings={settings}
              onSettingsUpdated={setSettings}
              onInspectEmployee={(emp) => {
                setInspectedUser(emp);
                setActiveWindow('dashboard');
              }}
            />
          )}
        </main>
      </div>
    </div>
  );
}
