import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { AttendanceRecord, AttendanceSettings, UserProfile } from '../types/attendance';
import { formatDuration } from './attendanceService';
import { formatCoordTag } from './gpsService';

const MONTH_NAMES_ID = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

const DAY_NAMES_ID = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];

export function formatMonthLabel(monthKey: string): string {
  const [y, m] = monthKey.split('-').map(Number);
  if (!y || !m || m < 1 || m > 12) return monthKey;
  return `${MONTH_NAMES_ID[m - 1]} ${y}`;
}

function getDayShort(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return DAY_NAMES_ID[dt.getDay()] || '-';
}

function formatStatusLabel(status: string): string {
  switch (status) {
    case 'hadir':
      return 'Tepat Waktu';
    case 'selesai':
      return 'Selesai';
    case 'terlambat':
      return 'Terlambat';
    case 'izin':
      return 'Izin';
    default:
      return status;
  }
}

export function generateUserMonthlyPdf(params: {
  profile: UserProfile;
  records: AttendanceRecord[];
  monthKey: string;
  settings: AttendanceSettings;
}): void {
  const { profile, records, monthKey, settings } = params;
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const monthLabel = formatMonthLabel(monthKey);

  // Header
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(15, 23, 42);
  doc.text(settings.organizationName || 'HadirKu', 14, 16);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(71, 85, 105);
  doc.text(`Laporan Kehadiran Bulanan Karyawan · Periode ${monthLabel}`, 14, 22);

  // Divider line
  doc.setDrawColor(203, 213, 225);
  doc.line(14, 26, 283, 26);

  // Employee Identity Block
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text(`Nama       : ${profile.displayName}`, 14, 33);
  doc.text(`Email      : ${profile.email}`, 14, 38.5);
  doc.text(`NIP / ID   : ${profile.employeeId || '-'}`, 14, 44);

  doc.text(`Divisi     : ${profile.department || '-'}`, 125, 33);
  doc.text(`Jabatan    : ${profile.position || '-'}`, 125, 38.5);
  doc.text(`Jam Kerja  : ${profile.workStartTime} - ${profile.workEndTime}`, 125, 44);

  // Summary Stats
  const totalDays = records.length;
  const onTimeCount = records.filter((r) => r.status === 'hadir' || r.status === 'selesai').length;
  const lateCount = records.filter((r) => r.status === 'terlambat').length;
  const totalMinutes = records.reduce((acc, r) => acc + (r.workDurationMinutes || 0), 0);

  doc.text(`Total Hadir   : ${totalDays} hari`, 220, 33);
  doc.text(`Tepat Waktu   : ${onTimeCount} · Terlambat: ${lateCount}`, 220, 38.5);
  doc.text(`Total Durasi  : ${formatDuration(totalMinutes)}`, 220, 44);

  const sorted = [...records].sort((a, b) => a.dateKey.localeCompare(b.dateKey));

  const rows = sorted.map((r, idx) => [
    String(idx + 1),
    `${r.dateKey} (${getDayShort(r.dateKey)})`,
    r.checkInDeviceLocal,
    formatCoordTag(r.checkInLat, r.checkInLng, r.checkInAccuracy),
    r.hasCheckedOut && r.checkOutDeviceLocal ? r.checkOutDeviceLocal : 'Belum Pulang',
    r.hasCheckedOut
      ? formatCoordTag(r.checkOutLat, r.checkOutLng, r.checkOutAccuracy)
      : '—',
    r.hasCheckedOut ? formatDuration(r.workDurationMinutes) : '—',
    formatStatusLabel(r.status),
    r._pendingSync ? 'Antrean Offline' : 'Tersinkron',
  ]);

  autoTable(doc, {
    startY: 50,
    head: [
      [
        'No',
        'Tanggal',
        'Masuk',
        'Tag GPS Masuk',
        'Pulang',
        'Tag GPS Pulang',
        'Durasi',
        'Status',
        'Sinkron',
      ],
    ],
    body:
      rows.length > 0
        ? rows
        : [['—', 'Belum ada data kehadiran pada bulan ini', '—', '—', '—', '—', '—', '—', '—']],
    theme: 'grid',
    styles: {
      fontSize: 8,
      cellPadding: 2.5,
      textColor: [15, 23, 42],
      lineColor: [226, 232, 240],
      lineWidth: 0.2,
    },
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    columnStyles: {
      0: { cellWidth: 10, halign: 'center' },
      1: { cellWidth: 30 },
      2: { cellWidth: 20, halign: 'center' },
      3: { cellWidth: 52 },
      4: { cellWidth: 22, halign: 'center' },
      5: { cellWidth: 52 },
      6: { cellWidth: 20, halign: 'center' },
      7: { cellWidth: 25, halign: 'center' },
      8: { cellWidth: 28, halign: 'center' },
    },
  });

  const finalY = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || 140;
  const printTime = new Date().toLocaleString('id-ID');
  doc.setFontSize(8.5);
  doc.setTextColor(100, 116, 139);
  doc.text(
    `Dicetak otomatis oleh Sistem HadirKu pada ${printTime} · Waktu presensi terkunci pada perangkat pengisi.`,
    14,
    Math.min(196, finalY + 10)
  );

  const safeName = profile.displayName.replace(/[^a-zA-Z0-9_-]/g, '_');
  doc.save(`Laporan_Kehadiran_${safeName}_${monthKey}.pdf`);
}

export function generateAdminRecapPdf(params: {
  records: AttendanceRecord[];
  monthKey: string;
  settings: AttendanceSettings;
}): void {
  const { records, monthKey, settings } = params;
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const monthLabel = formatMonthLabel(monthKey);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(15, 23, 42);
  doc.text(`${settings.organizationName || 'HadirKu'} — Rekapitulasi Seluruh Karyawan`, 14, 16);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(71, 85, 105);
  doc.text(`Periode Laporan: ${monthLabel} · Total Catatan: ${records.length} presensi`, 14, 22);
  doc.line(14, 26, 283, 26);

  const sorted = [...records].sort(
    (a, b) => a.dateKey.localeCompare(b.dateKey) || a.userName.localeCompare(b.userName)
  );

  const rows = sorted.map((r, idx) => [
    String(idx + 1),
    r.dateKey,
    r.userName,
    r.department || '-',
    r.checkInDeviceLocal,
    formatCoordTag(r.checkInLat, r.checkInLng, r.checkInAccuracy),
    r.hasCheckedOut && r.checkOutDeviceLocal ? r.checkOutDeviceLocal : 'Belum',
    r.hasCheckedOut ? formatDuration(r.workDurationMinutes) : '—',
    formatStatusLabel(r.status),
  ]);

  autoTable(doc, {
    startY: 31,
    head: [
      [
        'No',
        'Tanggal',
        'Karyawan',
        'Divisi',
        'Masuk',
        'Tag GPS Masuk',
        'Pulang',
        'Durasi',
        'Status',
      ],
    ],
    body:
      rows.length > 0
        ? rows
        : [['—', '—', 'Belum ada catatan presensi pada bulan ini', '—', '—', '—', '—', '—', '—']],
    theme: 'grid',
    styles: {
      fontSize: 8,
      cellPadding: 2.3,
      textColor: [15, 23, 42],
      lineColor: [226, 232, 240],
      lineWidth: 0.2,
    },
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
  });

  const printTime = new Date().toLocaleString('id-ID');
  const finalY = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || 150;
  doc.setFontSize(8.5);
  doc.setTextColor(100, 116, 139);
  doc.text(`Laporan Admin HadirKu · Dicetak ${printTime}`, 14, Math.min(196, finalY + 10));

  doc.save(`Rekap_Kehadiran_Semua_Karyawan_${monthKey}.pdf`);
}
