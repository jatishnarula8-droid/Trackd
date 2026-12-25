import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useAppStore } from '../store';
import { colors, GUTTER } from '../theme';
import { AnswerPanel, Button, Screen, T } from '../ui';
import { DayRegister } from '../components/DayRegister';
import { answerFor, buildRegister, dayNameOf, formatPct, overall, sameDay, summarizeCourses } from '../services/attendance';
import { RootStackParamList } from '../../App';

const LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

function weekOf(anchor: Date) {
  const monday = startOfDay(anchor);
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  return Array.from({ length: 7 }, (_, i) => new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i));
}

type DayStatus = 'marked' | 'unmarked' | 'none';

export function TodayScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const subjects = useAppStore((s) => s.subjects);
  const records = useAppStore((s) => s.attendanceRecords);
  const today = startOfDay(new Date());
  const [selected, setSelected] = useState<Date>(today);
  const week = useMemo(() => weekOf(today), [today.getTime()]);

  const courses = useMemo(() => summarizeCourses(subjects, records), [subjects, records]);

  // Dot under each past day: filled when every class is marked, hollow when some aren't
  const dayStatus = useMemo(() => {
    const map = new Map<number, DayStatus>();
    for (const d of week) {
      if (d > today) continue;
      const rows = buildRegister(subjects, records, d);
      map.set(d.getTime(), rows.length === 0 ? 'none' : rows.every((r) => r.record) ? 'marked' : 'unmarked');
    }
    return map;
  }, [week, subjects, records, today.getTime()]);

  const isToday = sameDay(selected, today);
  const isFuture = selected > today;
  const { answer, focus } = useMemo(
    () => answerFor(courses, buildRegister(subjects, records, selected), dayNameOf(selected), isToday, isFuture),
    [courses, subjects, records, selected, isToday, isFuture]
  );
  const all = overall(courses);
  const detail = all.hasData
    ? `${formatPct(all)} across ${courses.length} ${courses.length === 1 ? 'course' : 'courses'}`
    : undefined;

  const heading = selected.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });
  const addTimetable = () => navigation.navigate('Import', { importMode: 'overwrite' });

  return (
    <Screen>
      <ScrollView contentContainerStyle={styles.content}>
        <T v="heading" accessibilityRole="header" style={styles.heading}>{heading}</T>

        <View style={styles.week} accessibilityRole="tablist">
          {week.map((d, i) => {
            const on = sameDay(d, selected);
            const isNow = sameDay(d, today);
            const status = dayStatus.get(d.getTime());
            return (
              <Pressable
                key={d.getTime()}
                onPress={() => setSelected(d)}
                style={styles.day}
                accessibilityRole="tab"
                accessibilityState={{ selected: on }}
                accessibilityLabel={`${d.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })}${
                  isNow ? ', today' : ''
                }${status === 'marked' ? ', all marked' : status === 'unmarked' ? ', some unmarked' : ''}`}
              >
                <T v="small" color={colors.inkSoft}>{LETTERS[i]}</T>
                <View style={[styles.dayNum, isNow && styles.dayToday, on && styles.dayOn]}>
                  <T v="bodyStrong" tabular color={on ? colors.paper : colors.ink}>{d.getDate()}</T>
                </View>
                <View style={[styles.dot, status === 'marked' && styles.dotMarked, status === 'unmarked' && styles.dotOpen]} />
              </Pressable>
            );
          })}
        </View>

        {subjects.length > 0 && (
          <AnswerPanel
            answer={answer}
            detail={detail}
            onPress={focus ? () => navigation.navigate('Main', { screen: 'Courses', params: { open: focus } }) : undefined}
            accessibilityHint={focus ? 'Opens this course' : undefined}
          />
        )}

        <T v="title" accessibilityRole="header" style={styles.listTitle}>
          {isToday ? "Today's classes" : `Classes on ${dayNameOf(selected)}`}
        </T>
        <DayRegister date={selected} emptyAction={<Button label="Add timetable" onPress={addTimetable} />} />
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: GUTTER, paddingBottom: 40 },
  heading: { paddingTop: 16 },
  week: { flexDirection: 'row', marginTop: 16, marginBottom: 20, marginHorizontal: -6 },
  day: { flex: 1, alignItems: 'center', gap: 6, paddingVertical: 2, minHeight: 48 },
  dayNum: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  dayToday: { backgroundColor: colors.sky, borderWidth: 1.5, borderColor: colors.ink },
  dayOn: { backgroundColor: colors.ink, borderWidth: 0 },
  dot: { width: 7, height: 7, borderRadius: 4 },
  dotMarked: { backgroundColor: colors.ink },
  dotOpen: { borderWidth: 1.5, borderColor: colors.lineStrong },
  listTitle: { marginTop: 28, marginBottom: 12, marginLeft: 4 },
});
