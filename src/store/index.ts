import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Subject, AttendanceRecord } from '../types';

interface UserProfile {
  userName: string;
  branch: string;
  year: string;
  semester: string;
  section: string;
}

interface AppState {
  isFirstLaunch: boolean;
  userProfile: UserProfile | null;
  subjects: Subject[];
  attendanceRecords: AttendanceRecord[];

  setFirstLaunch: (val: boolean) => void;
  setUserProfile: (profile: UserProfile) => void;
  addSubject: (subject: Subject) => void;
  setSubjects: (subjects: Subject[]) => void;
  updateSubject: (updated: Subject) => void;
  deleteSubject: (id: string) => void;

  addAttendanceRecord: (record: AttendanceRecord) => void;
  deleteAttendanceRecord: (id: string) => void;
  toggleAttendance: (subjectCode: string, dateStr: string, status: 'Present' | 'Absent') => void;
  resetStore: () => void;
}

export const useAppStore = create<AppState>()(
  persist(
    (set) => ({
      isFirstLaunch: true,
      userProfile: null,
      subjects: [],
      attendanceRecords: [],

      setFirstLaunch: (val) => set({ isFirstLaunch: val }),

      setUserProfile: (profile) => set({ userProfile: profile }),

      addSubject: (subject) => set((state) => ({ subjects: [...state.subjects, subject] })),

      setSubjects: (subjects) => set({ subjects }),

      updateSubject: (updated) => set((state) => ({
        subjects: state.subjects.map(s => s.id === updated.id ? updated : s)
      })),

      deleteSubject: (id) => set((state) => ({
        subjects: state.subjects.filter(s => s.id !== id),
        attendanceRecords: state.attendanceRecords.filter(r => r.subjectCode !== state.subjects.find(s => s.id === id)?.code)
      })),

      addAttendanceRecord: (record) => set((state) => ({
        attendanceRecords: [...state.attendanceRecords, record]
      })),

      deleteAttendanceRecord: (id) => set((state) => ({
        attendanceRecords: state.attendanceRecords.filter(r => r.id !== id)
      })),

      toggleAttendance: (subjectCode, dateStr, status) => set((state) => {
        const targetDate = new Date(dateStr);
        const targetYear = targetDate.getFullYear();
        const targetMonth = targetDate.getMonth();
        const targetDay = targetDate.getDate();

        const match = (r: AttendanceRecord) => {
          const d = new Date(r.date);
          return r.subjectCode === subjectCode &&
                 d.getFullYear() === targetYear &&
                 d.getMonth() === targetMonth &&
                 d.getDate() === targetDay;
        };

        const existing = state.attendanceRecords.find(match);
        const filteredRecords = state.attendanceRecords.filter(r => !match(r));

        const newRecords = [...filteredRecords];
        if (!existing || existing.status !== status) {
          newRecords.push({
            id: Date.now().toString() + Math.random().toString(),
            subjectCode,
            date: dateStr,
            status
          });
        }

        return { attendanceRecords: newRecords };
      }),

      resetStore: () => set({
        isFirstLaunch: true,
        userProfile: null,
        subjects: [],
        attendanceRecords: []
      }),
    }),
    {
      name: 'attendance-storage',
      storage: createJSONStorage(() => AsyncStorage),
    }
  )
);
