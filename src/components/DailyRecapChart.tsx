import { useMemo, useState } from 'react';
import type { AttendanceRecord } from '../types/attendance';
import { formatDuration } from '../lib/attendanceService';
import { formatCoordTag } from '../lib/gpsService';
import { formatMonthLabel } from '../lib/pdfReportService';

interface DailyRecapChartProps {
  records: AttendanceRecord[];
  monthKey: string;
  targetHours?: number;
}

interface DaySlot {
  day: number;
  dateKey: string;
  record: AttendanceRecord | null;
  hours: number;
}

function getDaysInMonth(monthKey: string): number {
  const [y, m] = monthKey.split('-').map(Number);
  if (!y || !m) return 30;
  return new Date(y, m, 0).getDate();
}

function getBarColor(record: AttendanceRecord | null): string {
  if (!record) return '#e2e8f0';
  if (record.status === 'terlambat') return '#d97706';
  if (!record.hasCheckedOut) return '#2563eb';
  return '#16a34a';
}

function getStatusText(record: AttendanceRecord | null): string {
  if (!record) return 'Tidak ada catatan';
  if (record.status === 'terlambat') return 'Terlambat';
  if (!record.hasCheckedOut) return 'Hadir (Belum Pulang)';
  return 'Tepat Waktu · Selesai';
}

export function DailyRecapChart({
  records,
  monthKey,
  targetHours = 8,
}: DailyRecapChartProps) {
  const daysInMonth = getDaysInMonth(monthKey);

  const daySlots = useMemo<DaySlot[]>(() => {
    const byDate = new Map<string, AttendanceRecord>();
    records.forEach((r) => byDate.set(r.dateKey, r));

    const slots: DaySlot[] = [];
    for (let d = 1; d <= daysInMonth; d++) {
      const dd = String(d).padStart(2, '0');
      const dateKey = `${monthKey}-${dd}`;
      const rec = byDate.get(dateKey) || null;
      const hours = rec
        ? rec.hasCheckedOut
          ? Number((rec.workDurationMinutes / 60).toFixed(2))
          : 2.5 // Visual presence bar for checked-in active day
        : 0;
      slots.push({ day: d, dateKey, record: rec, hours });
    }
    return slots;
  }, [records, monthKey, daysInMonth]);

  const defaultSelected = useMemo(() => {
    const withRec = [...daySlots].reverse().find((s) => s.record !== null);
    return withRec ? withRec.dateKey : daySlots[0]?.dateKey || '';
  }, [daySlots]);

  const [selectedDateKey, setSelectedDateKey] = useState<string>(defaultSelected);

  const activeSlot =
    daySlots.find((s) => s.dateKey === selectedDateKey) ||
    daySlots.find((s) => s.record !== null) ||
    daySlots[0];

  const maxY = 12;
  const chartW = 860;
  const chartH = 220;
  const padLeft = 36;
  const padRight = 14;
  const padTop = 14;
  const padBottom = 26;
  const plotW = chartW - padLeft - padRight;
  const plotH = chartH - padTop - padBottom;
  const stepX = plotW / daysInMonth;
  const barW = Math.max(8, Math.min(18, stepX * 0.62));
  const targetY = padTop + plotH - (Math.min(targetHours, maxY) / maxY) * plotH;

  return (
    <section className="bg-white border border-slate-200 rounded-xl p-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Grafik Rekapitulasi Data Harian
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Periode {formatMonthLabel(monthKey)} · Jam kerja per hari (klik batang tanggal untuk detail)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-emerald-600 inline-block" />
            <span>Tepat Waktu</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-amber-600 inline-block" />
            <span>Terlambat</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-blue-600 inline-block" />
            <span>Sedang Bekerja</span>
          </span>
        </div>
      </div>

      <div className="mt-4 overflow-x-auto">
        <svg
          viewBox={`0 0 ${chartW} ${chartH}`}
          className="w-full min-w-[640px] h-56 select-none"
          role="img"
          aria-label={`Grafik kehadiran harian ${formatMonthLabel(monthKey)}`}
        >
          {/* Horizontal grid lines */}
          {[0, 4, 8, 12].map((hr) => {
            const y = padTop + plotH - (hr / maxY) * plotH;
            return (
              <g key={hr}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={chartW - padRight}
                  y2={y}
                  stroke="#f1f5f9"
                  strokeWidth="1"
                />
                <text
                  x={padLeft - 8}
                  y={y + 3}
                  textAnchor="end"
                  className="fill-slate-400 text-[10px] font-mono"
                >
                  {hr}j
                </text>
              </g>
            );
          })}

          {/* Target hours dashed line */}
          <line
            x1={padLeft}
            y1={targetY}
            x2={chartW - padRight}
            y2={targetY}
            stroke="#94a3b8"
            strokeWidth="1"
            strokeDasharray="4 4"
          />
          <text
            x={chartW - padRight}
            y={targetY - 4}
            textAnchor="end"
            className="fill-slate-500 text-[9.5px] font-mono"
          >
            Target {targetHours}j
          </text>

          {/* Daily Bars */}
          {daySlots.map((slot, idx) => {
            const cx = padLeft + idx * stepX + stepX / 2;
            const x = cx - barW / 2;
            const valHours = Math.min(maxY, slot.hours);
            const barH = slot.record ? Math.max(8, (valHours / maxY) * plotH) : 3;
            const y = padTop + plotH - barH;
            const isSelected = activeSlot?.dateKey === slot.dateKey;

            return (
              <g
                key={slot.dateKey}
                onClick={() => setSelectedDateKey(slot.dateKey)}
                onMouseEnter={() => setSelectedDateKey(slot.dateKey)}
                className="cursor-pointer"
              >
                {/* Hit target */}
                <rect
                  x={padLeft + idx * stepX}
                  y={padTop}
                  width={stepX}
                  height={plotH + 18}
                  fill={isSelected ? '#f8fafc' : 'transparent'}
                />
                <rect
                  x={x}
                  y={y}
                  width={barW}
                  height={barH}
                  rx={2.5}
                  fill={getBarColor(slot.record)}
                  opacity={isSelected ? 1 : slot.record ? 0.85 : 0.65}
                  stroke={isSelected ? '#0f172a' : 'none'}
                  strokeWidth={isSelected ? 1.2 : 0}
                />
                {(slot.day === 1 || slot.day % 2 === 1 || slot.day === daysInMonth) && (
                  <text
                    x={cx}
                    y={chartH - 6}
                    textAnchor="middle"
                    className={`text-[9.5px] font-mono ${
                      isSelected ? 'fill-slate-900 font-semibold' : 'fill-slate-400'
                    }`}
                  >
                    {String(slot.day).padStart(2, '0')}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>

      {/* Selected Day Detail Bar */}
      {activeSlot && (
        <div className="mt-3 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-3 text-slate-700">
            <span className="font-mono font-semibold text-slate-900 tabular-nums">
              {activeSlot.dateKey}
            </span>
            <span aria-hidden="true" className="text-slate-300">·</span>
            <span className="font-medium">{getStatusText(activeSlot.record)}</span>
            {activeSlot.record && (
              <>
                <span aria-hidden="true" className="text-slate-300">·</span>
                <span className="font-mono tabular-nums">
                  Masuk {activeSlot.record.checkInDeviceLocal}
                </span>
                <span aria-hidden="true" className="text-slate-300">·</span>
                <span className="font-mono tabular-nums">
                  Pulang{' '}
                  {activeSlot.record.hasCheckedOut && activeSlot.record.checkOutDeviceLocal
                    ? activeSlot.record.checkOutDeviceLocal
                    : '—'}
                </span>
                <span aria-hidden="true" className="text-slate-300">·</span>
                <span className="font-mono tabular-nums font-medium text-slate-900">
                  Durasi{' '}
                  {activeSlot.record.hasCheckedOut
                    ? formatDuration(activeSlot.record.workDurationMinutes)
                    : 'Aktif'}
                </span>
              </>
            )}
          </div>

          {activeSlot.record && (
            <span className="font-mono text-[11px] text-slate-500 tabular-nums">
              GPS: {formatCoordTag(activeSlot.record.checkInLat, activeSlot.record.checkInLng, activeSlot.record.checkInAccuracy)}
            </span>
          )}
        </div>
      )}
    </section>
  );
}
