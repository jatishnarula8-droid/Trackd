import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppStore } from '../store';
import { supabase } from '../services/supabase';
import { colors, GUTTER } from '../theme';
import { Button, Chip, Field, Screen, T } from '../ui';
import { RootStackParamList } from '../../App';

const BRANCHES = ['CSE', 'ECE', 'EE', 'ME', 'CE', 'IT', 'Chemical', 'Other'];
const BRANCH_NAMES: Record<string, string> = {
  CSE: 'Computer Science',
  ECE: 'Electronics and Communication',
  EE: 'Electrical',
  ME: 'Mechanical',
  CE: 'Civil',
  IT: 'Information Technology',
};
const TARGETS = [75, 80, 85];

export function OnboardingScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const insets = useSafeAreaInsets();
  const userProfile = useAppStore((s) => s.userProfile);
  const setUserProfile = useAppStore((s) => s.setUserProfile);

  const known = userProfile?.branch && BRANCHES.includes(userProfile.branch);
  const [name, setName] = useState(userProfile?.userName || '');
  const [branch, setBranch] = useState(known ? userProfile!.branch : userProfile?.branch ? 'Other' : '');
  const [customBranch, setCustomBranch] = useState(userProfile?.branch && !known ? userProfile.branch : '');
  const [section, setSection] = useState(userProfile?.section && userProfile.section !== 'N.A.' ? userProfile.section : '');
  const [target, setTarget] = useState(userProfile?.target ?? 75);
  const [tried, setTried] = useState(false);
  const [saving, setSaving] = useState(false);

  const finalBranch = branch === 'Other' ? customBranch.trim() : branch;
  const errors = {
    name: !name.trim() ? 'Add your name.' : undefined,
    branch: !branch ? 'Pick your branch.' : branch === 'Other' && !customBranch.trim() ? 'Add your branch.' : undefined,
    section: !section.trim() ? 'Add your section.' : undefined,
  };

  const submit = async () => {
    setTried(true);
    if (errors.name || errors.branch || errors.section) return;
    setSaving(true);
    const { data: { session } } = await supabase.auth.getSession();
    if (session?.user) {
      const { error } = await supabase
        .from('profiles')
        .update({ name: name.trim(), branch: finalBranch, section: section.trim(), updated_at: new Date().toISOString() })
        .eq('id', session.user.id);
      if (error) console.log('Error saving profile during onboarding:', error);
    }
    setUserProfile({ userName: name.trim(), branch: finalBranch, section: section.trim(), year: 'N.A.', semester: 'N.A.', target });
    setSaving(false);
    navigation.navigate('Import', { importMode: 'overwrite' });
  };

  return (
    <Screen>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <T v="heading" accessibilityRole="header">Set up your semester</T>
          <T v="body" color={colors.inkSoft} style={{ marginTop: 6 }}>
            Your section tells Attenzex which classes are yours when one timetable covers several sections.
          </T>

          <View style={{ gap: 24, marginTop: 28 }}>
            <Field label="Name" value={name} onChangeText={setName} autoCapitalize="words" textContentType="name" error={tried ? errors.name : undefined} />

            <View style={{ gap: 8 }}>
              <T v="small">Branch</T>
              <View style={styles.chips}>
                {BRANCHES.map((b) => (
                  <Chip key={b} label={b} accessibilityLabel={BRANCH_NAMES[b] || b} selected={branch === b} onPress={() => setBranch(b)} />
                ))}
              </View>
              {branch === 'Other' && (
                <Field label="Branch name" value={customBranch} onChangeText={setCustomBranch} placeholder="Metallurgy" style={{ marginTop: 8 }} />
              )}
              {tried && !!errors.branch && <T v="small" color={colors.danger}>{errors.branch}</T>}
            </View>

            <Field
              label="Section"
              value={section}
              onChangeText={setSection}
              autoCapitalize="characters"
              placeholder="A2"
              hint="As written on your timetable."
              error={tried ? errors.section : undefined}
            />

            <View style={{ gap: 8 }}>
              <T v="small">Attendance target</T>
              <View style={styles.chips}>
                {TARGETS.map((t) => (
                  <Chip key={t} label={`${t}%`} selected={target === t} onPress={() => setTarget(t)} />
                ))}
              </View>
              <T v="small" color={colors.inkSoft}>Most colleges use 75%. You can change it for each course later.</T>
            </View>
          </View>
        </ScrollView>
        <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 16) }]}>
          <Button label="Continue" onPress={submit} loading={saving} />
        </View>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: GUTTER, paddingTop: 32, paddingBottom: 24 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  footer: { paddingHorizontal: GUTTER, paddingTop: 12 },
});
