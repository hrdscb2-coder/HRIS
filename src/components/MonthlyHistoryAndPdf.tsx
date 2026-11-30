import { useMemo, useState } from 'react';
import { FileDown, RefreshCw } from 'lucide-react';
import type {
  AttendanceRecord,
  AttendanceSettings,
  UserProfile,
} from '../types/attendance';
import { formatDuration } from '../lib/attendanceService';
import { formatCoordTag } from '../lib/gpsService';
import { formatMonthLabel, generateUserMonthlyPdf } from '../lib/pdfReportService';

interface MonthlyHistoryAndPdfProps {
  profile: UserProfile;
  records: AttendanceRecord[];
  monthKey: string;
  onMonthChange: (nextMonthKey: string) => void;
  onRefreshFromServer: () => Promise<void>;
  refreshing: boolean;
  settings: AttendanceSettings;
}

type StatusFilter = 'all' | 'on_time' | 'terlambat' | 'open';

export function MonthlyHistoryAndPdf({
  profile,
  records,
  monthKey,
  onMonthChange,
  onRefreshFromServer,
  refreshing,
  settings,
}: MonthlyHistoryAndPdfProps) {
  const [filter, setFilter] = useState<StatusFilter>('all');

  const filtered = useMemo(() => {
    const sorted = [...records].sort((a, b) => b.dateKey.localeCompare(a.dateKey));
    if (filter === 'all') return sorted;
    if (filter === 'on_time') {
      return sorted.filter((r) => r.status === 'hadir' || r.status === 'selesai');
    }
    if (filter === 'terlambat') {
      return sorted.filter((r) => r.status === 'terlambat');
    }
    return sorted.filter((r) => !r.hasCheckedOut);
  }, [records, filter]);

  const handleDownloadPdf = () => {
    generateUserMonthlyPdf({
      profile,
      records,
      monthKey,
      settings,
    });
  };

  return (
    <div className="space-y-5">
      <section className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Laporan Bulanan & Riwayat Kehadiran
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {profile.displayName} · Periode {formatMonthLabel(monthKey)} · Data dibaca dari cache lokal terlebih dahulu untuk hemat kuota
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <input
            type="month"
            value={monthKey}
            onChange={(e) => e.target.value && onMonthChange(e.target.value)}
            aria-label="Pilih bulan laporan"
            className="px-3 py-2 text-xs font-mono bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
          />

          <button
            type="button"
            onClick={() => void onRefreshFromServer()}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            <span>{refreshing ? 'Memuat...' : 'Segarkan Server'}</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadPdf}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <FileDown className="w-3.5 h-3.5" />
            <span>Unduh PDF Bulanan</span>
          </button>
        </div>
      </section>

      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(
              [
                { id: 'all', label: 'Semua' },
                { id: 'on_time', label: 'Tepat Waktu' },
                { id: 'terlambat', label: 'Terlambat' },
                { id: 'open', label: 'Belum Pulang' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  filter === tab.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <span className="text-xs text-slate-500 tabular-nums">
            Menampilkan {filtered.length} dari {records.length} catatan
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                <th className="py-2.5 px-4 whitespace-nowrap">Tanggal</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Masuk</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Tag GPS Masuk</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Pulang</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Tag GPS Pulang</th>
                <th className="py-2.5 px-4 whitespace-nowrap text-right">Durasi</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Status</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Sinkron</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 px-4 text-center text-slate-500">
                    Belum ada catatan kehadiran untuk filter atau bulan ini.
                  </td>
                </tr>
              ) : (
                filtered.map((rec) => (
                  <tr key={rec.recordId} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-2.5 px-4 font-mono tabular-nums font-medium text-slate-900 whitespace-nowrap">
                      {rec.dateKey}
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
                    <td className="py-2.5 px-4 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                      {rec.hasCheckedOut
                        ? formatCoordTag(rec.checkOutLat, rec.checkOutLng, rec.checkOutAccuracy)
                        : '—'}
                    </td>
                    <td className="py-2.5 px-4 font-mono tabular-nums text-slate-900 text-right whitespace-nowrap">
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
                        {rec.status === 'terlambat'
                          ? 'Terlambat'
                          : rec.status === 'izin'
                          ? 'Izin'
                          : rec.hasCheckedOut
                          ? 'Selesai'
                          : 'Tepat Waktu'}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 whitespace-nowrap">
                      <span
                        className={
                          rec._pendingSync ? 'text-amber-700 font-medium' : 'text-slate-500'
                        }
                      >
                        {rec._pendingSync ? 'Antrean Offline' : 'Tersinkron'}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
