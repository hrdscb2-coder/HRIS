import type { GpsCoordinateTag } from '../types/attendance';

export interface GpsResult {
  ok: true;
  tag: GpsCoordinateTag;
}

export interface GpsFailure {
  ok: false;
  code: 'unsupported' | 'permission_denied' | 'unavailable' | 'timeout';
  message: string;
}

export function captureGpsLocation(maxWaitMs = 12000): Promise<GpsResult | GpsFailure> {
  return new Promise((resolve) => {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      resolve({
        ok: false,
        code: 'unsupported',
        message: 'Perangkat atau browser ini tidak mendukung sensor GPS.',
      });
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (position) => {
        const lat = Number(position.coords.latitude.toFixed(6));
        const lng = Number(position.coords.longitude.toFixed(6));
        const acc = Math.round(position.coords.accuracy || 0);
        resolve({
          ok: true,
          tag: {
            latitude: lat,
            longitude: lng,
            accuracy: Math.max(0, Math.min(100000, acc)),
            capturedAtMs: Date.now(),
          },
        });
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          resolve({
            ok: false,
            code: 'permission_denied',
            message: 'Izin lokasi GPS ditolak. Aktifkan akses lokasi pada browser untuk mencatat presensi.',
          });
        } else if (err.code === err.TIMEOUT) {
          resolve({
            ok: false,
            code: 'timeout',
            message: 'Sinyal GPS melebihi batas waktu. Coba pindah ke area terbuka lalu kunci ulang GPS.',
          });
        } else {
          resolve({
            ok: false,
            code: 'unavailable',
            message: 'Koordinat GPS belum tersedia dari perangkat saat ini.',
          });
        }
      },
      {
        enableHighAccuracy: true,
        timeout: maxWaitMs,
        maximumAge: 0,
      }
    );
  });
}

export function formatCoordTag(lat?: number, lng?: number, accuracy?: number): string {
  if (typeof lat !== 'number' || typeof lng !== 'number') return '—';
  const accPart = typeof accuracy === 'number' ? ` (±${Math.round(accuracy)}m)` : '';
  return `${lat.toFixed(6)}, ${lng.toFixed(6)}${accPart}`;
}
