import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { RouteProp, useNavigation, useRoute } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useAppStore } from '../store';
import { colors, GUTTER } from '../theme';
import { Button, EmptyState, PageTitle, Screen, Sheet, showToast, Stepper, Surface, T } from '../ui';
import { CourseSummary, formatPct, statusLine, summarizeCourses } from '../services/attendance';
import { RootStackParamList, TabParamList } from '../../App';

export function CoursesScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const route = useRoute<RouteProp<TabParamList, 'Courses'>>();
  const subjects = useAppStore((s) => s.subjects);
  const records = useAppStore((s) => s.attendanceRecords);
  const updateSubject = useAppStore((s) => s.updateSubject);
  const [openCode, setOpenCode] = useState<string | null>(null);

  const courses = useMemo(() => {
    const list = summarizeCourses(subjects, records);
    // Courses below target first, the furthest behind at the top
    return [...list].sort((a, b) => {
      if (a.belowTarget !== b.belowTarget) return a.belowTarget ? -1 : 1;
      if (a.belowTarget) return (b.need === Infinity ? 1e9 : b.need) - (a.need === Infinity ? 1e9 : a.need);
      return 0;
    });
  }, [subjects, records]);

  // The Today panel can open a course directly
  useEffect(() => {
    const code = route.params?.open;
    if (code) {
      setOpenCode(code);
      navigation.setParams({ open: undefined } as any);
    }
  }, [route.params?.open, navigation]);

  const open = courses.find((c) => c.code === openCode) || null;
  const below = courses.filter((c) => c.belowTarget).length;
  const subtitle =
    courses.length === 0
      ? undefined
      : `${courses.length} ${courses.length === 1 ? 'course' : 'courses'}, ${below === 0 ? 'all on target' : `${below} below target`}`;

  return (
    <Screen>
      <PageTitle
        title="Courses"
        subtitle={subtitle}
        right={courses.length > 0 ? <Button label="Edit timetable" variant="plain" onPress={() => navigation.navigate('Timetable', {})} /> : undefined}
      />
      <ScrollView contentContainerStyle={styles.content}>
        {courses.length === 0 ? (
          <EmptyState
            title="No courses yet."
            body="Courses appear once your timetable is added."
            action={<Button label="Add timetable" onPress={() => navigation.navigate('Import', { importMode: 'overwrite' })} />}
          />
        ) : (
          <Surface>
            {courses.map((c, i) => (
              <CourseRow key={c.code} course={c} last={i === courses.length - 1} onPress={() => setOpenCode(c.code)} />
            ))}
          </Surface>
        )}
      </ScrollView>

      {open && (
        <CourseSheet
          course={open}
          records={records}
          onClose={() => setOpenCode(null)}
          onSave={(target, attended, held) => {
            open.tiles.forEach((t) => updateSubject({ ...t, threshold: target, initialPresent: attended, initialAbsent: held - attended }));
            setOpenCode(null);
            showToast('Course saved');
          }}
        />
      )}
    </Screen>
  );
}

function CourseRow({ course: c, last, onPress }: { course: CourseSummary; last: boolean; onPress: () => void }) {
  const status = statusLine(c);
  const label = `${c.name}, ${c.hasData ? `${formatPct(c).replace('%', ' percent')}` : 'no classes marked'}${
    c.belowTarget ? `, below ${c.threshold}` : ''
  }. ${status}.`;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint="Opens target and past classes"
      style={({ pressed }) => [styles.row, !last && styles.rule, pressed && { backgroundColor: colors.canvas }]}
    >
      <View style={styles.rowTop}>
        <T v="title" style={{ flex: 1 }} numberOfLines={2}>{c.name}</T>
        <T v="title" tabular color={c.belowTarget ? colors.danger : colors.ink}>{formatPct(c)}</T>
      </View>
      <Meter course={c} />
      <T v="body" color={c.belowTarget ? colors.danger : colors.inkSoft}>{status}</T>
    </Pressable>
  );
}

/**
 * Attendance meter with a tick at the target. Every meter has the same left edge and width,
 * so with equal targets the ticks line up into one vertical "threshold line" down the list.
 */
function Meter({ course }: { course: CourseSummary }) {
  const fill = course.hasData ? Math.min(100, course.pct) : 0;
  return (
    <View style={styles.meter} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View style={styles.track}>
        <View style={[styles.fill, { width: `${fill}%`, backgroundColor: course.belowTarget ? colors.danger : colors.irisDeep }]} />
      </View>
      <View style={[styles.tick, { left: `${course.threshold}%` }]} />
    </View>
  );
}

function CourseSheet({
  course: c,
  records,
  onClose,
  onSave,
}: {
  course: CourseSummary;
  records: ReturnType<typeof useAppStore.getState>['attendanceRecords'];
  onClose: () => void;
  onSave: (target: number, attended: number, held: number) => void;
}) {
  const [target, setTarget] = useState(c.threshold);
  const [attended, setAttended] = useState(c.initialPresent);
  const [held, setHeld] = useState(c.initialPresent + c.initialAbsent);
  const heldError = attended > held ? "Attended can't be more than held." : undefined;

  const noClass = records.filter((r) => r.subjectCode === c.code && r.status === 'Cancelled').length;
  const breakdown = [
    { label: 'Present', value: c.present },
    { label: 'Absent', value: c.total - c.present },
    { label: 'No class', value: noClass },
    { label: 'Held', value: c.total },
  ];

  return (
    <Sheet
      visible
      title={c.name}
      onClose={onClose}
      footer={<Button label="Save" onPress={() => onSave(target, attended, held)} disabled={!!heldError} />}
    >
      <View>
        <T v="figure" tabular color={c.belowTarget ? colors.danger : colors.ink}>{formatPct(c)}</T>
        <T v="body" color={c.belowTarget ? colors.danger : colors.inkSoft} style={{ marginTop: 4 }}>{statusLine(c)}</T>
        <T v="small" color={colors.inkSoft} style={{ marginTop: 2 }}>{c.code}, {c.kind.toLowerCase()}</T>
      </View>

      <View style={styles.breakdown} accessible accessibilityLabel={breakdown.map((b) => `${b.label} ${b.value}`).join(', ')}>
        {breakdown.map((b) => (
          <View key={b.label} style={styles.breakdownRow}>
            <T v="body" color={colors.inkSoft}>{b.label}</T>
            <T v="bodyStrong" tabular>{b.value}</T>
          </View>
        ))}
      </View>

      <View style={{ gap: 4 }}>
        <Stepper label="Target" value={target} onChange={setTarget} min={1} max={100} suffix="%" />
        <T v="small" color={colors.inkSoft}>Most colleges use 75%.</T>
      </View>

      <View style={{ gap: 8 }}>
        <T v="bodyStrong">Classes before Attenzex</T>
        <T v="small" color={colors.inkSoft}>
          If you started mid-semester, add the classes that were already held, and how many you attended.
        </T>
        <Stepper label="Attended" value={attended} onChange={setAttended} />
        <Stepper label="Held" value={held} onChange={setHeld} />
        {!!heldError && <T v="small" color={colors.danger}>{heldError}</T>}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: GUTTER, paddingBottom: 40 },
  row: { paddingHorizontal: 16, paddingVertical: 16, gap: 10 },
  rule: { borderBottomWidth: 1, borderBottomColor: colors.mist },
  rowTop: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  meter: { height: 14, justifyContent: 'center' },
  track: { height: 6, borderRadius: 3, backgroundColor: colors.mist, overflow: 'hidden' },
  fill: { height: 6, borderRadius: 3 },
  tick: { position: 'absolute', top: 0, width: 2, height: 14, marginLeft: -1, backgroundColor: colors.ink, borderRadius: 1 },
  breakdown: { borderTopWidth: 1, borderTopColor: colors.mist },
  breakdownRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.mist },
});
