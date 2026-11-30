import { Clock, FileText, MapPin, WifiOff } from 'lucide-react';

interface LoginScreenProps {
  onGoogleLogin: () => Promise<void>;
  loading: boolean;
  error: string | null;
}

export function LoginScreen({ onGoogleLogin, loading, error }: LoginScreenProps) {
  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-between p-6 md:p-10">
      <header className="max-w-5xl w-full mx-auto flex items-center justify-between py-2">
        <span className="text-lg font-bold tracking-tight text-slate-900 font-display whitespace-nowrap">
          HadirKu
        </span>
        <span className="text-xs text-slate-500 whitespace-nowrap">
          Sistem Presensi Karyawan
        </span>
      </header>

      <main className="max-w-5xl w-full mx-auto my-auto py-10 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
        <div className="lg:col-span-7 space-y-5">
          <p className="text-xs font-medium text-blue-700 tracking-wide">
            Presensi Akurat · Cache Hemat Kuota · Sinkronisasi Offline
          </p>
          <h1
            className="text-3xl sm:text-4xl font-bold text-slate-900 tracking-tight leading-tight"
            style={{ textWrap: 'balance' }}
          >
            Catat kehadiran masuk dan pulang dengan kunci waktu perangkat dan tag koordinat GPS.
          </h1>
          <p className="text-base text-slate-600 leading-relaxed max-w-xl">
            Masuk menggunakan akun Google kerja Anda. Sistem mengunci jam pengisian langsung dari perangkat, menyimpan tag koordinat GPS murni tanpa beban peta, bekerja penuh saat offline, dan menyusun laporan bulanan PDF otomatis.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 max-w-xl">
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="flex items-center gap-2 text-slate-900 font-medium text-sm">
                <Clock className="w-4 h-4 text-blue-700 shrink-0" />
                <span>Kunci Waktu Perangkat</span>
              </div>
              <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">
                Jam masuk dan pulang dikunci seketika sesuai waktu pengisian pada perangkat.
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="flex items-center gap-2 text-slate-900 font-medium text-sm">
                <MapPin className="w-4 h-4 text-blue-700 shrink-0" />
                <span>Tag Koordinat GPS</span>
              </div>
              <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">
                Menyimpan latitude, longitude, dan akurasi meter secara ringan tanpa peta berat.
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="flex items-center gap-2 text-slate-900 font-medium text-sm">
                <WifiOff className="w-4 h-4 text-blue-700 shrink-0" />
                <span>Antrean Mode Offline</span>
              </div>
              <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">
                Presensi tetap tersimpan lokal saat putus sinyal dan tersinkron otomatis saat online.
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="flex items-center gap-2 text-slate-900 font-medium text-sm">
                <FileText className="w-4 h-4 text-blue-700 shrink-0" />
                <span>Laporan PDF Bulanan</span>
              </div>
              <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">
                Rekapitulasi grafik harian dan ekspor laporan bulanan resmi dalam format PDF.
              </p>
            </div>
          </div>
        </div>

        <div className="lg:col-span-5">
          <div className="bg-white border border-slate-200 rounded-xl p-7">
            <h2 className="text-xl font-semibold text-slate-900">
              Masuk ke Akun Anda
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              Gunakan akun Google aktif Anda untuk memulai presensi harian atau mengakses panel admin.
            </p>

            {error && (
              <div className="mt-4 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                {error}
              </div>
            )}

            <button
              type="button"
              onClick={onGoogleLogin}
              disabled={loading}
              className="mt-6 w-full flex items-center justify-center gap-3 px-4 py-3 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
            >
              <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#ffffff"
                  d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27 3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10 5.35 0 9.25-3.67 9.25-9.09 0-1.15-.15-1.81-.15-1.81z"
                />
              </svg>
              <span>{loading ? 'Menghubungkan ke Google...' : 'Masuk dengan Google'}</span>
            </button>

            <div className="mt-5 pt-4 border-t border-slate-100 text-xs text-slate-500 space-y-1">
              <p>Otentikasi Google terverifikasi Firebase Auth</p>
              <p>Admin Utama: hrdscb2@gmail.com</p>
            </div>
          </div>
        </div>
      </main>

      <footer className="max-w-5xl w-full mx-auto py-2 text-xs text-slate-400 flex items-center justify-between">
        <span>HadirKu · Aplikasi Kehadiran GPS & Offline-First</span>
        <span className="tabular-nums">2026</span>
      </footer>
    </div>
  );
}
