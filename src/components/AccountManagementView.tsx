import { useEffect, useState } from 'react';
import { Database, RefreshCw, Save, UploadCloud } from 'lucide-react';
import type {
  OfflineSyncItem,
  QuotaStats,
  UserProfile,
} from '../types/attendance';
import { BLUEPRINT_CONSTRAINTS } from '../types/attendance';
import { updateOwnProfile } from '../lib/attendanceService';

interface AccountManagementViewProps {
  profile: UserProfile;
  onProfileUpdated: (updated: UserProfile) => void;
  quotaStats: QuotaStats;
  offlineQueue: OfflineSyncItem[];
  isOnline: boolean;
  syncing: boolean;
  onSyncNow: () => Promise<void>;
}

export function AccountManagementView({
  profile,
  onProfileUpdated,
  quotaStats,
  offlineQueue,
  isOnline,
  syncing,
  onSyncNow,
}: AccountManagementViewProps) {
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [employeeId, setEmployeeId] = useState(profile.employeeId);
  const [department, setDepartment] = useState(profile.department);
  const [position, setPosition] = useState(profile.position);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    setDisplayName(profile.displayName);
    setEmployeeId(profile.employeeId);
    setDepartment(profile.department);
    setPosition(profile.position);
  }, [profile]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!displayName.trim()) {
      setMessage('Nama lengkap tidak boleh kosong.');
      return;
    }
    setSaving(true);
    setMessage(null);
    try {
      const updated = await updateOwnProfile(
        profile.uid,
        { displayName, employeeId, department, position },
        profile
      );
      onProfileUpdated(updated);
      setMessage('Profil akun berhasil diperbarui dan disimpan ke cache.');
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Gagal memperbarui profil.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* Left: Account Form */}
      <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6">
        <div className="pb-4 border-b border-slate-100 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            {profile.photoURL ? (
              <img
                src={profile.photoURL}
                alt={profile.displayName}
                referrerPolicy="no-referrer"
                className="w-11 h-11 rounded-full border border-slate-200 object-cover shrink-0"
              />
            ) : (
              <div className="w-11 h-11 rounded-full bg-slate-900 text-white flex items-center justify-center text-sm font-semibold shrink-0">
                {profile.displayName.slice(0, 2).toUpperCase()}
              </div>
            )}
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-slate-900 truncate">
                Kelola Akun Karyawan
              </h2>
              <p className="text-xs text-slate-500 truncate">
                {profile.email} · Peran: {profile.role === 'admin' ? 'Administrator' : 'Karyawan'}
              </p>
            </div>
          </div>

          <span
            className={`text-xs font-medium whitespace-nowrap ${
              profile.status === 'active' ? 'text-emerald-700' : 'text-red-700'
            }`}
          >
            {profile.status === 'active' ? 'Akun Aktif' : 'Nonaktif'}
          </span>
        </div>

        <form onSubmit={(e) => void handleSave(e)} className="mt-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="acc-name" className="block text-xs font-medium text-slate-700 mb-1">
                Nama Lengkap
              </label>
              <input
                id="acc-name"
                type="text"
                required
                maxLength={BLUEPRINT_CONSTRAINTS.NAME_MAX}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label htmlFor="acc-nip" className="block text-xs font-medium text-slate-700 mb-1">
                NIP / ID Karyawan
              </label>
              <input
                id="acc-nip"
                type="text"
                maxLength={BLUEPRINT_CONSTRAINTS.EMPLOYEE_ID_MAX}
                value={employeeId}
                onChange={(e) => setEmployeeId(e.target.value)}
                placeholder="Contoh: EMP-2026-014"
                className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label htmlFor="acc-dept" className="block text-xs font-medium text-slate-700 mb-1">
                Divisi / Unit Kerja
              </label>
              <input
                id="acc-dept"
                type="text"
                maxLength={BLUEPRINT_CONSTRAINTS.DEPARTMENT_MAX}
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label htmlFor="acc-pos" className="block text-xs font-medium text-slate-700 mb-1">
                Jabatan
              </label>
              <input
                id="acc-pos"
                type="text"
                maxLength={BLUEPRINT_CONSTRAINTS.POSITION_MAX}
                value={position}
                onChange={(e) => setPosition(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>

          <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500">
            <span className="font-mono tabular-nums">
              Jam Kerja Terdaftar: {profile.workStartTime} — {profile.workEndTime}
            </span>
            <span>Diatur oleh Administrator</span>
          </div>

          {message && (
            <p className="text-xs font-medium text-slate-700">{message}</p>
          )}

          <button
            type="submit"
            disabled={saving || !isOnline}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Save className="w-4 h-4" />
            <span>{saving ? 'Menyimpan...' : 'Simpan Perubahan Akun'}</span>
          </button>
        </form>
      </section>

      {/* Right: Quota Efficiency & Offline Sync Queue */}
      <section className="lg:col-span-5 space-y-5">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <Database className="w-4 h-4 text-blue-700" />
            <span>Efisiensi Kuota Firestore & Cache Lokal</span>
          </div>
          <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">
            Aplikasi tidak memakai listener real-time berulang. Data dibaca sekali per sesi atau berdasarkan TTL cache lokal, dan memakai 1 dokumen per karyawan per hari.
          </p>

          <div className="mt-4 grid grid-cols-3 gap-3 pt-3 border-t border-slate-100">
            <div>
              <span className="text-[11px] text-slate-500 block">Baca Server</span>
              <span className="text-lg font-bold font-mono tabular-nums text-slate-900">
                {quotaStats.firestoreReads}
              </span>
            </div>
            <div>
              <span className="text-[11px] text-slate-500 block">Tulis Server</span>
              <span className="text-lg font-bold font-mono tabular-nums text-slate-900">
                {quotaStats.firestoreWrites}
              </span>
            </div>
            <div>
              <span className="text-[11px] text-slate-500 block">Hit Cache</span>
              <span className="text-lg font-bold font-mono tabular-nums text-emerald-700">
                {quotaStats.localCacheHits}
              </span>
            </div>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <UploadCloud className="w-4 h-4 text-blue-700" />
              <span>Antrean Sinkronisasi Offline</span>
            </div>
            <span className="font-mono text-xs font-semibold tabular-nums text-slate-700">
              {offlineQueue.length} item
            </span>
          </div>

          <p className="mt-1.5 text-xs text-slate-600">
            Status Koneksi: <span className="font-medium text-slate-900">{isOnline ? 'Online' : 'Offline'}</span>
          </p>

          {offlineQueue.length > 0 ? (
            <div className="mt-3 space-y-2 max-h-44 overflow-y-auto">
              {offlineQueue.map((item) => (
                <div
                  key={item.id}
                  className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-xs flex items-center justify-between gap-2"
                >
                  <div>
                    <span className="font-mono font-medium text-slate-900">{item.dateKey}</span>
                    <span className="text-slate-500 ml-2">
                      {item.type === 'check_in' ? 'Presensi Masuk' : 'Presensi Pulang'}
                    </span>
                  </div>
                  <span className="text-[11px] text-amber-700 font-medium">Menunggu</span>
                </div>
              ))}
            </div>
          ) : (
            <p className="mt-3 text-xs text-slate-500">
              Semua data presensi sudah tersinkron dengan Firestore.
            </p>
          )}

          <button
            type="button"
            onClick={() => void onSyncNow()}
            disabled={syncing || !isOnline || offlineQueue.length === 0}
            className="mt-4 w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium text-slate-900 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
            <span>{syncing ? 'Menyinkronkan...' : 'Sinkronkan Antrean Sekarang'}</span>
          </button>
        </div>
      </section>
    </div>
  );
}
