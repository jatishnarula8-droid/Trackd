import { AttendanceRecord, Subject } from '../types';

export const DEFAULT_THRESHOLD = 75;

/** Resolve a subject's target percentage, falling back to 75% for missing/invalid values. */
export function getThreshold(subject?: Pick<Subject, 'threshold'> | null): number {
  const t = Number(subject?.threshold);
  return Number.isFinite(t) && t > 0 && t <= 100 ? t : DEFAULT_THRESHOLD;
}

function getCounts(
  subjectCode: string,
  records: AttendanceRecord[],
  initialPresent: number,
  initialAbsent: number
) {
  let present = initialPresent;
  let absent = initialAbsent;
  for (const r of records) {
    if (r.subjectCode !== subjectCode) continue;
    if (r.status === 'Present') present++;
    else if (r.status === 'Absent') absent++;
  }
  return { present, total: present + absent };
}

/**
 * Filter records by subjectCode, exclude Cancelled,
 * then divide Present count by total (Present + Absent) * 100.
 * Returns 0 if no records.
 */
export function getAttendancePercentage(
  subjectCode: string,
  records: AttendanceRecord[],
  initialPresent: number = 0,
  initialAbsent: number = 0
): number {
  const { present, total } = getCounts(subjectCode, records, initialPresent, initialAbsent);
  if (total === 0) return 0;
  return (present / total) * 100;
}

/**
 * Number of consecutive classes that must be attended to reach `threshold`%.
 * Returns 0 if already at/above the threshold, Infinity if the threshold is unreachable
 * (e.g. 100% target after any absence).
 */
export function getClassesNeededToReach75(
  subjectCode: string,
  records: AttendanceRecord[],
  initialPresent: number = 0,
  initialAbsent: number = 0,
  threshold: number = DEFAULT_THRESHOLD
): number {
  const { present, total } = getCounts(subjectCode, records, initialPresent, initialAbsent);
  if (total === 0) return threshold > 0 ? 1 : 0;
  if (present * 100 >= threshold * total) return 0;
  if (threshold >= 100) return Infinity;
  // Smallest n with (present + n) / (total + n) >= threshold / 100
  return Math.max(0, Math.ceil((threshold * total - 100 * present) / (100 - threshold)));
}

/**
 * Number of classes that can be skipped while staying at/above `threshold`%.
 * Returns 0 if currently below the threshold, Infinity if the threshold is 0.
 */
export function getBunkBudget(
  subjectCode: string,
  records: AttendanceRecord[],
  initialPresent: number = 0,
  initialAbsent: number = 0,
  threshold: number = DEFAULT_THRESHOLD
): number {
  const { present, total } = getCounts(subjectCode, records, initialPresent, initialAbsent);
  if (total === 0) return 0;
  if (present * 100 < threshold * total) return 0;
  if (threshold <= 0) return Infinity;
  // Largest b with present / (total + b) >= threshold / 100
  return Math.max(0, Math.floor((100 * present) / threshold - total + 1e-9));
}
