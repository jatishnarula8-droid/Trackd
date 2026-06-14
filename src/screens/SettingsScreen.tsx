import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  StatusBar,
  Alert,
  TextInput,
  KeyboardAvoidingView,
  Platform
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { ChevronLeft, Trash2, Terminal, AlertTriangle, Plus, Minus, Check } from 'lucide-react-native';
import { useAppStore } from '../store';
import { AppTheme } from '../theme';
import { RootStackParamList } from '../../App';
import { Subject } from '../types';
import DateTimePicker from '@react-native-community/datetimepicker';
import { getReminderConfig, saveReminderConfig } from '../services/notifications';


interface SubjectHistoricCardProps {
  subject: Subject;
  onUpdate: (subject: Subject, type: 'present' | 'absent', newVal: number) => void;
}

function SubjectHistoricCard({ subject, onUpdate }: SubjectHistoricCardProps) {
  const [present, setPresent] = useState(subject.initialPresent || 0);
  const [absent, setAbsent] = useState(subject.initialAbsent || 0);

  // Sync with store if store changes externally (e.g. initial load or reset)
  useEffect(() => {
    setPresent(subject.initialPresent || 0);
  }, [subject.initialPresent]);

  useEffect(() => {
    setAbsent(subject.initialAbsent || 0);
  }, [subject.initialAbsent]);

  const handleAdjust = (type: 'present' | 'absent', change: number) => {
    if (type === 'present') {
      const newVal = Math.max(0, present + change);
      setPresent(newVal);
      onUpdate(subject, 'present', newVal);
    } else {
      const newVal = Math.max(0, absent + change);
      setAbsent(newVal);
      onUpdate(subject, 'absent', newVal);
    }
  };

  const handleTextChange = (type: 'present' | 'absent', text: string) => {
    const parsed = parseInt(text.replace(/[^0-9]/g, ''), 10);
    const newVal = isNaN(parsed) ? 0 : parsed;
    if (type === 'present') {
      setPresent(newVal);
      onUpdate(subject, 'present', newVal);
    } else {
      setAbsent(newVal);
      onUpdate(subject, 'absent', newVal);
    }
  };

  return (
    <View style={styles.subjectCard}>
      <View style={styles.subjectHeader}>
        <Text style={styles.subjectName}>{subject.name}</Text>
        <Text style={styles.subjectCode}>{subject.code}</Text>
      </View>

      <View style={styles.adjustersRow}>
        {/* Present Adjuster */}
        <View style={styles.adjusterBox}>
          <Text style={styles.adjusterLabel}>PRE-JOIN PRESENT</Text>
          <View style={styles.counterRow}>
            <TouchableOpacity
              style={styles.counterBtn}
              onPress={() => handleAdjust('present', -1)}
              activeOpacity={0.7}
            >
              <Minus color={AppTheme.colors.textPrimary} size={14} />
            </TouchableOpacity>

            <TextInput
              keyboardType="numeric"
              style={styles.counterInput}
              value={present.toString()}
              onChangeText={(text) => handleTextChange('present', text)}
              selectTextOnFocus
            />

            <TouchableOpacity
              style={styles.counterBtn}
              onPress={() => handleAdjust('present', 1)}
              activeOpacity={0.7}
            >
              <Plus color={AppTheme.colors.textPrimary} size={14} />
            </TouchableOpacity>
          </View>
        </View>

        {/* Absent Adjuster */}
        <View style={styles.adjusterBox}>
          <Text style={styles.adjusterLabel}>PRE-JOIN ABSENT</Text>
          <View style={styles.counterRow}>
            <TouchableOpacity
              style={styles.counterBtn}
              onPress={() => handleAdjust('absent', -1)}
              activeOpacity={0.7}
            >
              <Minus color={AppTheme.colors.textPrimary} size={14} />
            </TouchableOpacity>

            <TextInput
              keyboardType="numeric"
              style={styles.counterInput}
              value={absent.toString()}
              onChangeText={(text) => handleTextChange('absent', text)}
              selectTextOnFocus
            />

            <TouchableOpacity
              style={styles.counterBtn}
              onPress={() => handleAdjust('absent', 1)}
              activeOpacity={0.7}
            >
              <Plus color={AppTheme.colors.textPrimary} size={14} />
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </View>
  );
}

export function SettingsScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const subjects = useAppStore((state) => state.subjects);
  const updateSubject = useAppStore((state) => state.updateSubject);
  const resetStore = useAppStore((state) => state.resetStore);
  const insets = useSafeAreaInsets();

  const [reminderEnabled, setReminderEnabled] = useState(true);
  const [reminderTime, setReminderTime] = useState('20:00');
  const [showTimePicker, setShowTimePicker] = useState(false);

  const pendingUpdatesRef = useRef<{ [key: string]: { present: number; absent: number } }>({});
  const timerRef = useRef<any>(null);

  // Clear timeout on unmount and flush updates
  useEffect(() => {
    // Load existing reminder settings
    const loadSettings = async () => {
      const config = await getReminderConfig();
      setReminderEnabled(config.enabled);
      setReminderTime(config.time);
    };
    loadSettings();

    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }
      const pending = pendingUpdatesRef.current;
      Object.keys(pending).forEach(id => {
        const subject = useAppStore.getState().subjects.find(s => s.id === id);
        if (subject) {
          useAppStore.getState().updateSubject({
            ...subject,
            initialPresent: pending[id].present,
            initialAbsent: pending[id].absent,
          });
        }
      });
    };
  }, []);

  const handleToggleReminder = async () => {
    const newVal = !reminderEnabled;
    setReminderEnabled(newVal);
    await saveReminderConfig(newVal, reminderTime);
  };

  const handleTimeChange = async (event: any, selectedDate?: Date) => {
    if (Platform.OS === 'android') {
      setShowTimePicker(false);
    }
    
    if (selectedDate) {
      const hours = selectedDate.getHours().toString().padStart(2, '0');
      const minutes = selectedDate.getMinutes().toString().padStart(2, '0');
      const timeStr = `${hours}:${minutes}`;
      setReminderTime(timeStr);
      await saveReminderConfig(reminderEnabled, timeStr);
    }
  };

  const formatTime12Hour = (time24: string) => {
    const [hourStr, minStr] = time24.split(':');
    let hour = parseInt(hourStr, 10);
    const minute = minStr;
    const ampm = hour >= 12 ? 'PM' : 'AM';
    hour = hour % 12;
    hour = hour ? hour : 12;
    return `${hour}:${minute} ${ampm}`;
  };

  const handleUpdate = (subject: Subject, type: 'present' | 'absent', newVal: number) => {
    if (!pendingUpdatesRef.current[subject.id]) {
      pendingUpdatesRef.current[subject.id] = {
        present: subject.initialPresent || 0,
        absent: subject.initialAbsent || 0,
      };
    }
    pendingUpdatesRef.current[subject.id][type] = newVal;

    if (timerRef.current) {
      clearTimeout(timerRef.current);
    }

    timerRef.current = setTimeout(() => {
      const pending = pendingUpdatesRef.current;
      Object.keys(pending).forEach(id => {
        const sub = useAppStore.getState().subjects.find(s => s.id === id);
        if (sub) {
          updateSubject({
            ...sub,
            initialPresent: pending[id].present,
            initialAbsent: pending[id].absent,
          });
        }
      });
      pendingUpdatesRef.current = {};
    }, 400); // 400ms debounce
  };

  const handleWipeData = () => {
    Alert.alert(
      "Wipe Terminal",
      "Are you sure you want to completely erase all attendance logs, subjects, and settings from this terminal?",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "WIPE SYSTEM",
          style: "destructive",
          onPress: () => {
            resetStore();
            navigation.reset({
              index: 0,
              routes: [{ name: 'Onboarding' }],
            });
          }
        }
      ]
    );
  };

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <StatusBar barStyle="light-content" backgroundColor="transparent" translucent />

      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backButton}
          onPress={() => {
            if (navigation.canGoBack()) {
              navigation.goBack();
            } else {
              navigation.navigate('Home');
            }
          }}
          activeOpacity={0.7}
        >
          <ChevronLeft color={AppTheme.colors.primary} size={22} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Old logs</Text>
        <View style={{ width: 40 }} />
      </View>

      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={{ flex: 1 }}
      >
        <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">

          {/* Intro Section */}
          <View style={styles.introCard}>
            <View style={styles.introHeader}>
              <Text style={styles.introTitle}>WELCOME!</Text>
            </View>
            <Text style={styles.introBody}>
              This utility is for those who came to the app after the starting of the semester. You can add the prior classes you attended or missed here so your statistics remain accurate.
            </Text>
          </View>

          {/* Daily Reminder Section */}
          <Text style={styles.sectionHeader}>Reminders</Text>
          <View style={styles.reminderCard}>
            <View style={styles.reminderHeader}>
              <View style={styles.reminderInfo}>
                <Text style={styles.reminderTitle}>DAILY REMINDER</Text>
                <Text style={styles.reminderBody}>Receive a prompt to mark attendance every day.</Text>
              </View>
              <TouchableOpacity 
                activeOpacity={0.8}
                onPress={handleToggleReminder}
                style={[
                  styles.customSwitch, 
                  reminderEnabled ? styles.customSwitchOn : styles.customSwitchOff
                ]}
              >
                <View style={[
                  styles.customSwitchThumb,
                  reminderEnabled ? styles.customSwitchThumbOn : styles.customSwitchThumbOff
                ]} />
              </TouchableOpacity>
            </View>

            {reminderEnabled && (
              <View style={styles.timePickerContainer}>
                <Text style={styles.timeLabel}>Reminder Time</Text>
                <TouchableOpacity
                  style={styles.timeDisplayBox}
                  onPress={() => setShowTimePicker(true)}
                  activeOpacity={0.7}
                >
                  <Text style={styles.timeDisplayText}>{formatTime12Hour(reminderTime)}</Text>
                </TouchableOpacity>

                {showTimePicker && (
                  <DateTimePicker
                    value={(() => {
                      const [h, m] = reminderTime.split(':');
                      const d = new Date();
                      d.setHours(parseInt(h, 10));
                      d.setMinutes(parseInt(m, 10));
                      return d;
                    })()}
                    mode="time"
                    is24Hour={false}
                    display={Platform.OS === 'ios' ? 'spinner' : 'default'}
                    onChange={handleTimeChange}
                  />
                )}
              </View>
            )}
          </View>

          {/* Historic Logs Section */}
          <Text style={styles.sectionHeader}>Historic Attendance Logs</Text>
          {subjects.length === 0 ? (
            <View style={styles.emptyCard}>
              <Text style={styles.emptyText}>No subjects currently imported.</Text>
              <Text style={styles.emptySubtext}>Please load your timetable first to configure historic logs.</Text>
            </View>
          ) : (
            subjects.map((sub) => (
              <SubjectHistoricCard
                key={sub.id}
                subject={sub}
                onUpdate={handleUpdate}
              />
            ))
          )}

          {/* Danger Zone */}
          <Text style={[styles.sectionHeader, { color: AppTheme.colors.danger, marginTop: 16 }]}>Danger Zone</Text>
          <View style={styles.dangerCard}>
            <View style={styles.dangerHeader}>
              <AlertTriangle color="#ff8d85" size={18} />
              <Text style={styles.dangerTitle}>SYSTEM TERMINATION</Text>
            </View>
            <Text style={styles.dangerBody}>
              Wiping system logs removes all subjects, settings, and attendance records permanently. This action is irreversible.
            </Text>
            <TouchableOpacity
              style={styles.wipeButton}
              onPress={handleWipeData}
              activeOpacity={0.8}
            >
              <Trash2 color={AppTheme.colors.onDanger} size={16} />
              <Text style={styles.wipeButtonText}>WIPE SYSTEM DATABASE</Text>
            </TouchableOpacity>
          </View>

          <View style={{ height: 100 }} />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: AppTheme.colors.background
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: AppTheme.spacing.md,
    paddingTop: 16,
    paddingBottom: 16,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.04)'
  },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.03)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    justifyContent: 'center',
    alignItems: 'center'
  },
  headerTitle: {
    ...AppTheme.typography.h2,
    fontSize: 16,
    color: AppTheme.colors.textPrimary,
    textTransform: 'uppercase',
    letterSpacing: 1
  },
  scrollContent: {
    paddingHorizontal: AppTheme.spacing.md,
    paddingTop: AppTheme.spacing.md,
    gap: 16
  },
  reminderCard: {
    backgroundColor: AppTheme.colors.card,
    borderRadius: AppTheme.borderRadius.md,
    padding: AppTheme.spacing.md,
    borderWidth: 1,
    borderColor: AppTheme.colors.border,
  },
  reminderHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  reminderInfo: {
    flex: 1,
    marginRight: 16,
  },
  reminderTitle: {
    ...AppTheme.typography.label,
    fontSize: 10,
    color: AppTheme.colors.primary,
    letterSpacing: 1.5,
    marginBottom: 4,
  },
  reminderBody: {
    ...AppTheme.typography.caption,
    fontSize: 12,
    color: AppTheme.colors.textSecondary,
    lineHeight: 16,
  },
  customSwitch: {
    width: 48,
    height: 26,
    borderRadius: 13,
    padding: 3,
    justifyContent: 'center',
  },
  customSwitchOn: {
    backgroundColor: AppTheme.colors.primary,
  },
  customSwitchOff: {
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
  },
  customSwitchThumb: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: AppTheme.colors.textPrimary,
  },
  customSwitchThumbOn: {
    alignSelf: 'flex-end',
  },
  customSwitchThumbOff: {
    alignSelf: 'flex-start',
  },
  timePickerContainer: {
    marginTop: AppTheme.spacing.md,
    paddingTop: AppTheme.spacing.md,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.04)',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  timeLabel: {
    ...AppTheme.typography.caption,
    fontSize: 13,
    color: AppTheme.colors.textPrimary,
  },
  timeDisplayBox: {
    backgroundColor: 'rgba(255,255,255,0.03)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    borderRadius: AppTheme.borderRadius.sm,
    paddingHorizontal: 16,
    paddingVertical: 10,
    minWidth: 110,
    alignItems: 'center',
  },
  timeDisplayText: {
    color: AppTheme.colors.primary,
    fontSize: 14,
    fontWeight: '700',
  },
  introCard: {
    backgroundColor: 'rgba(255,255,255,0.02)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.05)',
    borderRadius: AppTheme.borderRadius.md,
    padding: AppTheme.spacing.md,
    borderLeftWidth: 4,
    borderLeftColor: AppTheme.colors.primary,
  },
  introHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 6
  },
  introTitle: {
    ...AppTheme.typography.label,
    fontSize: 10,
    color: AppTheme.colors.primary,
    letterSpacing: 1.5
  },
  introBody: {
    ...AppTheme.typography.caption,
    fontSize: 12,
    color: AppTheme.colors.textPrimary,
    lineHeight: 18
  },
  sectionHeader: {
    ...AppTheme.typography.label,
    fontSize: 11,
    letterSpacing: 1.5,
    color: AppTheme.colors.textSecondary,
    marginTop: 8
  },
  emptyCard: {
    backgroundColor: AppTheme.colors.surfaceLowest,
    borderRadius: AppTheme.borderRadius.md,
    padding: AppTheme.spacing.md,
    borderWidth: 1,
    borderColor: AppTheme.colors.border,
    alignItems: 'center'
  },
  emptyText: {
    ...AppTheme.typography.h3,
    fontSize: 14,
    color: AppTheme.colors.textPrimary
  },
  emptySubtext: {
    ...AppTheme.typography.caption,
    fontSize: 12,
    color: AppTheme.colors.textSecondary,
    marginTop: 4,
    textAlign: 'center'
  },
  subjectCard: {
    backgroundColor: AppTheme.colors.card,
    borderRadius: AppTheme.borderRadius.md,
    padding: AppTheme.spacing.md,
    borderWidth: 1,
    borderColor: AppTheme.colors.border
  },
  subjectHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.04)',
    paddingBottom: 10,
    marginBottom: 12
  },
  subjectName: {
    ...AppTheme.typography.h3,
    fontSize: 14,
    color: AppTheme.colors.textPrimary,
    flex: 1,
    marginRight: 8
  },
  subjectCode: {
    ...AppTheme.typography.caption,
    fontSize: 10,
    color: AppTheme.colors.textSecondary,
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
    textTransform: 'uppercase'
  },
  adjustersRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12
  },
  adjusterBox: {
    flex: 1,
    backgroundColor: 'rgba(255,255,255,0.01)',
    borderRadius: AppTheme.borderRadius.sm,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.03)',
    padding: 8,
    alignItems: 'center'
  },
  adjusterLabel: {
    fontSize: 8.5,
    fontWeight: '800',
    color: AppTheme.colors.textSecondary,
    marginBottom: 6,
    letterSpacing: 0.5
  },
  counterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
    gap: 6
  },
  counterBtn: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: 'rgba(255,255,255,0.03)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    justifyContent: 'center',
    alignItems: 'center'
  },
  counterInput: {
    flex: 1,
    height: 28,
    backgroundColor: 'rgba(0,0,0,0.2)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.06)',
    borderRadius: 6,
    textAlign: 'center',
    color: AppTheme.colors.textPrimary,
    fontSize: 13,
    fontWeight: '700',
    padding: 0
  },
  dangerCard: {
    backgroundColor: 'rgba(147, 0, 10, 0.05)',
    borderWidth: 1,
    borderColor: 'rgba(147, 0, 10, 0.2)',
    borderRadius: AppTheme.borderRadius.md,
    padding: AppTheme.spacing.md,
  },
  dangerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 6
  },
  dangerTitle: {
    ...AppTheme.typography.label,
    fontSize: 10,
    color: '#ff8d85',
    letterSpacing: 1.5
  },
  dangerBody: {
    ...AppTheme.typography.caption,
    fontSize: 12,
    color: AppTheme.colors.textPrimary,
    lineHeight: 18,
    marginBottom: 16
  },
  wipeButton: {
    flexDirection: 'row',
    backgroundColor: AppTheme.colors.danger,
    borderRadius: AppTheme.borderRadius.md,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8
  },
  wipeButtonText: {
    color: AppTheme.colors.onDanger,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.5
  }
});
