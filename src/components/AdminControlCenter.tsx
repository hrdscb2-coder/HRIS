import { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Check,
  Edit3,
  FileDown,
  RefreshCw,
  Save,
  Search,
  Settings,
  Users,
  X,
} from 'lucide-react';
import type {
  AttendanceRecord,
  AttendanceSettings,
  AttendanceStatus,
  UserProfile,
  UserRole,
  UserStatus,
} from '../types/attendance';
import {
  adminGetAllUsers,
  adminGetMonthlyAttendance,
  adminUpdateAttendanceRecord,
  adminUpdateUserProfile,
  formatDuration,
  saveAttendanceSettings,
} from '../lib/attendanceService';
import { formatCoordTag } from '../lib/gpsService';
import { formatMonthLabel, generateAdminRecapPdf } from '../lib/pdfReportService';

interface AdminControlCenterProps {
  mode: 'attendance' | 'accounts';
  adminProfile: UserProfile;
  monthKey: string;
  onMonthChange: (nextMonth: string) => void;
  settings: AttendanceSettings;
  onSettingsUpdated: (next: AttendanceSettings) => void;
  onInspectEmployee: (employee: UserProfile) => void;
}

export function AdminControlCenter({
  mode,
  adminProfile,
  monthKey,
  onMonthChange,
  settings,
  onSettingsUpdated,
  onInspectEmployee,
}: AdminControlCenterProps) {
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [records, setRecords] = useState<AttendanceRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | AttendanceStatus | 'open'>('all');

  // Record edit modal state
  const [editingRecord, setEditingRecord] = useState<AttendanceRecord | null>(null);
  const [editStatus, setEditStatus] = useState<AttendanceStatus>('hadir');
  const [editAdminNote, setEditAdminNote] = useState('');
  const [savingRecord, setSavingRecord] = useState(false);

  // User edit modal state
  const [editingUser, setEditingUser] = useState<UserProfile | null>(null);
  const [userForm, setUserForm] = useState({
    displayName: '',
    employeeId: '',
    department: '',
    position: '',
    workStartTime: '08:00',
    workEndTime: '17:00',
    role: 'user' as UserRole,
    status: 'active' as UserStatus,
  });
  const [savingUser, setSavingUser] = useState(false);

  // Settings form state
  const [settingsForm, setSettingsForm] = useState<AttendanceSettings>(settings);
  const [savingSettings, setSavingSettings] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [adminError, setAdminError] = useState<string | null>(null);

  useEffect(() => {
    setSettingsForm(settings);
  }, [settings]);

  const loadData = async (forceServer = false) => {
    setLoading(true);
    setAdminError(null);
    try {
      const [uList, aList] = await Promise.all([
        adminGetAllUsers(forceServer),
        adminGetMonthlyAttendance(monthKey, forceServer),
      ]);
      setUsers(uList);
      setRecords(aList);
    } catch (err) {
      setAdminError(err instanceof Error ? err.message : 'Gagal memuat data admin.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [monthKey]);

  const filteredRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return records.filter((r) => {
      if (statusFilter === 'open' && r.hasCheckedOut) return false;
      if (statusFilter !== 'all' && statusFilter !== 'open' && r.status !== statusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        r.userName.toLowerCase().includes(q) ||
        r.userEmail.toLowerCase().includes(q) ||
        r.department.toLowerCase().includes(q) ||
        r.dateKey.includes(q)
      );
    });
  }, [records, searchQuery, statusFilter]);

  const filteredUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return users;
    return users.filter(
      (u) =>
        u.displayName.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.employeeId.toLowerCase().includes(q) ||
        u.department.toLowerCase().includes(q)
    );
  }, [users, searchQuery]);

  const handleOpenEditRecord = (rec: AttendanceRecord) => {
    setEditingRecord(rec);
    setEditStatus(rec.status);
    setEditAdminNote(rec.adminNote || '');
  };

  const handleSaveRecordEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRecord) return;
    setSavingRecord(true);
    setAdminError(null);
    try {
      const updated = await adminUpdateAttendanceRecord(editingRecord, {
        status: editStatus,
        adminNote: editAdminNote,
      });
      setRecords((prev) =>
        prev.map((r) => (r.recordId === updated.recordId ? updated : r))
      );
      setEditingRecord(null);
      setFeedback(`Status presensi ${updated.userName} (${updated.dateKey}) diperbarui.`);
    } catch (err) {
      setAdminError(err instanceof Error ? err.message : 'Gagal menyimpan koreksi.');
    } finally {
      setSavingRecord(false);
    }
  };

  const handleOpenEditUser = (u: UserProfile) => {
    setEditingUser(u);
    setUserForm({
      displayName: u.displayName,
      employeeId: u.employeeId,
      department: u.department,
      position: u.position,
      workStartTime: u.workStartTime,
      workEndTime: u.workEndTime,
      role: u.role,
      status: u.status,
    });
  };

  const handleSaveUserEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    setSavingUser(true);
    setAdminError(null);
    try {
      const updated = await adminUpdateUserProfile(editingUser, userForm);
      setUsers((prev) => prev.map((u) => (u.uid === updated.uid ? updated : u)));
      setEditingUser(null);
      setFeedback(`Akun ${updated.displayName} berhasil diperbarui.`);
    } catch (err) {
      setAdminError(err instanceof Error ? err.message : 'Gagal memperbarui akun.');
    } finally {
      setSavingUser(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    setFeedback(null);
    setAdminError(null);
    try {
      const saved = await saveAttendanceSettings(settingsForm, adminProfile.email);
      onSettingsUpdated(saved);
      setFeedback('Pengaturan jam kerja & GPS organisasi disimpan.');
    } catch (err) {
      setAdminError(err instanceof Error ? err.message : 'Gagal menyimpan pengaturan.');
    } finally {
      setSavingSettings(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Top Admin Control Header */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            {mode === 'attendance'
              ? 'Admin: Monitor Kehadiran Seluruh Karyawan'
              : 'Admin: Manajemen Semua Akun & Pengaturan'}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Akses penuh semua jendela oleh {adminProfile.email} · Periode {formatMonthLabel(monthKey)}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari nama, email, divisi..."
              className="pl-8 pr-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 w-52"
            />
          </div>

          {mode === 'attendance' && (
            <>
              <input
                type="month"
                value={monthKey}
                onChange={(e) => e.target.value && onMonthChange(e.target.value)}
                aria-label="Pilih bulan admin"
                className="px-3 py-2 text-xs font-mono bg-white border border-slate-200 rounded-lg"
              />
              <button
                type="button"
                onClick={() =>
                  generateAdminRecapPdf({
                    records: filteredRecords,
                    monthKey,
                    settings,
                  })
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <FileDown className="w-3.5 h-3.5" />
                <span>Ekspor PDF Semua</span>
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => void loadData(true)}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Muat Ulang Server</span>
          </button>
        </div>
      </section>

      {adminError && (
        <div className="px-4 py-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 flex items-center justify-between gap-4">
          <span className="break-words">{adminError}</span>
          <button type="button" onClick={() => setAdminError(null)} className="cursor-pointer shrink-0">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {feedback && (
        <div className="px-4 py-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center justify-between">
          <span>{feedback}</span>
          <button type="button" onClick={() => setFeedback(null)} className="cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {mode === 'attendance' ? (
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(
                [
                  { id: 'all', label: 'Semua' },
                  { id: 'hadir', label: 'Hadir' },
                  { id: 'selesai', label: 'Selesai' },
                  { id: 'terlambat', label: 'Terlambat' },
                  { id: 'open', label: 'Belum Pulang' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    statusFilter === tab.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            <span className="text-xs text-slate-500 tabular-nums">
              {filteredRecords.length} catatan ditemukan
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                  <th className="py-2.5 px-4 whitespace-nowrap">Tanggal</th>
                  <th className="py-2.5 px-4 whitespace-nowrap">Karyawan</th>
                  <th className="py-2.5 px-4 whitespace-nowrap">Masuk</th>
                  <th className="py-2.5 px-4 whitespace-nowrap">Tag GPS Masuk</th>
                  <th className="py-2.5 px-4 whitespace-nowrap">Pulang</th>
                  <th className="py-2.5 px-4 whitespace-nowrap text-right">Durasi</th>
                  <th className="py-2.5 px-4 whitespace-nowrap">Status</th>
                  <th className="py-2.5 px-4 whitespace-nowrap text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {loading ? (
                  <tr>
                    <td colSpan={8} className="py-10 px-4 text-center text-slate-500">
                      Memuat data presensi karyawan...
                    </td>
                  </tr>
                ) : filteredRecords.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-10 px-4 text-center text-slate-500">
                      Tidak ada data presensi yang cocok pada periode ini.
                    </td>
                  </tr>
                ) : (
                  filteredRecords.map((rec) => {
                    const matchedUser = users.find((u) => u.uid === rec.userId);
                    return (
                      <tr key={rec.recordId} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-4 font-mono tabular-nums text-slate-900 whitespace-nowrap">
                          {rec.dateKey}
                        </td>
                        <td className="py-2.5 px-4 whitespace-nowrap">
                          <div className="font-medium text-slate-900">{rec.userName}</div>
                          <div className="text-[11px] text-slate-500">
                            {rec.department || 'Umum'} · {rec.userEmail}
                          </div>
                        </td>
                        <td className="py-2.5 px-4 font-mono tabular-nums text-slate-800 whitespace-nowrap">
                          {rec.checkInDeviceLocal}
                        </td>
                        <td className="py-2.5 px-4 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                          {formatCoordTag(rec.checkInLat, rec.checkInLng, rec.checkInAccuracy)}
                        </td>
                        <td className="py-2.5 px-4 font-mono tabular-nums text-slate-800 whitespace-nowrap">
                          {rec.hasCheckedOut && rec.checkOutDeviceLocal
                            ? rec.checkOutDeviceLocal
                            : '—'}
                        </td>
                        <td className="py-2.5 px-4 font-mono tabular-nums text-right text-slate-900 whitespace-nowrap">
                          {rec.hasCheckedOut ? formatDuration(rec.workDurationMinutes) : 'Aktif'}
                        </td>
                        <td className="py-2.5 px-4 whitespace-nowrap">
                          <span
                            className={`font-medium ${
                              rec.status === 'terlambat'
                                ? 'text-amber-700'
                                : rec.hasCheckedOut
                                ? 'text-emerald-700'
                                : 'text-blue-700'
                            }`}
                          >
                            {rec.status}
                          </span>
                        </td>
                        <td className="py-2.5 px-4 text-right whitespace-nowrap space-x-2">
                          {matchedUser && (
                            <button
                              type="button"
                              onClick={() => onInspectEmployee(matchedUser)}
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-blue-700 hover:bg-blue-50 rounded cursor-pointer"
                            >
                              <BarChart3 className="w-3 h-3" />
                              <span>Grafik</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleOpenEditRecord(rec)}
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 rounded cursor-pointer"
                          >
                            <Edit3 className="w-3 h-3" />
                            <span>Koreksi</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Accounts Directory */}
          <section className="lg:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <Users className="w-4 h-4 text-blue-700" />
                <span>Daftar Semua Akun ({filteredUsers.length})</span>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                    <th className="py-2.5 px-4">Karyawan</th>
                    <th className="py-2.5 px-4">NIP & Divisi</th>
                    <th className="py-2.5 px-4">Jam Kerja</th>
                    <th className="py-2.5 px-4">Peran / Status</th>
                    <th className="py-2.5 px-4 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {filteredUsers.map((u) => (
                    <tr key={u.uid} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-4">
                        <div className="font-medium text-slate-900">{u.displayName}</div>
                        <div className="text-[11px] text-slate-500">{u.email}</div>
                      </td>
                      <td className="py-2.5 px-4">
                        <div className="font-mono text-slate-800">{u.employeeId || '—'}</div>
                        <div className="text-[11px] text-slate-500">
                          {u.department || '-'} · {u.position || '-'}
                        </div>
                      </td>
                      <td className="py-2.5 px-4 font-mono tabular-nums text-slate-700 whitespace-nowrap">
                        {u.workStartTime} — {u.workEndTime}
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        <span className="font-medium text-slate-900">
                          {u.role === 'admin' ? 'Admin' : 'User'}
                        </span>
                        <span className="text-slate-300 mx-1.5">·</span>
                        <span
                          className={
                            u.status === 'active' ? 'text-emerald-700' : 'text-red-700'
                          }
                        >
                          {u.status === 'active' ? 'Aktif' : 'Nonaktif'}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 text-right whitespace-nowrap space-x-2">
                        <button
                          type="button"
                          onClick={() => onInspectEmployee(u)}
                          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-blue-700 hover:bg-blue-50 rounded cursor-pointer"
                        >
                          <BarChart3 className="w-3 h-3" />
                          <span>Buka Jendela</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleOpenEditUser(u)}
                          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 rounded cursor-pointer"
                        >
                          <Edit3 className="w-3 h-3" />
                          <span>Ubah</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Global Organization Settings */}
          <section className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 pb-3 border-b border-slate-100">
              <Settings className="w-4 h-4 text-blue-700" />
              <span>Pengaturan Jam & GPS Global</span>
            </div>

            <form onSubmit={(e) => void handleSaveSettings(e)} className="mt-4 space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Nama Organisasi / Perusahaan
                </label>
                <input
                  type="text"
                  required
                  maxLength={100}
                  value={settingsForm.organizationName}
                  onChange={(e) =>
                    setSettingsForm((s) => ({ ...s, organizationName: e.target.value }))
                  }
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Masuk Default
                  </label>
                  <input
                    type="time"
                    value={settingsForm.defaultWorkStart}
                    onChange={(e) =>
                      setSettingsForm((s) => ({ ...s, defaultWorkStart: e.target.value }))
                    }
                    className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Pulang Default
                  </label>
                  <input
                    type="time"
                    value={settingsForm.defaultWorkEnd}
                    onChange={(e) =>
                      setSettingsForm((s) => ({ ...s, defaultWorkEnd: e.target.value }))
                    }
                    className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Toleransi Terlambat (menit)
                </label>
                <input
                  type="number"
                  min={0}
                  max={120}
                  value={settingsForm.lateToleranceMinutes}
                  onChange={(e) =>
                    setSettingsForm((s) => ({
                      ...s,
                      lateToleranceMinutes: Number(e.target.value),
                    }))
                  }
                  className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-200 rounded-lg"
                />
              </div>

              <button
                type="submit"
                disabled={savingSettings}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 transition-colors cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{savingSettings ? 'Menyimpan...' : 'Simpan Pengaturan'}</span>
              </button>
            </form>
          </section>
        </div>
      )}

      {/* Modal: Edit Attendance Record */}
      {editingRecord && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <form
            onSubmit={(e) => void handleSaveRecordEdit(e)}
            className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">
                Koreksi Status Kehadiran
              </h3>
              <button
                type="button"
                onClick={() => setEditingRecord(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-600">
              {editingRecord.userName} · {editingRecord.dateKey} · Masuk {editingRecord.checkInDeviceLocal}
            </p>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Status</label>
              <select
                value={editStatus}
                onChange={(e) => setEditStatus(e.target.value as AttendanceStatus)}
                className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
              >
                <option value="hadir">Hadir (Tepat Waktu)</option>
                <option value="selesai">Selesai</option>
                <option value="terlambat">Terlambat</option>
                <option value="izin">Izin</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Catatan Admin (maks. 200 karakter)
              </label>
              <input
                type="text"
                maxLength={200}
                value={editAdminNote}
                onChange={(e) => setEditAdminNote(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingRecord(null)}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={savingRecord}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                <span>{savingRecord ? 'Menyimpan...' : 'Simpan Koreksi'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Edit Employee Account */}
      {editingUser && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <form
            onSubmit={(e) => void handleSaveUserEdit(e)}
            className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-5 space-y-3.5"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">
                Ubah Akun Karyawan
              </h3>
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-500">{editingUser.email}</p>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Nama</label>
                <input
                  type="text"
                  required
                  value={userForm.displayName}
                  onChange={(e) => setUserForm((f) => ({ ...f, displayName: e.target.value }))}
                  className="w-full px-3 py-1.5 text-xs border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">NIP</label>
                <input
                  type="text"
                  value={userForm.employeeId}
                  onChange={(e) => setUserForm((f) => ({ ...f, employeeId: e.target.value }))}
                  className="w-full px-3 py-1.5 text-xs font-mono border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Divisi</label>
                <input
                  type="text"
                  value={userForm.department}
                  onChange={(e) => setUserForm((f) => ({ ...f, department: e.target.value }))}
                  className="w-full px-3 py-1.5 text-xs border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Jabatan</label>
                <input
                  type="text"
                  value={userForm.position}
                  onChange={(e) => setUserForm((f) => ({ ...f, position: e.target.value }))}
                  className="w-full px-3 py-1.5 text-xs border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Jam Masuk</label>
                <input
                  type="time"
                  value={userForm.workStartTime}
                  onChange={(e) => setUserForm((f) => ({ ...f, workStartTime: e.target.value }))}
                  className="w-full px-3 py-1.5 text-xs font-mono border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Jam Pulang</label>
                <input
                  type="time"
                  value={userForm.workEndTime}
                  onChange={(e) => setUserForm((f) => ({ ...f, workEndTime: e.target.value }))}
                  className="w-full px-3 py-1.5 text-xs font-mono border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Peran</label>
                <select
                  value={userForm.role}
                  onChange={(e) => setUserForm((f) => ({ ...f, role: e.target.value as UserRole }))}
                  className="w-full px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
                >
                  <option value="user">User</option>
                  <option value="admin">Admin</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Status</label>
                <select
                  value={userForm.status}
                  onChange={(e) =>
                    setUserForm((f) => ({ ...f, status: e.target.value as UserStatus }))
                  }
                  className="w-full px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
                >
                  <option value="active">Aktif</option>
                  <option value="inactive">Nonaktif</option>
                </select>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={savingUser}
                className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg cursor-pointer"
              >
                {savingUser ? 'Menyimpan...' : 'Simpan Akun'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
