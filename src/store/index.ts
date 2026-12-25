import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Subject, AttendanceRecord, AttendanceStatus } from '../types';
import { supabase } from '../services/supabase';
import { markDateISO } from '../services/attendance';

export interface UserProfile {
  userName: string;
  branch: string;
  year: string;
  semester: string;
  section: string;
  /** Default attendance target for new courses (75, 80 or 85). Kept on this phone only. */
  target?: number;
}

export interface MarkInput {
  code: string;
  day: Date;
  /** Period start in minutes after midnight (stored as the mark's time of day) */
  startMin: number | null;
  /** Period key for theory classes; null for labs and extra classes */
  slot: string | null;
  existing?: AttendanceRecord;
  status: AttendanceStatus;
}

interface AppState {
  isFirstLaunch: boolean;
  /** The server's is_premium flag. Use selectHasPremium, which also checks the end date. */
  isPremium: boolean;
  /** When Premium ends (ISO). null = no end date recorded. */
  premiumUntil: string | null;
  userProfile: UserProfile | null;
  subjects: Subject[];
  attendanceRecords: AttendanceRecord[];

  setFirstLaunch: (val: boolean) => void;
  setPremium: (val: boolean, until?: string | null) => void;
  setUserProfile: (profile: UserProfile) => void;
  setSubjects: (subjects: Subject[], syncToDB?: boolean) => void;
  updateSubject: (updated: Subject) => void;
  setAttendanceRecords: (records: AttendanceRecord[]) => void;
  /** Mark a class. Tapping the mark that's already set clears it. */
  setMark: (input: MarkInput) => void;
  /** Replace local data with the signed-in user's cloud copy. Returns false if offline/failed. */
  loadFromServer: () => Promise<boolean>;
  /** Clears local state AND the signed-in user's subjects/attendance in Supabase. */
  wipeAllData: () => Promise<void>;
  /** Clears all per-user local state, including premium status, on sign-out. */
  clearForSignOut: () => void;
}

const subjectRow = (sub: Subject, userId: string) => ({
  id: sub.id,
  user_id: userId,
  name: sub.name,
  code: sub.code,
  teacher: sub.teacher || '',
  days: sub.days || [],
  time: sub.time || '',
  threshold: sub.threshold,
  initial_present: sub.initialPresent || 0,
  initial_absent: sub.initialAbsent || 0,
});

// Set when the attendance_records table has no `slot` column yet, so we stop sending it.
let slotColumnMissing = false;

async function upsertRecordRemote(rec: AttendanceRecord) {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session?.user) return;
  const base = {
    id: rec.id,
    user_id: session.user.id,
    subject_code: rec.subjectCode,
    date: rec.date,
    status: rec.status,
  };
  if (!slotColumnMissing) {
    const { error } = await supabase.from('attendance_records').upsert({ ...base, slot: rec.slot ?? null });
    if (!error) return;
    const missingColumn = error.code === 'PGRST204' || error.code === '42703' || /slot/i.test(error.message || '');
    if (!missingColumn) {
      console.error('Error syncing attendance record:', error);
      return;
    }
    slotColumnMissing = true;
  }
  const { error } = await supabase.from('attendance_records').upsert(base);
  if (error) console.error('Error syncing attendance record:', error);
}

async function deleteRecordRemote(id: string) {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session?.user) return;
  const { error } = await supabase.from('attendance_records').delete().eq('id', id);
  if (error) console.error('Error deleting attendance record in DB:', error);
}

/** Premium lasts one semester (5 months); it's active while the end date is in the future. */
export const PREMIUM_MONTHS = 5;

export function premiumActive(isPremium: boolean, premiumUntil: string | null, now = Date.now()): boolean {
  if (!isPremium) return false;
  if (!premiumUntil) return true; // older accounts with no end date recorded
  const end = Date.parse(premiumUntil);
  return Number.isNaN(end) || end > now;
}

export const selectHasPremium = (s: { isPremium: boolean; premiumUntil: string | null }) =>
  premiumActive(s.isPremium, s.premiumUntil);

/** "14 May 2027" */
export const formatPremiumDate = (iso: string) =>
  new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });

const newId = () => `${Date.now()}${Math.random().toString().slice(2, 10)}`;

export const useAppStore = create<AppState>()(
  persist(
    (set, get) => ({
      isFirstLaunch: true,
      isPremium: false,
      premiumUntil: null,
      userProfile: null,
      subjects: [],
      attendanceRecords: [],

      setFirstLaunch: (val) => set({ isFirstLaunch: val }),
      setPremium: (val, until = null) => set({ isPremium: val, premiumUntil: until }),
      setUserProfile: (profile) => set({ userProfile: profile }),

      setSubjects: (subjects, syncToDB = false) => {
        set({ subjects });
        if (!syncToDB) return;
        supabase.auth.getSession().then(async ({ data: { session } }) => {
          if (!session?.user) return;
          const userId = session.user.id;
          // Upsert first, then remove stale rows, so a failed write never leaves the server empty.
          if (subjects.length > 0) {
            const { error } = await supabase.from('subjects').upsert(subjects.map((s) => subjectRow(s, userId)));
            if (error) {
              console.error('Error syncing subjects to DB:', error);
              return;
            }
          }
          let staleDelete = supabase.from('subjects').delete().eq('user_id', userId);
          if (subjects.length > 0) {
            // Quote ids: PostgREST treats '.' and ',' as reserved inside in.(...) lists.
            const idList = subjects.map((s) => `"${s.id.replace(/"/g, '')}"`).join(',');
            staleDelete = staleDelete.not('id', 'in', `(${idList})`);
          }
          const { error: deleteError } = await staleDelete;
          if (deleteError) console.error('Error removing stale subjects in DB:', deleteError);
        });
      },

      updateSubject: (updated) => {
        set((state) => ({ subjects: state.subjects.map((s) => (s.id === updated.id ? updated : s)) }));
        supabase.auth.getSession().then(({ data: { session } }) => {
          if (!session?.user) return;
          supabase
            .from('subjects')
            .upsert(subjectRow(updated, session.user.id))
            .then(({ error }) => {
              if (error) console.error('Error syncing updated subject:', error);
            });
        });
      },

      setAttendanceRecords: (records) => set({ attendanceRecords: records }),

      setMark: ({ code, day, startMin, slot, existing, status }) => {
        if (existing && existing.status === status) {
          set((state) => ({ attendanceRecords: state.attendanceRecords.filter((r) => r.id !== existing.id) }));
          deleteRecordRemote(existing.id);
          return;
        }
        const rec: AttendanceRecord = existing
          ? { ...existing, status }
          : { id: newId(), subjectCode: code, date: markDateISO(day, startMin), status, slot };
        set((state) => ({
          attendanceRecords: existing
            ? state.attendanceRecords.map((r) => (r.id === existing.id ? rec : r))
            : [...state.attendanceRecords, rec],
        }));
        upsertRecordRemote(rec);
      },

      loadFromServer: async () => {
        const { data: { session } } = await supabase.auth.getSession();
        if (!session?.user) return false;
        const userId = session.user.id;
        try {
          const [profileRes, subjectsRes, recordsRes] = await Promise.all([
            supabase.from('profiles').select('*').eq('id', userId).maybeSingle(),
            supabase.from('subjects').select('*').eq('user_id', userId),
            supabase.from('attendance_records').select('*').eq('user_id', userId),
          ]);
          const profile = profileRes.data;
          if (profile) {
            set({ isPremium: !!profile.is_premium, premiumUntil: profile.premium_until ?? null });
            if (profile.name) {
              set({
                userProfile: {
                  userName: profile.name,
                  branch: profile.branch || '',
                  section: profile.section || '',
                  year: 'N.A.',
                  semester: 'N.A.',
                  target: get().userProfile?.target,
                },
              });
            }
          }
          if (subjectsRes.data) {
            set({
              subjects: subjectsRes.data.map((item: any) => ({
                id: item.id,
                name: item.name,
                code: item.code,
                teacher: item.teacher || '',
                days: item.days || [],
                time: item.time || '',
                threshold: item.threshold,
                initialPresent: item.initial_present,
                initialAbsent: item.initial_absent,
              })),
            });
          }
          if (recordsRes.data) {
            set({
              attendanceRecords: recordsRes.data.map((item: any) => ({
                id: item.id,
                subjectCode: item.subject_code,
                date: item.date,
                status: item.status,
                slot: item.slot ?? null,
              })),
            });
          }
          return !profileRes.error && !subjectsRes.error && !recordsRes.error;
        } catch (err) {
          console.log('Error loading data from server:', err);
          return false;
        }
      },

      wipeAllData: async () => {
        set({ isFirstLaunch: true, userProfile: get().userProfile, subjects: [], attendanceRecords: [] });
        const { data: { session } } = await supabase.auth.getSession();
        if (!session?.user) return;
        const userId = session.user.id;
        const [recordsRes, subjectsRes] = await Promise.all([
          supabase.from('attendance_records').delete().eq('user_id', userId),
          supabase.from('subjects').delete().eq('user_id', userId),
        ]);
        if (recordsRes.error) console.error('Error wiping attendance in DB:', recordsRes.error);
        if (subjectsRes.error) console.error('Error wiping subjects in DB:', subjectsRes.error);
      },

      clearForSignOut: () =>
        set({ isFirstLaunch: true, isPremium: false, premiumUntil: null, userProfile: null, subjects: [], attendanceRecords: [] }),
    }),
    {
      name: 'attendance-storage',
      storage: createJSONStorage(() => AsyncStorage),
    }
  )
);
