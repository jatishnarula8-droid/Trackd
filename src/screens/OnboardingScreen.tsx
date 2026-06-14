import React, { useState } from 'react';
import { View, Text, StyleSheet, TextInput, TouchableOpacity, ScrollView, StatusBar, Dimensions, KeyboardAvoidingView, Platform, Alert } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { ArrowRight, ChevronDown, User, Info, HelpCircle } from 'lucide-react-native';
import { useAppStore } from '../store';
import { AppTheme } from '../theme';
import { RootStackParamList } from '../../App';

const { width } = Dimensions.get('window');

const BRANCH_OPTIONS = [
  'Computer Science',
  'Mechanical Engineering',
  'Aerospace Engineering',
  'Biotechnology',
  'Electronics and communication',
  'Arificial Intelligence and data science',
  'Civil Engineering',
  'Metallurgy',
  'Electrical Engineering',
  'Other'
];



export function OnboardingScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const setUserProfile = useAppStore(state => state.setUserProfile);
  const setFirstLaunch = useAppStore(state => state.setFirstLaunch);

  const [name, setName] = useState('');
  const [branch, setBranch] = useState('');
  const [customBranch, setCustomBranch] = useState('');
  const [section, setSection] = useState('');

  // Dropdown visibility states
  const [openDropdown, setOpenDropdown] = useState<'branch' | null>(null);

  const handleDropdownPress = (type: 'branch') => {
    setOpenDropdown(openDropdown === type ? null : type);
  };

  const handleSelectOption = (type: 'branch', value: string) => {
    if (type === 'branch') setBranch(value);
    setOpenDropdown(null);
  };

  const handleGetStarted = () => {
    if (!name.trim()) {
      Alert.alert('Missing Field', 'Please enter your name');
      return;
    }
    if (!branch) {
      Alert.alert('Missing Field', 'Please select your branch');
      return;
    }
    if (branch === 'Other' && !customBranch.trim()) {
      Alert.alert('Missing Field', 'Please enter your custom branch name');
      return;
    }

    const sectionValue = section.trim() || 'N.A.';

    setUserProfile({
      userName: name.trim(),
      branch: branch === 'Other' ? customBranch.trim() : branch,
      year: 'N.A.',
      semester: 'N.A.',
      section: sectionValue
    });

    // Proceed to Import timetable screen
    navigation.navigate('Import');
  };

  const insets = useSafeAreaInsets();

  return (
    <SafeAreaView style={styles.safeContainer} edges={['top', 'left', 'right']}>
      <StatusBar barStyle="light-content" backgroundColor="transparent" translucent />

      {/* Decorative Glows */}
      <View style={styles.glowTop} pointerEvents="none" />
      <View style={styles.glowBottom} pointerEvents="none" />

      {/* Fixed Top Profile Area */}
      <View style={styles.topProfileBar}>
        <View style={styles.profileMeta}>
          <View style={styles.avatarBorder}>
            <View style={styles.avatarInner}>
              <User color={AppTheme.colors.primary} size={18} />
            </View>
          </View>
          <View>
            <Text style={styles.kineticLabel}>WELCOME TO</Text>
            <Text style={styles.kineticId}>Trackd!</Text>
          </View>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContainer} keyboardShouldPersistTaps="handled">
        {/* Header */}
        <View style={styles.header}>
          <Text style={styles.title}>Setup Your Profile</Text>
        </View>

        {/* Inputs */}
        <View style={styles.formContainer}>
          {/* Input: Name */}
          <View style={styles.inputGroup}>
            <Text style={styles.label}>Student Name</Text>
            <View style={styles.inputWrapper}>
              <TextInput
                style={styles.textInput}
                placeholder="e.g. Jatish Narula"
                placeholderTextColor={AppTheme.colors.textSecondary + '70'}
                value={name}
                onChangeText={setName}
              />
            </View>
          </View>

          {/* Select: Branch */}
          <View style={styles.inputGroup}>
            <Text style={styles.label}>Select Branch</Text>
            <TouchableOpacity
              style={[styles.dropdownTrigger, openDropdown === 'branch' && styles.dropdownTriggerActive]}
              onPress={() => handleDropdownPress('branch')}
              activeOpacity={0.8}
            >
              <Text style={branch ? styles.dropdownText : styles.placeholderText}>
                {branch === 'Other' ? 'Other (Custom)' : (branch || 'Engineering, Arts, or Sciences...')}
              </Text>
              <ChevronDown color={AppTheme.colors.textSecondary} size={18} />
            </TouchableOpacity>
            {openDropdown === 'branch' && (
              <ScrollView style={styles.dropdownOptionsScroll} nestedScrollEnabled>
                <View style={styles.dropdownOptions}>
                  {BRANCH_OPTIONS.map((opt) => (
                    <TouchableOpacity
                      key={opt}
                      style={[styles.optionItem, branch === opt && styles.optionItemActive]}
                      onPress={() => handleSelectOption('branch', opt)}
                    >
                      <Text style={[styles.optionText, branch === opt && styles.optionTextActive]}>{opt}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </ScrollView>
            )}
          </View>

          {/* Custom Branch input when 'Other' selected */}
          {branch === 'Other' && (
            <View style={styles.inputGroup}>
              <Text style={styles.label}>Custom Branch Name</Text>
              <View style={styles.inputWrapper}>
                <TextInput
                  style={styles.textInput}
                  placeholder="e.g. Chemical Engineering"
                  placeholderTextColor={AppTheme.colors.textSecondary + '70'}
                  value={customBranch}
                  onChangeText={setCustomBranch}
                />
              </View>
            </View>
          )}


          {/* Input: Section */}
          <View style={styles.inputGroup}>
            <Text style={styles.label}>Section</Text>
            <View style={styles.inputWrapper}>
              <TextInput
                style={styles.textInput}
                placeholder="e.g. A3 (N.A. if non applicable)"
                placeholderTextColor={AppTheme.colors.textSecondary + '70'}
                value={section}
                onChangeText={setSection}
                autoCapitalize="characters"
              />
            </View>
          </View>
        </View>
      </ScrollView>

      {/* Bottom Button Anchor */}
      <View style={[styles.bottomAnchor, { paddingBottom: Math.max(insets.bottom + 16, 24) }]}>
        <TouchableOpacity style={styles.getStartedButton} onPress={handleGetStarted} activeOpacity={0.9}>
          <Text style={styles.getStartedText}>Get Started</Text>
          <ArrowRight color={AppTheme.colors.onPrimary} size={18} />
        </TouchableOpacity>
        <View style={styles.dotContainer}>
          <View style={[styles.dot, styles.activeDot]} />
          <View style={styles.dot} />
          <View style={styles.dot} />
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeContainer: { flex: 1, backgroundColor: AppTheme.colors.background },
  glowTop: { position: 'absolute', top: -100, right: -100, width: 300, height: 300, borderRadius: 150, backgroundColor: AppTheme.colors.primary + '08' },
  glowBottom: { position: 'absolute', bottom: -100, left: -100, width: 300, height: 300, borderRadius: 150, backgroundColor: AppTheme.colors.primary + '03' },

  topProfileBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: AppTheme.spacing.lg, paddingTop: 16, paddingBottom: 10, zIndex: 30 },
  profileMeta: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatarBorder: { width: 36, height: 36, borderRadius: 18, borderWidth: 1, borderColor: AppTheme.colors.primary + '40', padding: 2, justifyContent: 'center', alignItems: 'center' },
  avatarInner: { width: '100%', height: '100%', borderRadius: 16, backgroundColor: AppTheme.colors.surfaceLowest, justifyContent: 'center', alignItems: 'center' },
  kineticLabel: { ...AppTheme.typography.label, fontSize: 10, color: AppTheme.colors.primary, letterSpacing: 1.8 },
  kineticId: { ...AppTheme.typography.h3, fontSize: 18, fontWeight: '700', color: AppTheme.colors.textPrimary },

  scrollContainer: { paddingHorizontal: AppTheme.spacing.lg, paddingTop: 20, paddingBottom: 160 },
  header: { marginBottom: 32, gap: 10 },
  initializationRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  indicatorBar: { width: 32, height: 3, backgroundColor: AppTheme.colors.primary, borderRadius: 2 },
  protocolText: { ...AppTheme.typography.label, fontSize: 10, color: AppTheme.colors.textSecondary, letterSpacing: 2 },
  title: { ...AppTheme.typography.display, fontSize: 36, color: AppTheme.colors.textPrimary, letterSpacing: -0.8 },
  subtitle: { ...AppTheme.typography.body, color: AppTheme.colors.textSecondary, lineHeight: 22 },

  formContainer: { gap: 20 },
  inputGroup: { gap: 8 },
  label: { ...AppTheme.typography.label, fontSize: 10, color: AppTheme.colors.textSecondary, letterSpacing: 1.5, marginLeft: 4 },
  inputWrapper: { backgroundColor: 'rgba(255,255,255,0.03)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)', borderRadius: AppTheme.borderRadius.md, paddingHorizontal: 16, paddingVertical: 14 },
  textInput: { color: AppTheme.colors.textPrimary, fontSize: 16, fontWeight: '500' },

  dropdownTrigger: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: 'rgba(255,255,255,0.03)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)', borderRadius: AppTheme.borderRadius.md, paddingHorizontal: 16, paddingVertical: 16 },
  dropdownTriggerActive: { borderColor: AppTheme.colors.primary + '50' },
  dropdownText: { color: AppTheme.colors.textPrimary, fontSize: 16, fontWeight: '500' },
  placeholderText: { color: AppTheme.colors.textSecondary + '70', fontSize: 16, fontWeight: '400' },

  dropdownOptionsScroll: { maxHeight: 220, borderWidth: 1, borderColor: AppTheme.colors.border, borderRadius: AppTheme.borderRadius.md, marginTop: 4, overflow: 'hidden' },
  dropdownOptions: { backgroundColor: AppTheme.colors.card, overflow: 'hidden' },
  optionItem: { paddingHorizontal: 16, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.02)' },
  optionItemActive: { backgroundColor: AppTheme.colors.primary + '15' },
  optionText: { color: AppTheme.colors.textPrimary, fontSize: 15, fontWeight: '500' },
  optionTextActive: { color: AppTheme.colors.primary, fontWeight: '700' },

  infoBox: { marginTop: 32, padding: 16, borderRadius: AppTheme.borderRadius.md, borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)', backgroundColor: AppTheme.colors.surfaceLowest, flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  infoIcon: { marginTop: 2 },
  infoText: { flex: 1, ...AppTheme.typography.caption, fontSize: 12, color: AppTheme.colors.textSecondary, lineHeight: 18 },
  boldText: { color: AppTheme.colors.textPrimary, fontWeight: '700' },

  bottomAnchor: { position: 'absolute', bottom: 0, left: 0, right: 0, padding: AppTheme.spacing.lg, paddingBottom: 32, backgroundColor: AppTheme.colors.background, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.02)' },
  getStartedButton: { backgroundColor: AppTheme.colors.primary, padding: 18, borderRadius: AppTheme.borderRadius.md, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 8, shadowColor: AppTheme.colors.primary, shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.3, shadowRadius: 16, elevation: 8, marginHorizontal: 20 },
  getStartedText: { color: AppTheme.colors.onPrimary, fontSize: 16, fontWeight: '800', letterSpacing: 2, textTransform: 'uppercase' },
  dotContainer: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 6, marginTop: 16 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: AppTheme.colors.textSecondary, opacity: 0.3 },
  activeDot: { backgroundColor: AppTheme.colors.primary, opacity: 1 }
});
