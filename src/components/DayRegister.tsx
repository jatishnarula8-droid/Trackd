import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Pressable, StyleSheet, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { useAppStore } from '../store';
import { AttendanceStatus } from '../types';
import { colors, motion, radius } from '../theme';
import { Button, EmptyState, Sheet, showToast, Surface, T, useReduceMotion } from '../ui';
import { buildRegister, dayNameOf, formatMinutes, RegisterRow, summarizeCourses } from '../services/attendance';

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

const MARKS: { status: AttendanceStatus; letter: string; label: string; fill: string; text: string }[] = [
  { status: 'Present', letter: 'P', label: 'Present', fill: colors.iris, text: colors.ink },
  { status: 'Absent', letter: 'A', label: 'Absent', fill: colors.danger, text: colors.paper },
  { status: 'Cancelled', letter: '–', label: 'No class', fill: colors.sky, text: colors.ink },
];

/** The three mark cells for one class: P, A, – (No class). A radio group. */
export function MarkCells({
  value,
  onMark,
  disabled,
  subject,
  showNoClass = true,
}: {
  value?: AttendanceStatus;
  onMark: (s: AttendanceStatus) => void;
  disabled?: boolean;
  /** Read before each mark by screen readers, e.g. "Operating Systems, 09:00" */
  subject: string;
  showNoClass?: boolean;
}) {
  const marks = showNoClass ? MARKS : MARKS.slice(0, 2);
  return (
    <View style={st.cells} accessibilityRole="radiogroup" accessibilityLabel={subject}>
      {marks.map((m) => (
        <MarkCell
          key={m.status}
          mark={m}
          on={value === m.status}
          disabled={disabled}
          subject={subject}
          onPress={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
            if (value === m.status) AccessibilityInfo.announceForAccessibility('Mark cleared');
            onMark(m.status);
          }}
        />
      ))}
    </View>
  );
}

function MarkCell({
  mark,
  on,
  disabled,
  subject,
  onPress,
}: {
  mark: (typeof MARKS)[number];
  on: boolean;
  disabled?: boolean;
  subject: string;
  onPress: () => void;
}) {
  const reduce = useReduceMotion();
  const scale = useRef(new Animated.Value(1)).current;
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (!on || reduce) return;
    scale.setValue(0.92);
    Animated.timing(scale, { toValue: 1, duration: motion.mark, useNativeDriver: true }).start();
  }, [on, reduce, scale]);

  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      hitSlop={2}
      accessibilityRole="radio"
      accessibilityLabel={`${subject}. ${mark.label}`}
      accessibilityHint={on ? 'Tap again to clear' : undefined}
      accessibilityState={{ checked: on, disabled: !!disabled }}
      style={disabled && { opacity: 0.4 }}
    >
      <Animated.View style={[st.cell, on && { backgroundColor: mark.fill, borderColor: colors.ink }, { transform: [{ scale }] }]}>
        <T v="mark" color={on ? mark.text : colors.inkSoft}>{mark.letter}</T>
      </Animated.View>
    </Pressable>
  );
}

/** Every class on one date, in time order, ready to mark. */
export function DayRegister({ date, emptyAction }: { date: Date; emptyAction?: React.ReactNode }) {
  const subjects = useAppStore((s) => s.subjects);
  const records = useAppStore((s) => s.attendanceRecords);
  const setMark = useAppStore((s) => s.setMark);
  const [extraOpen, setExtraOpen] = useState(false);

  const rows = useMemo(() => buildRegister(subjects, records, date), [subjects, records, date]);
  const courses = useMemo(() => summarizeCourses(subjects, records), [subjects, records]);
  const isFuture = startOfDay(date) > startOfDay(new Date());
  const isToday = startOfDay(date).getTime() === startOfDay(new Date()).getTime();
  const dayLong = date.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });

  if (subjects.length === 0) {
    return (
      <EmptyState
        title="No timetable yet."
        body="Add your weekly timetable and your classes will show up here each day."
        action={emptyAction}
      />
    );
  }

  const belowCodes = new Set(courses.filter((c) => c.belowTarget).map((c) => c.code));
  const targetOf = (code: string) => courses.find((c) => c.code === code)?.threshold ?? 75;

  return (
    <View>
      {rows.length === 0 ? (
        <EmptyState
          title={isToday ? 'No classes today.' : `No classes on ${dayNameOf(date)}.`}
          body={isToday ? 'Enjoy the day off.' : undefined}
        />
      ) : (
        <>
          {isFuture && (
            <T v="small" color={colors.inkSoft} style={{ marginBottom: 8, marginLeft: 4 }}>
              You can mark these on {dayNameOf(date)}.
            </T>
          )}
          <Surface>
            {rows.map((row, i) => (
              <ClassRow
                key={row.key}
                row={row}
                last={i === rows.length - 1}
                disabled={isFuture}
                below={belowCodes.has(row.code)}
                target={targetOf(row.code)}
                onMark={(status) =>
                  setMark({ code: row.code, day: date, startMin: row.startMin, slot: row.slot, existing: row.record, status })
                }
              />
            ))}
          </Surface>
        </>
      )}

      {!isFuture && courses.length > 0 && (
        <Button label="Add an extra class" variant="plain" onPress={() => setExtraOpen(true)} style={{ alignSelf: 'flex-start', marginTop: 8 }} />
      )}

      <Sheet visible={extraOpen} title="Add an extra class" onClose={() => setExtraOpen(false)}>
        <T v="body" color={colors.inkSoft}>For a class held outside your timetable on {dayLong}. Mark it to add it.</T>
        <Surface style={st.sheetList}>
          {courses.map((c, i) => (
            <View key={c.code} style={[st.extraRow, i < courses.length - 1 && st.rule]}>
              <View style={{ flex: 1 }}>
                <T v="bodyStrong" numberOfLines={2}>{c.name}</T>
                <T v="small" color={colors.inkSoft}>{c.code}, {c.kind.toLowerCase()}</T>
              </View>
              <MarkCells
                subject={c.name}
                showNoClass={false}
                onMark={(status) => {
                  setMark({ code: c.code, day: date, startMin: null, slot: null, status });
                  setExtraOpen(false);
                  showToast('Class added');
                }}
              />
            </View>
          ))}
        </Surface>
      </Sheet>
    </View>
  );
}

function ClassRow({
  row,
  last,
  disabled,
  below,
  target,
  onMark,
}: {
  row: RegisterRow;
  last: boolean;
  disabled: boolean;
  below: boolean;
  target: number;
  onMark: (s: AttendanceStatus) => void;
}) {
  const start = row.startMin !== null ? formatMinutes(row.startMin) : row.timeLabel;
  const end = row.endMin !== null ? formatMinutes(row.endMin) : null;
  const meta = row.extra ? `${row.code}, extra class` : `${row.code}, ${row.kind.toLowerCase()}`;
  return (
    <View style={[st.row, !last && st.rule]}>
      <View style={st.time} accessible accessibilityLabel={end ? `${start} to ${end}` : start}>
        <T v="small" tabular>{start || '–'}</T>
        {!!end && <T v="small" tabular color={colors.inkSoft}>{end}</T>}
      </View>
      <View style={{ flex: 1 }}>
        <T v="title" numberOfLines={2}>{row.name}</T>
        <T v="small" color={colors.inkSoft} numberOfLines={1}>{meta}</T>
        {below && <T v="small" color={colors.danger}>Below {target}%</T>}
        <View style={{ marginTop: 12 }}>
          <MarkCells subject={`${row.name}, ${start}`} value={row.record?.status} onMark={onMark} disabled={disabled} />
        </View>
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  row: { flexDirection: 'row', gap: 12, paddingVertical: 16, paddingHorizontal: 16 },
  rule: { borderBottomWidth: 1, borderBottomColor: colors.mist },
  time: { width: 48, paddingTop: 2 },
  cells: { flexDirection: 'row', gap: 8 },
  cell: {
    width: 44,
    height: 44,
    borderRadius: radius.mark,
    borderWidth: 1.5,
    borderColor: colors.lineStrong,
    backgroundColor: colors.paper,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetList: { borderWidth: 1, borderColor: colors.mist },
  extraRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 14 },
});
