import type { ScheduleSnapshot } from '~/types'

export function startOfWeek(d: Date): Date {
  const date = new Date(d);
  date.setHours(0, 0, 0, 0);
  const day = date.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  date.setDate(date.getDate() + diff);
  return date;
}

export function addDays(d: Date, n: number): Date {
  const date = new Date(d);
  date.setDate(date.getDate() + n);
  return date;
}

export function dateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function localDayKey(value: string | Date): string {
  const d = typeof value === "string" ? new Date(value) : value;
  return dateKey(d);
}

/**
 * Parsea una clave local "YYYY-MM-DD" como fecha local.
 * `new Date("YYYY-MM-DD")` se interpreta como UTC y desfasa un día
 * en zonas horarias negativas (p. ej. América).
 */
export function parseDateKey(key: string): Date {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d);
}

export function todayKey(): string {
  return dateKey(new Date());
}

export function isSameDay(a: Date, b: Date): boolean {
  return dateKey(a) === dateKey(b);
}

export function isToday(d: Date): boolean {
  return isSameDay(d, new Date());
}

export function weekDays(d: Date): Date[] {
  const start = startOfWeek(d);
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}

export function shortWeekday(d: Date): string {
  return ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"][
    d.getDay() === 0 ? 6 : d.getDay() - 1
  ];
}

export function monthLabel(d: Date): string {
  return d.toLocaleDateString("es-ES", { month: "long", year: "numeric" });
}

export function startOfMonth(d: Date): Date {
  const date = new Date(d.getFullYear(), d.getMonth(), 1);
  return date;
}

export function addMonths(d: Date, n: number): Date {
  return new Date(d.getFullYear(), d.getMonth() + n, 1);
}

export function isSameMonth(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth();
}

export interface MonthCell {
  key: string;
  date: Date;
  inMonth: boolean;
  isToday: boolean;
}

export function monthGrid(year: number, month: number): MonthCell[] {
  const first = new Date(year, month, 1);
  // La cuadrícula del calendario inicia en domingo (getDay() = 0)
  const gridStart = addDays(first, -first.getDay());
  const cells: MonthCell[] = [];
  for (let i = 0; i < 42; i++) {
    const d = addDays(gridStart, i);
    cells.push({
      key: dateKey(d),
      date: d,
      inMonth: d.getMonth() === month,
      isToday: isToday(d),
    });
  }
  return cells;
}

export const MONTH_NAMES = [
  "Enero",
  "Febrero",
  "Marzo",
  "Abril",
  "Mayo",
  "Junio",
  "Julio",
  "Agosto",
  "Septiembre",
  "Octubre",
  "Noviembre",
  "Diciembre",
];

export const WEEKDAY_HEADERS = [
  "Dom",
  "Lun",
  "Mar",
  "Mié",
  "Jue",
  "Vie",
  "Sáb",
];

const WEEKDAY_NAMES = [
  "Lunes",
  "Martes",
  "Miércoles",
  "Jueves",
  "Viernes",
  "Sábado",
  "Domingo",
];

export function weekdayName(d: Date): string {
  return WEEKDAY_NAMES[d.getDay() === 0 ? 6 : d.getDay() - 1];
}

export function activeDaysForDate(
  key: string,
  scheduleHistory: ScheduleSnapshot[],
  fallbackActiveDays: string[],
): Set<string> {
  if (!scheduleHistory.length) return new Set(fallbackActiveDays);

  let matched: ScheduleSnapshot | null = null;
  let earliest: ScheduleSnapshot = scheduleHistory[0];

  for (const snap of scheduleHistory) {
    if (snap.effectiveFrom < earliest.effectiveFrom) earliest = snap;
    if (snap.effectiveFrom <= key && (!matched || snap.effectiveFrom >= matched.effectiveFrom)) {
      matched = snap;
    }
  }

  return new Set((matched ?? earliest).activeDays);
}

export function currentStreak(
  sessions: { date: string; completed: boolean }[],
  activeDayNames: string[],
  scheduleHistory: ScheduleSnapshot[] = [],
): number {
  if (activeDayNames.length === 0 && scheduleHistory.length === 0) return 0;

  const completedSet = new Set(
    sessions.filter((s) => s.completed).map((s) => localDayKey(s.date)),
  );
  if (completedSet.size === 0) return 0;

  let earliestKey = "";
  for (const key of completedSet) {
    if (!earliestKey || key < earliestKey) earliestKey = key;
  }

  let streak = 0;
  let cursor = new Date();
  cursor.setHours(0, 0, 0, 0);

  if (completedSet.has(dateKey(cursor))) {
    streak++;
  }
  // Si hoy está pendiente (activo o descanso), empezamos a revisar desde ayer
  cursor = addDays(cursor, -1);

  while (true) {
    const key = dateKey(cursor);
    if (key < earliestKey) break;

    if (completedSet.has(key)) {
      streak++;
      cursor = addDays(cursor, -1);
    } else {
      const activeSet = activeDaysForDate(key, scheduleHistory, activeDayNames);
      if (!activeSet.has(weekdayName(cursor))) {
        // Día de descanso vigente en esa fecha — no rompe la racha
        cursor = addDays(cursor, -1);
      } else {
        // Día activo vigente no completado — rompe la racha
        break;
      }
    }
  }
  return streak;
}
