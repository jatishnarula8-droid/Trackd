import { AttendanceRecord } from '../types';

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
  const subjRecords = records.filter(r => r.subjectCode === subjectCode);
  const present = subjRecords.filter(r => r.status === 'Present').length + initialPresent;
  const absent = subjRecords.filter(r => r.status === 'Absent').length + initialAbsent;
  const total = present + absent;
  
  if (total === 0) return 0;
  return (present / total) * 100;
}

/**
 * If already at or above 75%, return 0.
 * Otherwise, keep adding 1 to both present and total in a loop until percentage hits 75.
 * Return how many classes are needed to attend.
 */
export function getClassesNeededToReach75(
  subjectCode: string, 
  records: AttendanceRecord[], 
  initialPresent: number = 0, 
  initialAbsent: number = 0
): number {
  const currentPercentage = getAttendancePercentage(subjectCode, records, initialPresent, initialAbsent);
  if (currentPercentage >= 75) return 0;
  
  const subjRecords = records.filter(r => r.subjectCode === subjectCode);
  let present = subjRecords.filter(r => r.status === 'Present').length + initialPresent;
  let absent = subjRecords.filter(r => r.status === 'Absent').length + initialAbsent;
  let total = present + absent;
  
  let needed = 0;
  let simulatedPercentage = total === 0 ? 0 : (present / total) * 100;
  
  while (simulatedPercentage < 75) {
    needed++;
    present++;
    total++;
    simulatedPercentage = (present / total) * 100;
  }
  
  return needed;
}

/**
 * If below 75%, return 0.
 * Otherwise, keep adding 1 to total (simulating an absent class) in a loop 
 * until percentage would drop below 75.
 * Return how many classes can be safely skipped.
 */
export function getBunkBudget(
  subjectCode: string, 
  records: AttendanceRecord[], 
  initialPresent: number = 0, 
  initialAbsent: number = 0
): number {
  const currentPercentage = getAttendancePercentage(subjectCode, records, initialPresent, initialAbsent);
  if (currentPercentage < 75) return 0;
  
  const subjRecords = records.filter(r => r.subjectCode === subjectCode);
  let present = subjRecords.filter(r => r.status === 'Present').length + initialPresent;
  let absent = subjRecords.filter(r => r.status === 'Absent').length + initialAbsent;
  let total = present + absent;
  
  if (total === 0) return 0;
  
  let budget = 0;
  
  while (true) {
    const nextTotal = total + 1;
    const nextPercentage = (present / nextTotal) * 100;
    
    if (nextPercentage < 75) {
      break;
    }
    
    budget++;
    total = nextTotal;
  }
  
  return budget;
}
