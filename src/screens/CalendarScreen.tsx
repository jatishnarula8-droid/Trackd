import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { ChevronLeft, ChevronRight } from 'lucide-react-native';
import { useAppStore } from '../store';
import { colors, GUTTER, HIT } from '../theme';
import { PageTitle, Screen, Surface, T } from '../ui';
import { DayRegister } from '../components/DayRegister';
import { buildRegister, sameDay } from '../services/attendance';

const LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

/** absent beats unmarked beats present: the dot shows the thing that needs attention */
type DayState = 'absent' | 'unmarked' | 'present';

const STATE_LABEL: Record<DayState, string> = {
  present: 'all present',
  absent: 'missed a class',
  unmarked: 'some classes unmarked',
};

export function CalendarScreen() {
  const subjects = useAppStore((s) => s.subjects);
  const records = useAppStore((s) => s.attendanceRecords);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const [month, setMonth] = useState(new Date(today.getFullYear(), today.getMonth(), 1));
  const [selected, setSelected] = useState(today);

  const cells = useMemo(() => {
    const first = new Date(month.getFullYear(), month.getMonth(), 1);
    const lead = (first.getDay() + 6) % 7;
    const days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
    const out: (Date | null)[] = Array.from({ length: lead }, () => null);
    for (let d = 1; d <= days; d++) out.push(new Date(month.getFullYear(), month.getMonth(), d));
    while (out.length % 7) out.push(null);
    return out;
  }, [month]);

  const states = useMemo(() => {
    const map = new Map<number, DayState>();
    for (const d of cells) {
      if (!d || d > today) continue;
      const rows = buildRegister(subjects, records, d);
      if (rows.length === 0) continue;
      if (rows.some((r) => r.record?.status === 'Absent')) map.set(d.getTime(), 'absent');
      else if (rows.some((r) => !r.record)) map.set(d.getTime(), 'unmarked');
      else if (rows.some((r) => r.record?.status === 'Present')) map.set(d.getTime(), 'present');
    }
    return map;
  }, [cells, subjects, records, today.getTime()]);

  const shift = (delta: number) => {
    const next = new Date(month.getFullYear(), month.getMonth() + delta, 1);
    setMonth(next);
    setSelected(next.getFullYear() === today.getFullYear() && next.getMonth() === today.getMonth() ? today : next);
  };

  const monthName = month.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });

  return (
    <Screen>
      <PageTitle
        title={monthName}
        right={
          <View style={styles.arrows}>
            <Pressable onPress={() => shift(-1)} style={({ pressed }) => [styles.arrow, pressed && styles.pressed]} accessibilityRole="button" accessibilityLabel="Previous month">
              <ChevronLeft color={colors.ink} size={22} strokeWidth={1.75} />
            </Pressable>
            <Pressable onPress={() => shift(1)} style={({ pressed }) => [styles.arrow, pressed && styles.pressed]} accessibilityRole="button" accessibilityLabel="Next month">
              <ChevronRight color={colors.ink} size={22} strokeWidth={1.75} />
            </Pressable>
          </View>
        }
      />
      <ScrollView contentContainerStyle={styles.content}>
        <Surface style={styles.gridSurface}>
          <View style={styles.grid}>
            {LETTERS.map((l, i) => (
              <View key={`h${i}`} style={styles.cell} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
                <T v="small" color={colors.inkSoft}>{l}</T>
              </View>
            ))}
            {cells.map((d, i) => {
              if (!d) return <View key={`e${i}`} style={styles.cell} />;
              const on = sameDay(d, selected);
              const isNow = sameDay(d, today);
              const state = states.get(d.getTime());
              return (
                <Pressable
                  key={d.getTime()}
                  onPress={() => setSelected(d)}
                  style={styles.cell}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  accessibilityLabel={`${d.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })}${
                    isNow ? ', today' : ''
                  }${state ? `, ${STATE_LABEL[state]}` : ''}`}
                >
                  <View style={[styles.num, isNow && styles.numToday, on && styles.numOn]}>
                    <T v="bodyStrong" tabular color={on ? colors.paper : colors.ink}>{d.getDate()}</T>
                  </View>
                  <View
                    style={[
                      styles.dot,
                      state === 'present' && { backgroundColor: colors.ink },
                      state === 'absent' && { backgroundColor: colors.danger },
                      state === 'unmarked' && styles.dotOpen,
                    ]}
                  />
                </Pressable>
              );
            })}
          </View>
          <View style={styles.legend} accessible accessibilityLabel="Dots: filled dark means all present, red means you missed a class, hollow means some classes are unmarked.">
            <Legend dot={{ backgroundColor: colors.ink }} label="All present" />
            <Legend dot={{ backgroundColor: colors.danger }} label="Missed a class" />
            <Legend dot={styles.dotOpen} label="Unmarked" />
          </View>
        </Surface>

        <T v="title" style={styles.dayTitle} accessibilityRole="header">
          {selected.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })}
        </T>
        <DayRegister date={selected} />
      </ScrollView>
    </Screen>
  );
}

function Legend({ dot, label }: { dot: object; label: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      <View style={[styles.dot, dot]} />
      <T v="small" color={colors.inkSoft}>{label}</T>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: GUTTER, paddingBottom: 40 },
  arrows: { flexDirection: 'row' },
  arrow: { width: HIT, height: HIT, alignItems: 'center', justifyContent: 'center' },
  pressed: { transform: [{ scale: 0.97 }] },
  gridSurface: { paddingHorizontal: 6, paddingTop: 10, paddingBottom: 14 },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: { width: `${100 / 7}%`, alignItems: 'center', paddingVertical: 3, gap: 3, minHeight: 28 },
  num: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  numToday: { backgroundColor: colors.sky, borderWidth: 1.5, borderColor: colors.ink },
  numOn: { backgroundColor: colors.ink, borderWidth: 0 },
  dot: { width: 7, height: 7, borderRadius: 4 },
  dotOpen: { borderWidth: 1.5, borderColor: colors.lineStrong },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: 16, paddingHorizontal: 12, marginTop: 10 },
  dayTitle: { marginTop: 28, marginBottom: 12, marginLeft: 4 },
});
