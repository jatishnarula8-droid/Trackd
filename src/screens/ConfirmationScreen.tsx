import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  StatusBar,
  Modal,
  TextInput,
  ScrollView,
  Alert,
  KeyboardAvoidingView,
  Platform
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation, useRoute } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { AppTheme } from '../theme';
import { useAppStore } from '../store';
import { Subject } from '../types';
import { RootStackParamList } from '../../App';
import { Trash2, Edit2, Check, Plus, X, ChevronLeft } from 'lucide-react-native';

const ALL_DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

const DEFAULT_TIME_SLOTS = [
  '08:00 - 08:50 AM',
  '09:00 - 09:50 AM',
  '10:00 - 10:50 AM',
  '11:00 - 11:50 AM',
  '12:00 - 12:50 PM',
  '01:00 - 01:50 PM',
  '02:00 - 02:50 PM',
  '03:00 - 03:50 PM',
  '04:00 - 04:50 PM',
  '05:00 - 05:50 PM',
];

function parseTimeToMinutes(timeStr: string): number {
  if (!timeStr || timeStr.toUpperCase() === 'N.A.') return 0;
  const normalized = timeStr.toUpperCase().replace(/\s+/g, '');
  const startPart = normalized.split('-')[0];
  const match = startPart.match(/(\d+):(\d+)(AM|PM)?/);
  if (!match) return 0;
  let hours = parseInt(match[1], 10);
  const minutes = parseInt(match[2], 10);
  const ampm = match[3];

  if (ampm === 'PM' && hours < 12) {
    hours += 12;
  } else if (ampm === 'AM' && hours === 12) {
    hours = 0;
  }
  return hours * 60 + minutes;
}

const getSortedTimeSlots = (subjectsList: Subject[]) => {
  const slotsSet = new Set<string>();
  subjectsList.forEach(s => {
    if (s.time && s.time.trim() && s.time.toUpperCase() !== 'N.A.') {
      slotsSet.add(s.time.trim());
    }
  });
  DEFAULT_TIME_SLOTS.forEach(slot => slotsSet.add(slot));
  return Array.from(slotsSet).sort((a, b) => {
    return parseTimeToMinutes(a) - parseTimeToMinutes(b);
  });
};

const isTimeMatch = (timeA: string, timeB: string) => {
  return timeA.toLowerCase().replace(/\s+/g, '') === timeB.toLowerCase().replace(/\s+/g, '');
};

const mergeSubjects = (existing: Subject[], imported: Subject[]) => {
  const merged = [...existing];
  imported.forEach(imp => {
    const matchIdx = merged.findIndex(s => s.code.toUpperCase() === imp.code.toUpperCase());
    if (matchIdx >= 0) {
      merged[matchIdx] = {
        ...merged[matchIdx],
        name: imp.name,
        teacher: imp.teacher,
        days: Array.from(new Set([...merged[matchIdx].days, ...imp.days])),
        time: imp.time,
      };
    } else {
      merged.push(imp);
    }
  });
  return merged;
};

export function ConfirmationScreen() {
  const route = useRoute<any>();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const storeSubjects = useAppStore(state => state.subjects);

  const [isMergedMode, setIsMergedMode] = useState<boolean>(
    route.params?.parsedSubjects && storeSubjects.length > 0 ? true : false
  );

  const [subjects, setSubjects] = useState<Subject[]>(() => {
    const imported = route.params?.parsedSubjects;
    if (imported && storeSubjects.length > 0) {
      return mergeSubjects(storeSubjects, imported);
    }
    return imported || storeSubjects || [];
  });

  const setStoreSubjects = useAppStore(state => state.setSubjects);
  const setFirstLaunch = useAppStore(state => state.setFirstLaunch);

  const isEditingExisting = route.params?.isEdit || (route.params?.parsedSubjects === undefined && storeSubjects.length > 0);

  // Modal & Form States
  const [isModalVisible, setIsModalVisible] = useState(false);
  const [modalMode, setModalMode] = useState<'add' | 'edit'>('add');
  const [editingIndex, setEditingIndex] = useState<number | null>(null);

  const [className, setClassName] = useState('');
  const [classCode, setClassCode] = useState('');
  const [classTeacher, setClassTeacher] = useState('');
  const [classTime, setClassTime] = useState('');
  const [classDays, setClassDays] = useState<string[]>([]);
  const [classThreshold, setClassThreshold] = useState('75');
  const [classInitialPresent, setClassInitialPresent] = useState('0');
  const [classInitialAbsent, setClassInitialAbsent] = useState('0');

  const timeSlots = React.useMemo(() => {
    return getSortedTimeSlots(subjects);
  }, [subjects]);

  const confirmAndSave = () => {
    setStoreSubjects(subjects);
    setFirstLaunch(false);
    navigation.replace('Home');
  };

  const removeSubject = (index: number) => {
    Alert.alert(
      "Delete Class",
      `Are you sure you want to remove "${subjects[index].name}"?`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: () => setSubjects(s => s.filter((_, i) => i !== index))
        }
      ]
    );
  };

  const openAddModal = () => {
    setModalMode('add');
    setEditingIndex(null);
    setClassName('');
    setClassCode('');
    setClassTeacher('');
    setClassTime('');
    setClassDays([]);
    setClassThreshold('75');
    setClassInitialPresent('0');
    setClassInitialAbsent('0');
    setIsModalVisible(true);
  };

  const openEditModal = (subject: Subject, index: number) => {
    setModalMode('edit');
    setEditingIndex(index);
    setClassName(subject.name);
    setClassCode(subject.code);
    setClassTeacher(subject.teacher);
    setClassTime(subject.time);
    setClassDays(subject.days);
    setClassThreshold(subject.threshold.toString());
    setClassInitialPresent((subject.initialPresent || 0).toString());
    setClassInitialAbsent((subject.initialAbsent || 0).toString());
    setIsModalVisible(true);
  };

  const handleCellPress = (day: string, slot: string, subject?: Subject) => {
    if (subject) {
      const idx = subjects.findIndex(s => s.id === subject.id);
      openEditModal(subject, idx);
    } else {
      setModalMode('add');
      setEditingIndex(null);
      setClassName('');
      setClassCode('');
      setClassTeacher('');
      setClassTime(slot);
      setClassDays([day]);
      setClassThreshold('75');
      setClassInitialPresent('0');
      setClassInitialAbsent('0');
      setIsModalVisible(true);
    }
  };

  const toggleDay = (day: string) => {
    if (classDays.includes(day)) {
      setClassDays(classDays.filter(d => d !== day));
    } else {
      setClassDays([...classDays, day]);
    }
  };

  const handleSave = () => {
    if (!className.trim()) {
      Alert.alert('Validation Error', 'Subject Name is required');
      return;
    }
    if (!classCode.trim()) {
      Alert.alert('Validation Error', 'Subject Code is required');
      return;
    }
    if (classDays.length === 0) {
      Alert.alert('Validation Error', 'Please select at least one schedule day');
      return;
    }

    const thresholdNum = parseInt(classThreshold, 10);
    if (isNaN(thresholdNum) || thresholdNum < 0 || thresholdNum > 100) {
      Alert.alert('Validation Error', 'Threshold must be a percentage between 0 and 100');
      return;
    }

    const initPresentNum = parseInt(classInitialPresent, 10) || 0;
    const initAbsentNum = parseInt(classInitialAbsent, 10) || 0;
    if (initPresentNum < 0 || initAbsentNum < 0) {
      Alert.alert('Validation Error', 'Historic counts cannot be negative.');
      return;
    }

    const savedSubject: Subject = {
      id: modalMode === 'edit' && editingIndex !== null && subjects[editingIndex]
        ? subjects[editingIndex].id
        : Date.now().toString() + Math.random().toString(),
      name: className.trim(),
      code: classCode.trim().toUpperCase(),
      teacher: classTeacher.trim() || 'Unknown',
      days: classDays,
      time: classTime.trim() || 'N.A.',
      threshold: thresholdNum,
      initialPresent: initPresentNum,
      initialAbsent: initAbsentNum,
    };

    if (modalMode === 'add') {
      setSubjects([...subjects, savedSubject]);
    } else if (modalMode === 'edit' && editingIndex !== null) {
      setSubjects(subjects.map((sub, idx) => idx === editingIndex ? savedSubject : sub));
    }

    setIsModalVisible(false);
  };

  const insets = useSafeAreaInsets();

  return (
    <SafeAreaView style={styles.safeContainer} edges={['top', 'left', 'right']}>
      <StatusBar barStyle="light-content" backgroundColor="transparent" translucent />

      {/* Header Container */}
      <View style={styles.headerRow}>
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
        <View style={styles.titleWrapper}>
          <Text style={styles.title}>{isEditingExisting ? "Manage Timetable" : "Confirm Timetable"}</Text>
          <Text style={styles.subtitle}>
            {isEditingExisting ? "Update or add schedule coordinates in your active terminal." : "Review or calibrate schedule coordinates before saving."}
          </Text>
        </View>

        {/* Add Class Button */}
        <TouchableOpacity style={styles.headerAddBtn} onPress={openAddModal} activeOpacity={0.7}>
          <Plus color={AppTheme.colors.primary} size={16} />
          <Text style={styles.headerAddBtnText}>Add Class</Text>
        </TouchableOpacity>
      </View>

      {/* Merge Banner Notification */}
      {route.params?.parsedSubjects && storeSubjects.length > 0 && (
        <View style={styles.mergeBanner}>
          <Text style={styles.mergeBannerText}>
            {isMergedMode
              ? `SYSTEM MERGE: Combined ${route.params.parsedSubjects.length} imported classes with your active schedule.`
              : "SYSTEM OVERWRITE: Replacing active schedule completely."}
          </Text>
          <TouchableOpacity
            style={styles.mergeBannerBtn}
            onPress={() => {
              if (isMergedMode) {
                setSubjects(route.params.parsedSubjects);
                setIsMergedMode(false);
              } else {
                setSubjects(mergeSubjects(storeSubjects, route.params.parsedSubjects));
                setIsMergedMode(true);
              }
            }}
            activeOpacity={0.7}
          >
            <Text style={styles.mergeBannerBtnText}>
              {isMergedMode ? "OVERWRITE INSTEAD" : "MERGE SCHEDULES"}
            </Text>
          </TouchableOpacity>
        </View>
      )}

      <View style={styles.container}>
        <ScrollView style={styles.gridVerticalScroll}>
          <ScrollView horizontal showsHorizontalScrollIndicator={true} contentContainerStyle={{ flexDirection: 'column' }}>
            <View style={styles.table}>
              {/* Header Row */}
              <View style={styles.tableRowHeader}>
                <View style={[styles.tableCellHeader, styles.timeColumn]}>
                  <Text style={styles.tableCellHeaderText}>Time</Text>
                </View>
                {ALL_DAYS.map((day) => (
                  <View key={day} style={styles.tableCellHeader}>
                    <Text style={styles.tableCellHeaderText}>{day.substring(0, 3)}</Text>
                  </View>
                ))}
              </View>
              
              {/* Data Rows */}
              {timeSlots.map((slot) => (
                <View key={slot} style={styles.tableRow}>
                  <View style={[styles.tableCell, styles.timeColumn, styles.timeCellBg]}>
                    <Text style={styles.timeText} numberOfLines={2}>{slot}</Text>
                  </View>
                  {ALL_DAYS.map((day) => {
                    const match = subjects.find(s =>
                      isTimeMatch(s.time, slot) &&
                      s.days.some(d => d.toLowerCase() === day.toLowerCase())
                    );
                    return (
                      <TouchableOpacity
                        key={day}
                        style={[styles.tableCell, match && styles.tableCellActive]}
                        onPress={() => handleCellPress(day, slot, match)}
                        activeOpacity={0.7}
                      >
                        <Text
                          style={[
                            styles.cellText,
                            match ? styles.cellTextActive : styles.cellTextEmpty
                          ]}
                          numberOfLines={3}
                        >
                          {match ? (match.code || match.name) : '---'}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              ))}
            </View>
          </ScrollView>
        </ScrollView>


        <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 16) }]}>
          <TouchableOpacity style={styles.saveButton} onPress={confirmAndSave} activeOpacity={0.8}>
            <Check color={AppTheme.colors.onPrimary} size={20} style={{ marginRight: 8 }} />
            <Text style={styles.saveButtonText}>
              {isEditingExisting ? "Save & Apply Changes" : "Confirm & Deploy Schedule"}
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Modern Cyberpunk Class Editor Modal */}
      <Modal
        animationType="slide"
        transparent={true}
        visible={isModalVisible}
        onRequestClose={() => setIsModalVisible(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalOverlay}
        >
          <View style={styles.modalContainer}>
            {/* Modal Header */}
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>
                {modalMode === 'add' ? 'ADD COORDINATE NODE' : 'CALIBRATE NODE'}
              </Text>
              <TouchableOpacity onPress={() => setIsModalVisible(false)} style={styles.closeButton}>
                <X color={AppTheme.colors.textSecondary} size={20} />
              </TouchableOpacity>
            </View>

            <ScrollView style={styles.modalForm} contentContainerStyle={styles.modalFormContent}>
              {/* Input: Name */}
              <View style={styles.inputGroup}>
                <Text style={styles.inputLabel}>Subject Name</Text>
                <View style={styles.inputWrapper}>
                  <TextInput
                    style={styles.textInput}
                    placeholder="e.g. Modern Physics - Lecture"
                    placeholderTextColor="rgba(255, 255, 255, 0.3)"
                    value={className}
                    onChangeText={setClassName}
                  />
                </View>
              </View>

              {/* Input: Code */}
              <View style={styles.inputGroup}>
                <Text style={styles.inputLabel}>Course Code</Text>
                <View style={styles.inputWrapper}>
                  <TextInput
                    style={styles.textInput}
                    placeholder="e.g. 22PHT102-L"
                    placeholderTextColor="rgba(255, 255, 255, 0.3)"
                    value={classCode}
                    onChangeText={setClassCode}
                    autoCapitalize="characters"
                  />
                </View>
              </View>

              {/* Input: Teacher */}
              <View style={styles.inputGroup}>
                <Text style={styles.inputLabel}>Instructor / Teacher</Text>
                <View style={styles.inputWrapper}>
                  <TextInput
                    style={styles.textInput}
                    placeholder="e.g. Dr. Manoj Kumar"
                    placeholderTextColor="rgba(255, 255, 255, 0.3)"
                    value={classTeacher}
                    onChangeText={setClassTeacher}
                  />
                </View>
              </View>

              {/* Input: Time */}
              <View style={styles.inputGroup}>
                <Text style={styles.inputLabel}>Time Schedule</Text>
                <View style={styles.inputWrapper}>
                  <TextInput
                    style={styles.textInput}
                    placeholder="e.g. 08:00-08:55AM"
                    placeholderTextColor="rgba(255, 255, 255, 0.3)"
                    value={classTime}
                    onChangeText={setClassTime}
                  />
                </View>
              </View>

              {/* Input: Threshold */}
              <View style={styles.inputGroup}>
                <Text style={styles.inputLabel}>Attendance Threshold (%)</Text>
                <View style={styles.inputWrapper}>
                  <TextInput
                    style={styles.textInput}
                    placeholder="75"
                    placeholderTextColor="rgba(255, 255, 255, 0.3)"
                    value={classThreshold}
                    onChangeText={setClassThreshold}
                    keyboardType="numeric"
                  />
                </View>
              </View>

              {/* Row for Initial Counts */}
              <View style={styles.formRow}>
                <View style={[styles.inputGroup, { flex: 1 }]}>
                  <Text style={styles.inputLabel}>Historic Present</Text>
                  <View style={styles.inputWrapper}>
                    <TextInput
                      style={styles.textInput}
                      placeholder="0"
                      placeholderTextColor="rgba(255, 255, 255, 0.3)"
                      value={classInitialPresent}
                      onChangeText={setClassInitialPresent}
                      keyboardType="numeric"
                    />
                  </View>
                </View>
                <View style={[styles.inputGroup, { flex: 1 }]}>
                  <Text style={styles.inputLabel}>Historic Absent</Text>
                  <View style={styles.inputWrapper}>
                    <TextInput
                      style={styles.textInput}
                      placeholder="0"
                      placeholderTextColor="rgba(255, 255, 255, 0.3)"
                      value={classInitialAbsent}
                      onChangeText={setClassInitialAbsent}
                      keyboardType="numeric"
                    />
                  </View>
                </View>
              </View>

              {/* Input: Days Selection */}
              <View style={styles.inputGroup}>
                <Text style={styles.inputLabel}>Days Recurrence</Text>
                <View style={styles.daysGrid}>
                  {ALL_DAYS.map((day) => {
                    const isSelected = classDays.includes(day);
                    return (
                      <TouchableOpacity
                        key={day}
                        style={[styles.dayChip, isSelected && styles.dayChipActive]}
                        onPress={() => toggleDay(day)}
                        activeOpacity={0.7}
                      >
                        <Text style={[styles.dayChipText, isSelected && styles.dayChipTextActive]}>
                          {day.substring(0, 3).toUpperCase()}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
            </ScrollView>

            {/* Modal Actions */}
            <View style={styles.modalActions}>
              <View style={styles.modalActionsRow}>
                <TouchableOpacity
                  style={styles.cancelButton}
                  onPress={() => setIsModalVisible(false)}
                  activeOpacity={0.7}
                >
                  <Text style={styles.cancelButtonText}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.saveModalButton}
                  onPress={handleSave}
                  activeOpacity={0.8}
                >
                  <Text style={styles.saveModalButtonText}>Apply Changes</Text>
                </TouchableOpacity>
              </View>
              {modalMode === 'edit' && (
                <TouchableOpacity
                  style={styles.deleteModalButton}
                  onPress={() => {
                    if (editingIndex !== null) {
                      setIsModalVisible(false);
                      removeSubject(editingIndex);
                    }
                  }}
                  activeOpacity={0.7}
                >
                  <Text style={styles.deleteModalButtonText}>Delete Class</Text>
                </TouchableOpacity>
              )}
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeContainer: { flex: 1, backgroundColor: AppTheme.colors.background },
  container: { flex: 1, backgroundColor: AppTheme.colors.background },

  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: AppTheme.spacing.md,
    paddingTop: AppTheme.spacing.lg,
    paddingBottom: AppTheme.spacing.xs
  },
  backButton: { 
    width: 40, 
    height: 40, 
    borderRadius: 20, 
    backgroundColor: 'rgba(255,255,255,0.03)', 
    borderWidth: 1, 
    borderColor: 'rgba(255,255,255,0.08)', 
    justifyContent: 'center', 
    alignItems: 'center',
    marginRight: 12
  },
  titleWrapper: { flex: 1 },
  title: { ...AppTheme.typography.h1, color: AppTheme.colors.textPrimary },
  subtitle: { ...AppTheme.typography.caption, color: AppTheme.colors.textSecondary, marginTop: 4 },

  headerAddBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(0, 255, 194, 0.08)',
    borderWidth: 1,
    borderColor: AppTheme.colors.primary + '30',
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: AppTheme.borderRadius.sm,
    gap: 6
  },
  headerAddBtnText: {
    color: AppTheme.colors.primary,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.5
  },

  list: { padding: AppTheme.spacing.md, paddingBottom: 100 },
  card: {
    flexDirection: 'row',
    backgroundColor: AppTheme.colors.card,
    padding: AppTheme.spacing.md,
    borderRadius: AppTheme.borderRadius.md,
    marginBottom: AppTheme.spacing.md,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: AppTheme.colors.border
  },
  cardInfo: { flex: 1 },
  subjectName: { ...AppTheme.typography.h3, marginBottom: 4, color: AppTheme.colors.textPrimary },
  subjectDetails: { ...AppTheme.typography.caption, color: AppTheme.colors.textSecondary, lineHeight: 18 },
  thresholdText: {
    fontSize: 10,
    fontWeight: '700',
    color: AppTheme.colors.primary + 'cf',
    marginTop: 4,
    textTransform: 'uppercase',
    letterSpacing: 0.5
  },

  actionsBox: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
    marginLeft: 8
  },
  iconButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.02)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.06)',
    justifyContent: 'center',
    alignItems: 'center'
  },

  footer: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    padding: AppTheme.spacing.md,
    backgroundColor: AppTheme.colors.surfaceLowest,
    borderTopWidth: 1,
    borderTopColor: AppTheme.colors.border
  },
  saveButton: {
    backgroundColor: AppTheme.colors.primary,
    padding: 16,
    borderRadius: AppTheme.borderRadius.md,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: AppTheme.colors.primary,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 8,
    elevation: 5
  },
  saveButtonText: { color: AppTheme.colors.onPrimary, fontSize: 16, fontWeight: '700', letterSpacing: 0.5 },

  emptyContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 32,
    marginTop: 40
  },
  emptyText: { ...AppTheme.typography.body, color: AppTheme.colors.textPrimary, textAlign: 'center', fontWeight: '600' },
  emptySubtext: { ...AppTheme.typography.caption, color: AppTheme.colors.textSecondary, textAlign: 'center', marginTop: 8, lineHeight: 18 },

  // Modal Styles
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.75)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalContainer: {
    width: '90%',
    maxHeight: '80%',
    backgroundColor: AppTheme.colors.card,
    borderRadius: AppTheme.borderRadius.lg,
    borderWidth: 1.5,
    borderColor: AppTheme.colors.primary + '40',
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.5,
    shadowRadius: 20,
    elevation: 10,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.06)',
    backgroundColor: AppTheme.colors.surfaceLowest,
  },
  modalTitle: {
    color: AppTheme.colors.primary,
    fontSize: 14,
    fontWeight: '700',
    letterSpacing: 1.5,
  },
  closeButton: {
    padding: 4,
  },
  modalForm: {
    padding: 16,
  },
  modalFormContent: {
    gap: 16,
    paddingBottom: 24,
  },
  inputGroup: {
    gap: 6,
  },
  inputLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: AppTheme.colors.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 1,
    marginLeft: 4,
  },
  inputWrapper: {
    backgroundColor: 'rgba(255, 255, 255, 0.02)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
    borderRadius: AppTheme.borderRadius.md,
    paddingHorizontal: 16,
    paddingVertical: Platform.OS === 'ios' ? 14 : 10,
  },
  textInput: {
    color: AppTheme.colors.textPrimary,
    fontSize: 15,
    fontWeight: '500',
  },
  formRow: {
    flexDirection: 'row',
    gap: 12,
    width: '100%',
  },
  daysGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 4,
  },
  dayChip: {
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: AppTheme.borderRadius.sm,
    backgroundColor: 'rgba(255, 255, 255, 0.02)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.06)',
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 54,
  },
  dayChipActive: {
    backgroundColor: AppTheme.colors.primary + '20',
    borderColor: AppTheme.colors.primary + '60',
  },
  dayChipText: {
    fontSize: 10,
    fontWeight: '700',
    color: AppTheme.colors.textSecondary,
  },
  dayChipTextActive: {
    color: AppTheme.colors.primary,
  },
  modalActions: {
    flexDirection: 'column',
    padding: 16,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.06)',
    backgroundColor: AppTheme.colors.surfaceLowest,
    gap: 12,
  },
  modalActionsRow: {
    flexDirection: 'row',
    gap: 12,
  },
  deleteModalButton: {
    paddingVertical: 14,
    borderRadius: AppTheme.borderRadius.md,
    backgroundColor: 'rgba(147, 0, 10, 0.15)',
    borderWidth: 1,
    borderColor: AppTheme.colors.danger,
    alignItems: 'center',
  },
  deleteModalButtonText: {
    color: '#ffb4ab',
    fontSize: 14,
    fontWeight: '700',
  },
  cancelButton: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: AppTheme.borderRadius.md,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
    alignItems: 'center',
  },
  cancelButtonText: {
    color: AppTheme.colors.textSecondary,
    fontSize: 14,
    fontWeight: '600',
  },
  saveModalButton: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: AppTheme.borderRadius.md,
    backgroundColor: AppTheme.colors.primary,
    alignItems: 'center',
  },
  saveModalButtonText: {
    color: AppTheme.colors.onPrimary,
    fontSize: 14,
    fontWeight: '700',
  },
  mergeBanner: {
    backgroundColor: 'rgba(0, 255, 194, 0.08)',
    borderWidth: 1,
    borderColor: AppTheme.colors.primary + '25',
    borderRadius: AppTheme.borderRadius.md,
    marginHorizontal: AppTheme.spacing.md,
    marginTop: AppTheme.spacing.xs,
    padding: AppTheme.spacing.md,
    gap: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  mergeBannerText: {
    ...AppTheme.typography.caption,
    color: AppTheme.colors.textPrimary,
    fontSize: 11.5,
    flex: 1,
    marginRight: 10,
    lineHeight: 16,
  },
  mergeBannerBtn: {
    backgroundColor: AppTheme.colors.primary + '15',
    borderWidth: 1,
    borderColor: AppTheme.colors.primary + '40',
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 8,
  },
  mergeBannerBtnText: {
    color: AppTheme.colors.primary,
    fontSize: 9.5,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
  gridVerticalScroll: {
    flex: 1,
    marginBottom: 80,
  },
  table: {
    borderWidth: 1,
    borderColor: AppTheme.colors.border,
    borderRadius: AppTheme.borderRadius.md,
    overflow: 'hidden',
    backgroundColor: AppTheme.colors.surfaceLowest,
  },
  tableRowHeader: {
    flexDirection: 'row',
    backgroundColor: 'rgba(0, 255, 194, 0.05)',
    borderBottomWidth: 1,
    borderBottomColor: AppTheme.colors.border,
  },
  tableRow: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    borderBottomColor: AppTheme.colors.border,
  },
  tableCellHeader: {
    width: 100,
    paddingVertical: 12,
    justifyContent: 'center',
    alignItems: 'center',
    borderRightWidth: 1,
    borderRightColor: AppTheme.colors.border,
  },
  tableCellHeaderText: {
    color: AppTheme.colors.primary,
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  tableCell: {
    width: 100,
    height: 70,
    padding: 6,
    justifyContent: 'center',
    alignItems: 'center',
    borderRightWidth: 1,
    borderRightColor: AppTheme.colors.border,
    backgroundColor: AppTheme.colors.card,
  },
  tableCellActive: {
    backgroundColor: 'rgba(0, 255, 194, 0.08)',
  },
  timeColumn: {
    width: 120,
  },
  timeCellBg: {
    backgroundColor: AppTheme.colors.surfaceLowest,
  },
  timeText: {
    color: AppTheme.colors.textSecondary,
    fontSize: 10,
    fontWeight: '600',
    textAlign: 'center',
  },
  cellText: {
    fontSize: 10,
    textAlign: 'center',
    fontWeight: '500',
  },
  cellTextActive: {
    color: AppTheme.colors.primary,
    fontWeight: '700',
  },
  cellTextEmpty: {
    color: 'rgba(255,255,255,0.2)',
  },
});
