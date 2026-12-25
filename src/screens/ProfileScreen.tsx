import React, { useEffect, useState } from 'react';
import { Alert, Platform, ScrollView, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import DateTimePicker from '@react-native-community/datetimepicker';
import { formatPremiumDate, selectHasPremium, useAppStore } from '../store';
import { supabase } from '../services/supabase';
import { checkIsAdmin } from '../services/admin';
import { getReminderConfig, saveReminderConfig } from '../services/notifications';
import { GUTTER } from '../theme';
import { Button, Field, Group, PageTitle, Row, Screen, Sheet, showToast, Switch } from '../ui';
import { RootStackParamList } from '../../App';

export function ProfileScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const userProfile = useAppStore((s) => s.userProfile);
  const subjects = useAppStore((s) => s.subjects);
  const isPremium = useAppStore(selectHasPremium);
  const premiumUntil = useAppStore((s) => s.premiumUntil);
  const wipeAllData = useAppStore((s) => s.wipeAllData);
  const clearForSignOut = useAppStore((s) => s.clearForSignOut);

  const [email, setEmail] = useState('');
  const [isAdmin, setIsAdmin] = useState(false);
  const [editing, setEditing] = useState(false);
  const [reminderOn, setReminderOn] = useState(true);
  const [reminderTime, setReminderTime] = useState('20:00');
  const [pickerOpen, setPickerOpen] = useState(false);

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => setEmail(session?.user?.email || ''));
    checkIsAdmin().then(setIsAdmin);
    getReminderConfig().then((c) => {
      setReminderOn(c.enabled);
      setReminderTime(c.time);
    });
  }, []);

  const courseCount = new Set(subjects.map((s) => s.code)).size;
  const section = userProfile?.section && userProfile.section !== 'N.A.' ? userProfile.section : '';
  const details = [userProfile?.branch, section && `section ${section}`].filter(Boolean).join(', ');

  const addTimetableAgain = () => {
    if (!isPremium) return navigation.navigate('Premium');
    if (subjects.length === 0) return navigation.navigate('Import', { importMode: 'overwrite' });
    Alert.alert('Add timetable again', 'What should happen to your current timetable?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Add to it', onPress: () => navigation.navigate('Import', { importMode: 'merge' }) },
      { text: 'Replace it', style: 'destructive', onPress: () => navigation.navigate('Import', { importMode: 'overwrite' }) },
    ]);
  };

  const toggleReminder = async (on: boolean) => {
    setReminderOn(on);
    await saveReminderConfig(on, reminderTime);
  };

  const onPickTime = async (_: unknown, date?: Date) => {
    if (Platform.OS === 'android') setPickerOpen(false);
    if (!date) return;
    const t = `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
    setReminderTime(t);
    await saveReminderConfig(reminderOn, t);
  };

  const pickerValue = (() => {
    const [h, m] = reminderTime.split(':').map((x) => parseInt(x, 10));
    const d = new Date();
    d.setHours(isNaN(h) ? 20 : h, isNaN(m) ? 0 : m, 0, 0);
    return d;
  })();

  const signOut = () =>
    Alert.alert('Sign out?', 'Your marks stay saved to your account.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Sign out',
        onPress: async () => {
          const { error } = await supabase.auth.signOut();
          if (error) {
            Alert.alert("Couldn't sign out", 'Check your connection, then try again.');
            return;
          }
          clearForSignOut();
          navigation.reset({ index: 0, routes: [{ name: 'Auth' }] });
        },
      },
    ]);

  const deleteData = () =>
    Alert.alert(
      'Delete all attendance data?',
      "Your marks, courses and timetable will be removed from this phone and your account. This can't be undone.",
      [
        { text: 'Keep data', style: 'cancel' },
        {
          text: 'Delete data',
          style: 'destructive',
          onPress: () => {
            wipeAllData()
              .then(() => showToast('Data deleted'))
              .catch((e) => console.error('Failed to delete data:', e));
            navigation.navigate('Main', { screen: 'Today' });
          },
        },
      ]
    );

  const premiumDetail = isPremium
    ? premiumUntil
      ? `Active until ${formatPremiumDate(premiumUntil)}`
      : 'Active'
    : premiumUntil
      ? `Ended ${formatPremiumDate(premiumUntil)}`
      : 'Add your timetable from a photo or PDF';

  return (
    <Screen>
      <PageTitle title="Profile" subtitle={email || undefined} />
      <ScrollView contentContainerStyle={{ paddingHorizontal: GUTTER, paddingBottom: 48 }}>
        <Group>
          <Row title={userProfile?.userName || 'Add your name'} detail={details || 'Add your branch and section'} onPress={() => setEditing(true)} last />
        </Group>

        <Group title="Timetable">
          <Row
            title="Edit timetable"
            detail={courseCount ? `${courseCount} ${courseCount === 1 ? 'course' : 'courses'}` : 'Not added yet'}
            onPress={() => navigation.navigate('Timetable', subjects.length ? {} : { parsedSubjects: [] })}
          />
          <Row title="Add timetable again" detail={isPremium ? 'From a photo or PDF' : 'Needs Premium'} onPress={addTimetableAgain} last />
        </Group>

        <Group title="Reminder" footer="A daily notification to mark your classes.">
          <Row title="Daily reminder" right={<Switch value={reminderOn} onValueChange={toggleReminder} label="Daily reminder" />} last={!reminderOn} />
          {reminderOn && (
            <Row title="Time" detail={reminderTime} onPress={() => setPickerOpen(true)} last />
          )}
        </Group>
        {pickerOpen && (
          <DateTimePicker value={pickerValue} mode="time" is24Hour display={Platform.OS === 'ios' ? 'spinner' : 'default'} onChange={onPickTime} />
        )}
        {pickerOpen && Platform.OS === 'ios' && <Button label="Done" variant="plain" onPress={() => setPickerOpen(false)} />}

        <Group title="Premium">
          <Row title="Attenzex Premium" detail={premiumDetail} onPress={() => navigation.navigate('Premium')} last />
        </Group>

        {isAdmin && (
          <Group title="Admin">
            <Row title="Coupons and price" onPress={() => navigation.navigate('Admin')} last />
          </Group>
        )}

        <View style={{ marginTop: 28, alignItems: 'flex-start', gap: 4 }}>
          <Button label="Sign out" variant="plain" onPress={signOut} />
          <Button label="Delete data" variant="destructive" onPress={deleteData} />
        </View>
      </ScrollView>

      {editing && <DetailsSheet onClose={() => setEditing(false)} />}
    </Screen>
  );
}

function DetailsSheet({ onClose }: { onClose: () => void }) {
  const userProfile = useAppStore((s) => s.userProfile);
  const setUserProfile = useAppStore((s) => s.setUserProfile);
  const [name, setName] = useState(userProfile?.userName || '');
  const [branch, setBranch] = useState(userProfile?.branch || '');
  const [section, setSection] = useState(userProfile?.section && userProfile.section !== 'N.A.' ? userProfile.section : '');
  const [tried, setTried] = useState(false);
  const [saving, setSaving] = useState(false);

  const save = async () => {
    setTried(true);
    if (!name.trim() || !branch.trim()) return;
    setSaving(true);
    const next = {
      ...userProfile,
      userName: name.trim(),
      branch: branch.trim(),
      section: section.trim() || 'N.A.',
      year: userProfile?.year || 'N.A.',
      semester: userProfile?.semester || 'N.A.',
    };
    const { data: { session } } = await supabase.auth.getSession();
    if (session?.user) {
      const { error } = await supabase
        .from('profiles')
        .update({ name: next.userName, branch: next.branch, section: next.section, updated_at: new Date().toISOString() })
        .eq('id', session.user.id);
      if (error) console.log('Error saving profile:', error);
    }
    setUserProfile(next);
    setSaving(false);
    onClose();
    showToast('Profile saved');
  };

  return (
    <Sheet visible title="Your details" onClose={onClose} footer={<Button label="Save" onPress={save} loading={saving} />}>
      <Field label="Name" value={name} onChangeText={setName} autoCapitalize="words" error={tried && !name.trim() ? 'Add your name.' : undefined} />
      <Field label="Branch" value={branch} onChangeText={setBranch} error={tried && !branch.trim() ? 'Add your branch.' : undefined} />
      <Field
        label="Section"
        value={section}
        onChangeText={setSection}
        autoCapitalize="characters"
        hint="As written on your timetable. Used to pick out your classes from a shared one."
      />
    </Sheet>
  );
}
