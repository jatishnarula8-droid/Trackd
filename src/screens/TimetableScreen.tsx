import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import DateTimePicker from '@react-native-community/datetimepicker';
import { useAppStore } from '../store';
import { Subject } from '../types';
import { colors, GUTTER } from '../theme';
import { Button, Chip, EmptyState, Field, PickerField, Screen, Sheet, showToast, Surface, Switch, T, TopBar } from '../ui';
import { endMinutes, formatMinutes, isLab, startMinutes, WEEKDAYS } from '../services/attendance';
import { RootStackParamList } from '../../App';

const newId = () => `${Date.now()}${Math.random().toString().slice(2, 10)}`;
const short = (day: string) => day.slice(0, 3);
const norm = (t: string) => (t || '').toLowerCase().replace(/\s+/g, '');
const LAB_WORDS = /\s*\b(lab|labs|laboratory|practical|practicals)\b/gi;

function mergeSubjects(existing: Subject[], imported: Subject[]) {
  const merged = [...existing];
  for (const imp of imported) {
    const dup = merged.some(
      (s) =>
        s.code.toUpperCase() === imp.code.toUpperCase() &&
        norm(s.time) === norm(imp.time) &&
        s.days.some((d) => imp.days.some((i) => i.toLowerCase() === d.toLowerCase()))
    );
    if (!dup) merged.push(imp);
  }
  return merged;
}

/** One tile per day keeps each period independent. */
function flatten(list: Subject[]) {
  const out: Subject[] = [];
  for (const s of list) {
    if (s.days && s.days.length > 1) s.days.forEach((d) => out.push({ ...s, id: newId(), days: [d] }));
    else out.push(s);
  }
  return out;
}

/** Target and past-class counts are per course, so keep every tile of a code in step. */
const syncCourse = (list: Subject[], src: Subject) =>
  list.map((s) =>
    s.code === src.code ? { ...s, threshold: src.threshold, initialPresent: src.initialPresent, initialAbsent: src.initialAbsent } : s
  );

type Draft = {
  id?: string;
  name: string;
  code: string;
  days: string[];
  start: number | null;
  end: number | null;
  /** The original time text, kept as-is unless the student changes the times */
  time: string;
  timeEdited: boolean;
};

export function TimetableScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const route = useRoute<any>();
  const insets = useSafeAreaInsets();
  const storeSubjects = useAppStore((s) => s.subjects);
  const setStoreSubjects = useAppStore((s) => s.setSubjects);
  const setFirstLaunch = useAppStore((s) => s.setFirstLaunch);
  const defaultTarget = useAppStore((s) => s.userProfile?.target) ?? 75;
  const fresh = !!route.params?.isFreshImport;

  const [list, setList] = useState<Subject[]>(() => {
    const raw: Subject[] | undefined = route.params?.parsedSubjects;
    // The scanner fills in 75%; use the target the student chose during setup instead
    const imported = raw?.map((s) => (s.threshold === 75 ? { ...s, threshold: defaultTarget } : s));
    const hasImport = Array.isArray(imported) && imported.length > 0;
    const mode = route.params?.importMode || 'overwrite';
    let initial: Subject[];
    if (hasImport && storeSubjects.length > 0 && mode === 'merge') initial = mergeSubjects(storeSubjects, imported!);
    else if (hasImport) initial = imported!;
    else initial = storeSubjects;
    return flatten(initial);
  });
  const [dirty, setDirty] = useState(fresh);
  const saved = useRef(false);

  const firstDayWithClasses = WEEKDAYS.find((d) => list.some((s) => s.days.some((x) => x.toLowerCase() === d.toLowerCase())));
  const [day, setDay] = useState<string>(firstDayWithClasses || 'Monday');
  const [draft, setDraft] = useState<Draft | null>(null);
  const [tried, setTried] = useState(false);
  const [picking, setPicking] = useState<'start' | 'end' | null>(null);

  // Ask before leaving with unsaved changes (back button, gesture or hardware back)
  useEffect(() => {
    const unsub = navigation.addListener('beforeRemove', (e) => {
      if (!dirty || saved.current) return;
      e.preventDefault();
      Alert.alert('Discard changes to your timetable?', 'Your edits since the last save will be lost.', [
        { text: 'Keep editing', style: 'cancel' },
        { text: 'Discard changes', style: 'destructive', onPress: () => navigation.dispatch(e.data.action) },
      ]);
    });
    return unsub;
  }, [navigation, dirty]);

  const update = (next: Subject[]) => {
    setList(next);
    setDirty(true);
  };

  const onDay = (s: Subject, d: string) => s.days.some((x) => x.toLowerCase() === d.toLowerCase());
  const dayPeriods = useMemo(
    () => list.filter((s) => onDay(s, day)).sort((a, b) => (startMinutes(a.time) ?? 9999) - (startMinutes(b.time) ?? 9999)),
    [list, day]
  );
  const counts = useMemo(() => Object.fromEntries(WEEKDAYS.map((d) => [d, list.filter((s) => onDay(s, d)).length])), [list]);
  const shownDays = WEEKDAYS.filter((d) => d !== 'Sunday' || counts.Sunday > 0);

  const openNew = () => {
    setTried(false);
    setDraft({ name: '', code: '', days: [day], start: null, end: null, time: '', timeEdited: true });
  };
  const openEdit = (s: Subject) => {
    setTried(false);
    const time = s.time === 'N.A.' ? '' : s.time;
    setDraft({ id: s.id, name: s.name, code: s.code, days: s.days, start: startMinutes(time), end: endMinutes(time), time, timeEdited: false });
  };

  const draftLab = draft ? isLab({ name: draft.name, code: draft.code }) : false;
  const errors = draft
    ? {
        name: !draft.name.trim() ? 'Add the course name.' : undefined,
        days: draft.days.length === 0 ? 'Pick at least one day.' : undefined,
        end: draft.start !== null && draft.end !== null && draft.end <= draft.start ? 'End must be after the start.' : undefined,
      }
    : {};

  const setLab = (on: boolean) => {
    if (!draft) return;
    if (on && !draftLab) setDraft({ ...draft, name: `${draft.name.trim()} Lab`.trim() });
    if (!on && draftLab) {
      setDraft({
        ...draft,
        name: draft.name.replace(LAB_WORDS, '').trim(),
        code: draft.code.replace(/(-P|\(P\))$/i, ''),
      });
    }
  };

  const saveDraft = () => {
    if (!draft) return;
    setTried(true);
    if (errors.name || errors.days || errors.end) return;

    const code = (draft.code.trim() || draft.name.trim().replace(/[^A-Za-z0-9]+/g, '').slice(0, 12)).toUpperCase();
    const existing = list.find((s) => s.id === draft.id);
    const sameCourse = list.find((s) => s.code === code);
    const time = draft.timeEdited
      ? draft.start === null
        ? 'N.A.'
        : draft.end === null
          ? formatMinutes(draft.start)
          : `${formatMinutes(draft.start)} - ${formatMinutes(draft.end)}`
      : draft.time || 'N.A.';
    const base: Subject = {
      id: draft.id || newId(),
      name: draft.name.trim(),
      code,
      teacher: existing?.teacher ?? '',
      time,
      days: [],
      threshold: existing?.threshold ?? sameCourse?.threshold ?? defaultTarget,
      initialPresent: existing?.initialPresent ?? sameCourse?.initialPresent ?? 0,
      initialAbsent: existing?.initialAbsent ?? sameCourse?.initialAbsent ?? 0,
    };
    const tiles = draft.days.map((d, i) => ({ ...base, id: i === 0 ? base.id : newId(), days: [d] }));
    const without = list.filter((s) => s.id !== draft.id);
    update(syncCourse([...without, ...tiles], base));
    setDraft(null);
  };

  const removeDraft = () => {
    if (!draft?.id) return;
    update(list.filter((s) => s.id !== draft.id));
    setDraft(null);
  };

  const save = () => {
    saved.current = true;
    setStoreSubjects(list, true);
    setFirstLaunch(false);
    showToast('Timetable saved');
    if (fresh || !navigation.canGoBack()) navigation.reset({ index: 0, routes: [{ name: 'Main' }] });
    else navigation.goBack();
  };

  const pickerDate = (() => {
    const mins = picking === 'end' ? draft?.end ?? (draft?.start != null ? draft.start + 50 : 540) : draft?.start ?? 540;
    const d = new Date();
    d.setHours(Math.floor(mins / 60) % 24, mins % 60, 0, 0);
    return d;
  })();

  const onPick = (_: unknown, date?: Date) => {
    const which = picking;
    if (Platform.OS === 'android') setPicking(null);
    if (!date || !draft || !which) return;
    const mins = date.getHours() * 60 + date.getMinutes();
    setDraft({ ...draft, [which]: mins, timeEdited: true });
  };

  return (
    <Screen>
      <TopBar title={fresh ? 'Check your timetable' : 'Timetable'} onBack={navigation.canGoBack() ? () => navigation.goBack() : undefined} />
      {fresh && (
        <T v="small" color={colors.inkSoft} style={{ paddingHorizontal: GUTTER, marginBottom: 8 }}>
          Compare each day with your printed timetable. The scan can misread cells, so tap a period to fix it.
        </T>
      )}

      <View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.days}>
          {shownDays.map((d) => (
            <Chip
              key={d}
              label={short(d)}
              selected={d === day}
              onPress={() => setDay(d)}
              accessibilityLabel={`${d}, ${counts[d]} ${counts[d] === 1 ? 'period' : 'periods'}`}
            />
          ))}
        </ScrollView>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        <T v="small" color={colors.inkSoft} style={{ marginBottom: 8, marginLeft: 4 }}>
          {counts[day] === 0 ? `No periods on ${day}` : `${counts[day]} ${counts[day] === 1 ? 'period' : 'periods'} on ${day}`}
        </T>
        {dayPeriods.length === 0 ? (
          <EmptyState title={`No periods on ${day} yet.`} body="Add each period on this day, in any order." />
        ) : (
          <Surface>
            {dayPeriods.map((s, i) => {
              const start = startMinutes(s.time);
              const end = endMinutes(s.time);
              const lab = isLab(s);
              return (
                <Pressable
                  key={s.id}
                  onPress={() => openEdit(s)}
                  style={({ pressed }) => [styles.row, i < dayPeriods.length - 1 && styles.rule, pressed && { backgroundColor: colors.canvas }]}
                  accessibilityRole="button"
                  accessibilityLabel={`${s.name}, ${start !== null ? formatMinutes(start) : 'no time'}${end !== null ? ` to ${formatMinutes(end)}` : ''}, ${lab ? 'lab' : 'theory'}`}
                  accessibilityHint="Edit this period"
                >
                  <View style={styles.time}>
                    <T v="small" tabular>{start !== null ? formatMinutes(start) : '–'}</T>
                    {end !== null && <T v="small" tabular color={colors.inkSoft}>{formatMinutes(end)}</T>}
                  </View>
                  <View style={{ flex: 1 }}>
                    <T v="title" numberOfLines={2}>{s.name}</T>
                    <T v="small" color={colors.inkSoft} numberOfLines={1}>{s.code}, {lab ? 'lab' : 'theory'}</T>
                  </View>
                </Pressable>
              );
            })}
          </Surface>
        )}
        <Button label="Add period" variant="secondary" onPress={openNew} style={{ alignSelf: 'flex-start', marginTop: 16 }} />
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 12) }]}>
        <Button label="Save timetable" onPress={save} disabled={!dirty && !fresh} />
      </View>

      <Sheet
        visible={!!draft}
        title={draft?.id ? 'Edit period' : 'Add period'}
        onClose={() => setDraft(null)}
        footer={
          <>
            <Button label={draft?.id ? 'Save period' : 'Add period'} onPress={saveDraft} />
            {!!draft?.id && <Button label="Remove period" variant="destructive" onPress={removeDraft} style={{ alignSelf: 'center' }} />}
          </>
        }
      >
        {draft && (
          <>
            <Field
              label="Course code"
              value={draft.code}
              onChangeText={(code) => setDraft({ ...draft, code })}
              autoCapitalize="characters"
              autoCorrect={false}
              placeholder="CS301"
              hint="Periods with the same code count as one course."
            />
            <Field
              label="Course name"
              value={draft.name}
              onChangeText={(name) => setDraft({ ...draft, name })}
              placeholder="Operating Systems"
              error={tried ? errors.name : undefined}
            />
            <View style={{ gap: 6 }}>
              <View style={{ flexDirection: 'row', gap: 12 }}>
                <PickerField label="Start" value={draft.start !== null ? formatMinutes(draft.start) : undefined} placeholder="09:00" onPress={() => setPicking('start')} />
                <PickerField label="End" value={draft.end !== null ? formatMinutes(draft.end) : undefined} placeholder="09:50" onPress={() => setPicking('end')} />
              </View>
              {tried && !!errors.end && <T v="small" color={colors.danger}>{errors.end}</T>}
            </View>
            {picking && (
              <DateTimePicker value={pickerDate} mode="time" is24Hour display={Platform.OS === 'ios' ? 'spinner' : 'default'} onChange={onPick} />
            )}
            {picking && Platform.OS === 'ios' && <Button label="Done" variant="plain" onPress={() => setPicking(null)} />}

            <View style={styles.labRow}>
              <View style={{ flex: 1 }}>
                <T v="body">Lab</T>
                <T v="small" color={colors.inkSoft}>A lab counts as one class however long it runs.</T>
              </View>
              <Switch value={draftLab} onValueChange={setLab} label="Lab" />
            </View>

            <View style={{ gap: 8 }}>
              <T v="small">Days</T>
              <View style={styles.dayChips}>
                {WEEKDAYS.map((d) => {
                  const on = draft.days.includes(d);
                  return (
                    <Chip
                      key={d}
                      label={short(d)}
                      accessibilityLabel={d}
                      selected={on}
                      onPress={() => setDraft({ ...draft, days: on ? draft.days.filter((x) => x !== d) : [...draft.days, d] })}
                    />
                  );
                })}
              </View>
              {tried && !!errors.days && <T v="small" color={colors.danger}>{errors.days}</T>}
            </View>
          </>
        )}
      </Sheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  days: { paddingHorizontal: GUTTER, gap: 8, paddingVertical: 8 },
  content: { paddingHorizontal: GUTTER, paddingTop: 8, paddingBottom: 24 },
  row: { flexDirection: 'row', gap: 12, paddingVertical: 14, paddingHorizontal: 16, minHeight: 72 },
  rule: { borderBottomWidth: 1, borderBottomColor: colors.mist },
  time: { width: 48, paddingTop: 2 },
  labRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  dayChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  footer: { paddingHorizontal: GUTTER, paddingTop: 12, backgroundColor: colors.paper, boxShadow: '0px -4px 16px rgba(33, 34, 45, 0.08)' },
});
