export type AttendanceStatus = 'Present' | 'Absent' | 'Cancelled';

export interface AttendanceRecord {
  /** The unique ID of the record */
  id: string;
  /** The subject code */
  subjectCode: string;
  /** ISO date string. For timetable classes the time part is the period's start time. */
  date: string;
  /** 'Cancelled' = no class held; it counts as neither present nor absent. */
  status: AttendanceStatus;
  /**
   * The timetable period this mark belongs to (normalised time string, e.g. "09:00-09:55AM").
   * Theory periods are counted separately; labs share one mark per day and leave this empty.
   */
  slot?: string | null;
}

export interface Subject {
  /** Unique ID. A course held on several days/periods has one Subject ("tile") per period. */
  id: string;
  name: string;
  code: string;
  teacher: string;
  days: string[];
  time: string;
  /** Target percentage, e.g., 75 */
  threshold: number;
  /** Classes attended / missed before the student started using the app */
  initialPresent?: number;
  initialAbsent?: number;
}
