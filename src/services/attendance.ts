import { AttendanceRecord, Subject } from '../types';
import {
  getAttendancePercentage,
  getBunkBudget,
  getClassesNeededToReach75,
  getThreshold,
} from './calculations';

export const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const JS_DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export const dayNameOf = (date: Date) => JS_DAY_NAMES[date.getDay()];

export const sameDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

/** Normalised key for a timetable time string, used to tie a mark to its period. */
export const slotKey = (time: string) => (time || '').replace(/\s+/g, '').toUpperCase();

/**
 * Start of a period in minutes after midnight, or null if it can't be read.
 * Handles "09:00-09:55AM", "1:00 - 1:50 PM", "14:00-14:50". Times without AM/PM before 7:00
 * are read as afternoon, since college classes don't start before 7 AM.
 */
export function startMinutes(time: string): number | null {
  if (!time) return null;
  const normalized = time.toUpperCase().replace(/\s+/g, '');
  const match = normalized.match(/(\d{1,2})[:.](\d{2})/);
  if (!match) return null;
  let hours = parseInt(match[1], 10);
  const minutes = parseInt(match[2], 10);
  const startPart = normalized.split(/[-–]/)[0];
  const ampm = /PM/.test(startPart) ? 'PM' : /AM/.test(startPart) ? 'AM' : /PM/.test(normalized) ? 'PM' : /AM/.test(normalized) ? 'AM' : null;
  if (ampm === 'PM' && hours < 12) {
    // "11:00-12:50PM": a PM suffix on the range shouldn't push an 11 o'clock start to 23:00
    if (!(hours >= 8 && hours <= 11 && !/PM/.test(startPart))) hours += 12;
  } else if (ampm === 'AM' && hours === 12) {
    hours = 0;
  } else if (!ampm && hours < 7) {
    hours += 12;
  }
  return hours * 60 + minutes;
}

/** End of a period ("09:00-09:55AM" -> 595), or null if the time has no end. Always after the start. */
export function endMinutes(time: string): number | null {
  const start = startMinutes(time);
  const m = (time || '').replace(/\s+/g, '').match(/[-–](\d{1,2})[:.](\d{2})/);
  if (start === null || !m) return null;
  let end = parseInt(m[1], 10) * 60 + parseInt(m[2], 10);
  if (end <= start) end += 720; // "1:00 - 1:50 PM" style ranges where only the start was moved to PM
  return end > start ? end : null;
}

export const formatMinutes = (mins: number) => {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
};

/** Labs and practicals are marked once per day, however many periods they span. */
export const isLab = (s: Pick<Subject, 'name' | 'code'>) =>
  /\b(lab|labs|laboratory|practical|practicals)\b/i.test(s.name || '') || /(-P|\(P\))$/i.test((s.code || '').trim());

export const kindLabel = (s: Pick<Subject, 'name' | 'code'>) => {
  if (isLab(s)) return 'Lab';
  if (/\btutorial\b/i.test(s.name) || /(-T|\(T\))$/i.test(s.code.trim())) return 'Tutorial';
  return 'Theory';
};

/** Course name without the " - Lecture" / " - Lab" suffix the parser adds. */
export const courseName = (name: string) =>
  (name || '').replace(/\s*[-–]\s*(lecture|tutorial|lab|practical)s?\s*$/i, '').trim() || name;

export const recordDate = (r: AttendanceRecord) => new Date(r.date);

export interface RegisterRow {
  key: string;
  code: string;
  name: string;
  kind: string;
  teacher: string;
  /** e.g. "09:00" or "10:00–11:50" for a merged lab */
  timeLabel: string;
  startMin: number | null;
  /** End of the period (or of the whole lab block) */
  endMin: number | null;
  /** slot key for theory periods; null for labs and extra classes */
  slot: string | null;
  lab: boolean;
  extra: boolean;
  subject: Subject;
  record?: AttendanceRecord;
}

/**
 * The register for one date: every scheduled period, in time order, with its mark (if any).
 * Theory periods each get their own row; a lab's periods merge into one row.
 * Marks for courses not on that day's timetable show up as extra rows.
 */
export function buildRegister(subjects: Subject[], records: AttendanceRecord[], date: Date): RegisterRow[] {
  const dayName = dayNameOf(date).toLowerCase();
  const tiles = subjects
    .filter((s) => s.days.some((d) => d.toLowerCase() === dayName))
    .sort((a, b) => (startMinutes(a.time) ?? 9999) - (startMinutes(b.time) ?? 9999));

  const rows: RegisterRow[] = [];
  const labRows = new Map<string, RegisterRow>();
  for (const t of tiles) {
    const lab = isLab(t);
    const start = startMinutes(t.time);
    if (lab) {
      const existing = labRows.get(t.code);
      if (existing) {
        // Extend the merged lab row's time range to this period's end
        const end = endMinutes(t.time);
        if (end !== null && (existing.endMin === null || end > existing.endMin)) existing.endMin = end;
        const first = existing.timeLabel.split('–')[0];
        if (existing.endMin !== null) existing.timeLabel = `${first}–${formatMinutes(existing.endMin)}`;
        continue;
      }
      const row: RegisterRow = {
        key: `lab-${t.code}`,
        code: t.code,
        name: courseName(t.name),
        kind: kindLabel(t),
        teacher: t.teacher,
        timeLabel: start !== null ? formatMinutes(start) : '',
        startMin: start,
        endMin: endMinutes(t.time),
        slot: null,
        lab: true,
        extra: false,
        subject: t,
      };
      labRows.set(t.code, row);
      rows.push(row);
    } else {
      rows.push({
        key: t.id,
        code: t.code,
        name: courseName(t.name),
        kind: kindLabel(t),
        teacher: t.teacher,
        timeLabel: start !== null ? formatMinutes(start) : '',
        startMin: start,
        endMin: endMinutes(t.time),
        slot: slotKey(t.time),
        lab: false,
        extra: false,
        subject: t,
      });
    }
  }

  const dayRecords = records.filter((r) => sameDay(recordDate(r), date));

  // Attach marks per course
  const codes = new Set(rows.map((r) => r.code));
  for (const code of codes) {
    const codeRows = rows.filter((r) => r.code === code);
    const unclaimed = dayRecords.filter((r) => r.subjectCode === code);
    if (codeRows[0].lab) {
      codeRows[0].record = unclaimed[0];
      continue;
    }
    // 1. explicit slot, 2. time of day equals period start, 3. leftovers (older marks) in time order
    for (const row of codeRows) {
      const idx = unclaimed.findIndex((r) => r.slot && r.slot === row.slot);
      if (idx >= 0) row.record = unclaimed.splice(idx, 1)[0];
    }
    for (const row of codeRows) {
      if (row.record || row.startMin === null) continue;
      const idx = unclaimed.findIndex((r) => {
        if (r.slot) return false;
        const d = recordDate(r);
        return d.getHours() * 60 + d.getMinutes() === row.startMin;
      });
      if (idx >= 0) row.record = unclaimed.splice(idx, 1)[0];
    }
    for (const row of codeRows) {
      if (!row.record && unclaimed.length) row.record = unclaimed.shift();
    }
  }

  // Marks for courses that aren't on this day's timetable (extra classes)
  for (const r of dayRecords) {
    if (codes.has(r.subjectCode)) continue;
    const subject = subjects.find((s) => s.code === r.subjectCode);
    if (!subject) continue;
    const d = recordDate(r);
    rows.push({
      key: `extra-${r.id}`,
      code: r.subjectCode,
      name: courseName(subject.name),
      kind: kindLabel(subject),
      teacher: subject.teacher,
      timeLabel: formatMinutes(d.getHours() * 60 + d.getMinutes()),
      startMin: null,
      endMin: null,
      slot: null,
      lab: isLab(subject),
      extra: true,
      subject,
      record: r,
    });
  }
  return rows;
}

export interface CourseSummary {
  code: string;
  name: string;
  kind: string;
  teacher: string;
  lab: boolean;
  tiles: Subject[];
  perWeek: number;
  threshold: number;
  present: number;
  total: number;
  pct: number;
  canSkip: number;
  need: number;
  initialPresent: number;
  initialAbsent: number;
  hasData: boolean;
  belowTarget: boolean;
}

export function summarizeCourse(code: string, subjects: Subject[], records: AttendanceRecord[]): CourseSummary {
  const tiles = subjects.filter((s) => s.code === code);
  const rep = tiles[0];
  const initialPresent = rep?.initialPresent || 0;
  const initialAbsent = rep?.initialAbsent || 0;
  const threshold = getThreshold(rep);
  let present = initialPresent;
  let total = initialPresent + initialAbsent;
  for (const r of records) {
    if (r.subjectCode !== code) continue;
    if (r.status === 'Present') { present++; total++; }
    else if (r.status === 'Absent') total++;
  }
  const lab = rep ? isLab(rep) : false;
  const perWeek = lab ? new Set(tiles.flatMap((t) => t.days.map((d) => d.toLowerCase()))).size : tiles.reduce((n, t) => n + t.days.length, 0);
  const pct = getAttendancePercentage(code, records, initialPresent, initialAbsent);
  return {
    code,
    name: courseName(rep?.name || code),
    kind: rep ? kindLabel(rep) : 'Theory',
    teacher: rep?.teacher || '',
    lab,
    tiles,
    perWeek,
    threshold,
    present,
    total,
    pct,
    canSkip: getBunkBudget(code, records, initialPresent, initialAbsent, threshold),
    need: getClassesNeededToReach75(code, records, initialPresent, initialAbsent, threshold),
    initialPresent,
    initialAbsent,
    hasData: total > 0,
    belowTarget: total > 0 && pct < threshold,
  };
}

export function summarizeCourses(subjects: Subject[], records: AttendanceRecord[]): CourseSummary[] {
  const codes: string[] = [];
  for (const s of subjects) if (!codes.includes(s.code)) codes.push(s.code);
  return codes.map((c) => summarizeCourse(c, subjects, records));
}

/** One plain line about where a course stands. Wording: UI-MASTER-PROMPT.md section 9. */
export function statusLine(c: CourseSummary): string {
  if (!c.hasData) return 'No classes marked yet';
  if (!c.belowTarget) {
    if (!Number.isFinite(c.canSkip)) return 'No target set';
    if (c.canSkip === 0) return 'No skips left';
    return `Can skip ${c.canSkip} more`;
  }
  if (!Number.isFinite(c.need)) return `Can't reach ${c.threshold}% any more`;
  return `Attend the next ${c.need} to reach ${c.threshold}%`;
}

/** One decimal place, rounded down so 74.96% never shows as 75.0%. */
export const formatPct = (c: Pick<CourseSummary, 'hasData' | 'pct'>) =>
  c.hasData ? `${(Math.floor(c.pct * 10) / 10).toFixed(1)}%` : '–';

/** Attendance across every course, counting each class once. */
export function overall(courses: CourseSummary[]) {
  const present = courses.reduce((n, c) => n + c.present, 0);
  const total = courses.reduce((n, c) => n + c.total, 0);
  return { present, total, hasData: total > 0, pct: total > 0 ? (present / total) * 100 : 0 };
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/**
 * The answer sentence on Today: the single most urgent fact.
 * Order: unmarked classes on the chosen day, then a course below target, then the most room to skip.
 * `focus` is the course the sentence names, if any (tapping the panel opens it).
 */
export function answerFor(
  courses: CourseSummary[],
  dayRows: RegisterRow[],
  dayLabel: string,
  isToday: boolean,
  isFuture: boolean
): { answer: string; focus?: string } {
  if (courses.length === 0) return { answer: 'Add your timetable to start marking classes.' };

  const unmarked = isFuture ? 0 : dayRows.filter((r) => !r.record).length;
  if (unmarked > 0) {
    const when = isToday ? 'today' : `on ${dayLabel}`;
    return unmarked === dayRows.length
      ? { answer: `${plural(dayRows.length, 'class', 'classes')} ${when}, none marked yet.` }
      : { answer: `${unmarked} of ${dayRows.length} classes ${when} still to mark.` };
  }

  const below = courses.filter((c) => c.belowTarget);
  if (below.length > 0) {
    const reachable = below.filter((c) => Number.isFinite(c.need));
    if (reachable.length > 0) {
      const c = reachable.reduce((a, b) => (b.need > a.need ? b : a));
      return { answer: `Attend the next ${plural(c.need, `${c.name} class`, `${c.name} classes`)} to get back to ${c.threshold}%.`, focus: c.code };
    }
    const c = below[0];
    return { answer: `${c.name} can't reach ${c.threshold}% any more.`, focus: c.code };
  }

  const marked = courses.filter((c) => c.hasData);
  if (marked.length === 0) return { answer: 'Mark each class as it ends, and this will tell you where you stand.' };

  const targets = new Set(courses.map((c) => c.threshold));
  const target = targets.size === 1 ? `${[...targets][0]}%` : 'target';
  const every = courses.length === 1 ? 'your course' : `all ${courses.length} courses`;
  if (dayRows.length > 0 && !isFuture) {
    return { answer: `All ${plural(dayRows.length, 'class', 'classes')} marked. You're above ${target} in ${every}.` };
  }
  const roomy = marked.filter((c) => Number.isFinite(c.canSkip)).sort((a, b) => b.canSkip - a.canSkip)[0];
  if (roomy && roomy.canSkip > 0) {
    return {
      answer: `You're above ${target} in ${every}. ${roomy.name} has the most room: ${plural(roomy.canSkip, 'class', 'classes')}.`,
      focus: roomy.code,
    };
  }
  return { answer: `You're above ${target} in ${every}, with no skips to spare.` };
}

/** Local date at the given minutes after midnight (noon if unknown), as ISO. */
export function markDateISO(day: Date, minutes: number | null) {
  const d = new Date(day.getFullYear(), day.getMonth(), day.getDate(), 12, 0, 0, 0);
  if (minutes !== null) d.setHours(Math.floor(minutes / 60), minutes % 60);
  return d.toISOString();
}
