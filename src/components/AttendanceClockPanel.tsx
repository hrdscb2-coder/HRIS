import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Compass,
  Lock,
  LogIn,
  LogOut,
  RefreshCw,
  WifiOff,
} from 'lucide-react';
import type {
  AttendanceRecord,
  AttendanceSettings,
  GpsCoordinateTag,
  UserProfile,
} from '../types/attendance';
import {
  formatDuration,
  getDeviceTimeSnapshot,
  submitCheckIn,
  submitCheckOut,
} from '../lib/attendanceService';
import { captureGpsLocation, formatCoordTag } from '../lib/gpsService';

interface AttendanceClockPanelProps {
  profile: UserProfile;
  todayRecord: AttendanceRecord | null;
  settings: AttendanceSettings;
  isOnline: boolean;
  onAttendanceUpdated: (record: AttendanceRecord, queuedOffline: boolean) => void;
}

export function AttendanceClockPanel({
  profile,
  todayRecord,
  settings,
  isOnline,
  onAttendanceUpdated,
}: AttendanceClockPanelProps) {
  const [clockSnap, setClockSnap] = useState(() => getDeviceTimeSnapshot());
  const [gpsTag, setGpsTag] = useState<GpsCoordinateTag | null>(null);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Live device clock tick
  useEffect(() => {
    const timer = window.setInterval(() => {
      setClockSnap(getDeviceTimeSnapshot());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const acquireGps = useCallback(async () => {
    setGpsLoading(true);
    setGpsError(null);
    const res = await captureGpsLocation();
    setGpsLoading(false);
    if (res.ok) {
      setGpsTag(res.tag);
      return res.tag;
    }
    setGpsError(res.message);
    return null;
  }, []);

  // Auto-acquire GPS once on mount if today isn't completed yet
  useEffect(() => {
    if (!todayRecord || !todayRecord.hasCheckedOut) {
      void acquireGps();
    }
  }, [acquireGps, todayRecord]);

  const handleClockIn = async () => {
    setFeedback(null);
    setSubmitting(true);
    try {
      const freshGps = (await acquireGps()) || gpsTag;
      if (!freshGps) {
        setSubmitting(false);
        return;
      }

      const result = await submitCheckIn({
        profile,
        gps: freshGps,
        note,
        settings,
      });
      setNote('');
      setFeedback(
        result.queuedOffline
          ? `Presensi masuk dikunci pada ${result.record.checkInDeviceLocal} (antrean offline).`
          : `Presensi masuk berhasil dicatat dan dikunci pada ${result.record.checkInDeviceLocal}.`
      );
      onAttendanceUpdated(result.record, result.queuedOffline);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Gagal menyimpan presensi masuk.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleClockOut = async () => {
    if (!todayRecord) return;
    setFeedback(null);
    setSubmitting(true);
    try {
      const freshGps = (await acquireGps()) || gpsTag;
      if (!freshGps) {
        setSubmitting(false);
        return;
      }

      const result = await submitCheckOut({
        existingRecord: todayRecord,
        gps: freshGps,
        note,
      });
      setNote('');
      setFeedback(
        result.queuedOffline
          ? `Presensi pulang dikunci pada ${result.record.checkOutDeviceLocal} (antrean offline).`
          : `Presensi pulang berhasil dikunci pada ${result.record.checkOutDeviceLocal}.`
      );
      onAttendanceUpdated(result.record, result.queuedOffline);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Gagal menyimpan presensi pulang.');
    } finally {
      setSubmitting(false);
    }
  };

  const isCompletedToday = Boolean(todayRecord?.hasCheckedOut);
  const canSubmit = !submitting && !gpsLoading && profile.status === 'active';

  const dateFormatted = new Date().toLocaleDateString('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  return (
    <section className="bg-white border border-slate-200 rounded-xl p-5 lg:p-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Locked Device Clock & Status */}
        <div className="lg:col-span-5 space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">
              Waktu Perangkat Terkunci
            </span>
            <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-700">
              <Lock className="w-3.5 h-3.5 text-slate-500" />
              <span>Otomatis Perangkat</span>
            </span>
          </div>

          <div className="py-3 border-y border-slate-100">
            <div className="text-4xl font-bold font-mono tabular-nums tracking-tight text-slate-900">
              {clockSnap.localTime}
            </div>
            <div className="mt-1 text-xs text-slate-600 flex flex-wrap items-center gap-2">
              <span>{dateFormatted}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono">{clockSnap.timezone}</span>
            </div>
          </div>

          {/* Today's Locked Checkpoint Summary */}
          <div className="space-y-2 text-xs">
            <div className="flex items-center justify-between py-1.5 border-b border-slate-100">
              <span className="text-slate-500">Jadwal Kerja Anda</span>
              <span className="font-mono tabular-nums font-medium text-slate-900">
                {profile.workStartTime} — {profile.workEndTime}
              </span>
            </div>
            <div className="flex items-center justify-between py-1.5 border-b border-slate-100">
              <span className="text-slate-500">Presensi Masuk Hari Ini</span>
              <span className="font-mono tabular-nums font-medium text-slate-900">
                {todayRecord ? `${todayRecord.checkInDeviceLocal} (Terkunci)` : 'Belum dicatat'}
              </span>
            </div>
            <div className="flex items-center justify-between py-1.5">
              <span className="text-slate-500">Presensi Pulang Hari Ini</span>
              <span className="font-mono tabular-nums font-medium text-slate-900">
                {todayRecord?.hasCheckedOut && todayRecord.checkOutDeviceLocal
                  ? `${todayRecord.checkOutDeviceLocal} · ${formatDuration(todayRecord.workDurationMinutes)}`
                  : 'Belum dicatat'}
              </span>
            </div>
          </div>
        </div>

        {/* Right: GPS Coordinate Tag & Action Controls */}
        <div className="lg:col-span-7 space-y-4">
          <div className="bg-slate-50 border border-slate-200 rounded-lg p-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-800">
                <Compass className="w-4 h-4 text-blue-700 shrink-0" />
                <span>Tag Koordinat Lokasi GPS (Tanpa Peta / Alamat)</span>
              </div>
              {!isCompletedToday && (
                <button
                  type="button"
                  onClick={() => void acquireGps()}
                  disabled={gpsLoading}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-100 disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <RefreshCw className={`w-3 h-3 ${gpsLoading ? 'animate-spin' : ''}`} />
                  <span>{gpsLoading ? 'Mengunci...' : 'Perbarui GPS'}</span>
                </button>
              )}
            </div>

            {gpsError ? (
              <p className="mt-2.5 text-xs text-red-700">{gpsError}</p>
            ) : gpsTag ? (
              <div className="mt-3 grid grid-cols-3 gap-3 text-xs">
                <div>
                  <span className="text-slate-500 block">Latitude</span>
                  <span className="font-mono font-medium text-slate-900 tabular-nums">
                    {gpsTag.latitude.toFixed(6)}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Longitude</span>
                  <span className="font-mono font-medium text-slate-900 tabular-nums">
                    {gpsTag.longitude.toFixed(6)}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Akurasi Sensor</span>
                  <span className="font-mono font-medium text-slate-900 tabular-nums">
                    ±{gpsTag.accuracy} meter
                  </span>
                </div>
              </div>
            ) : (
              <p className="mt-2.5 text-xs text-slate-500">
                {gpsLoading
                  ? 'Mengambil koordinat satelit GPS dari perangkat...'
                  : todayRecord?.hasCheckedOut
                  ? `Masuk: ${formatCoordTag(todayRecord.checkInLat, todayRecord.checkInLng, todayRecord.checkInAccuracy)} · Pulang: ${formatCoordTag(todayRecord.checkOutLat, todayRecord.checkOutLng, todayRecord.checkOutAccuracy)}`
                  : 'Tekan Perbarui GPS untuk mengunci koordinat lokasi perangkat.'}
              </p>
            )}
          </div>

          {!isOnline && (
            <div className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-800">
              <WifiOff className="w-4 h-4 shrink-0" />
              <span>
                Mode Offline Aktif. Data presensi akan dikunci secara lokal dan dikirim otomatis saat koneksi internet kembali.
              </span>
            </div>
          )}

          {profile.status !== 'active' && (
            <div className="px-3.5 py-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
              Akun Anda sedang dinonaktifkan oleh administrator. Hubungi hrdscb2@gmail.com.
            </div>
          )}

          {!isCompletedToday ? (
            <div className="space-y-3">
              <div>
                <label htmlFor="att-note" className="block text-xs font-medium text-slate-700 mb-1">
                  Catatan Kehadiran (Opsional)
                </label>
                <input
                  id="att-note"
                  type="text"
                  maxLength={200}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Contoh: Kunjungan lapangan, WFO lantai 2, atau tugas luar"
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-transparent"
                />
              </div>

              <div className="flex flex-wrap items-center gap-3">
                {!todayRecord ? (
                  <button
                    type="button"
                    onClick={() => void handleClockIn()}
                    disabled={!canSubmit}
                    className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <LogIn className="w-4 h-4" />
                    <span>{submitting ? 'Mengunci Waktu...' : 'Presensi Masuk'}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleClockOut()}
                    disabled={!canSubmit}
                    className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <LogOut className="w-4 h-4" />
                    <span>{submitting ? 'Mengunci Waktu...' : 'Presensi Pulang'}</span>
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-2.5 px-4 py-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>
                Presensi masuk dan pulang hari ini sudah selesai dan terkunci permanen oleh perangkat.
              </span>
            </div>
          )}

          {feedback && (
            <p className="text-xs font-medium text-slate-700">{feedback}</p>
          )}
        </div>
      </div>
    </section>
  );
}
