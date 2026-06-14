export interface AttendanceRecord {
  /** The unique ID of the record, typically epoch timestamp */
  id: string;
  /** The subject code */
  subjectCode: string;
  /** ISO date string for when the attendance was taken */
  date: string;
  /** Status: 'Present', 'Absent', or 'Cancelled' */
  status: 'Present' | 'Absent' | 'Cancelled';
}

export interface Subject {
  /** Unique ID */
  id: string;
  name: string;
  code: string;
  teacher: string;
  days: string[];
  time: string;
  /** Target percentage, e.g., 75 */
  threshold: number;
  /** Optional initial attendance counts for mid-semester setup */
  initialPresent?: number;
  initialAbsent?: number;
}
