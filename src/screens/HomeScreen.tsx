import React from 'react';
import { View, Text, StyleSheet, FlatList, TouchableOpacity, Dimensions, StatusBar, Alert, Platform } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Plus, Trash2, Bell, Sparkles, AlertTriangle, CheckCircle2, Home, Calendar, TrendingUp, Settings, Activity, ChevronLeft, ChevronRight, Terminal, Camera, Sliders } from 'lucide-react-native';
import { useAppStore } from '../store';
import { AppTheme } from '../theme';
import { RootStackParamList } from '../../App';
import { getAttendancePercentage, getClassesNeededToReach75, getBunkBudget } from '../services/calculations';

const { width } = Dimensions.get('window');
const dayLabelsFull = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function HomeScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const subjects = useAppStore((state) => state.subjects);
  const records = useAppStore((state) => state.attendanceRecords);
  const userProfile = useAppStore((state) => state.userProfile);
  const addAttendanceRecord = useAppStore((state) => state.addAttendanceRecord);
  const deleteAttendanceRecord = useAppStore((state) => state.deleteAttendanceRecord);
  const toggleAttendance = useAppStore((state) => state.toggleAttendance);
  const resetStore = useAppStore((state) => state.resetStore);

  const overallStats = () => {
    const initialPresentSum = subjects.reduce((sum, s) => sum + (s.initialPresent || 0), 0);
    const initialAbsentSum = subjects.reduce((sum, s) => sum + (s.initialAbsent || 0), 0);

    const present = records.filter(r => r.status === 'Present').length + initialPresentSum;
    const absent = records.filter(r => r.status === 'Absent').length + initialAbsentSum;
    const total = present + absent;
    const percentage = total > 0 ? (present / total) * 100 : 0;
    return percentage.toFixed(1);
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

  const getSubjectBubbleBg = (index: number) => {
    const colors = ['rgba(249, 115, 22, 0.15)', 'rgba(59, 130, 246, 0.15)', 'rgba(168, 85, 247, 0.15)', 'rgba(16, 185, 129, 0.15)'];
    const textColors = ['#f97316', '#3b82f6', '#a855f7', '#10b981'];
    const idx = index % colors.length;
    return { bg: colors[idx], text: textColors[idx] };
  };

  const today = new Date();
  const [selectedDayDate, setSelectedDayDate] = React.useState<Date>(today);

  const getWeeklyNavDays = () => {
    const currentDayOfWeek = today.getDay();
    const mondayOffset = currentDayOfWeek === 0 ? -6 : 1 - currentDayOfWeek;
    
    const days = [];
    const labels = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    
    for (let i = 0; i < 7; i++) {
      const dayDate = new Date(today);
      dayDate.setDate(today.getDate() + mondayOffset + i);
      const isSelected = dayDate.toDateString() === selectedDayDate.toDateString();
      days.push({
        label: labels[i],
        date: dayDate.getDate(),
        active: isSelected,
        fullDate: dayDate,
      });
    }
    return days;
  };

  const weeklyNavDays = getWeeklyNavDays();

  // Filter subjects based on selected day
  const filteredSubjects = subjects.filter(subject => {
    const targetDayName = dayLabelsFull[selectedDayDate.getDay()];
    return subject.days.some(d => d.toLowerCase() === targetDayName.toLowerCase());
  });

  // Calendar calculations for Monthly Log footer
  const getCalendarMonthData = (year: number, month: number) => {
    const firstDayOfMonth = new Date(year, month, 1);
    const lastDayOfMonth = new Date(year, month + 1, 0);
    const numDays = lastDayOfMonth.getDate();
    const startWeekday = firstDayOfMonth.getDay();
    const numPlaceholders = startWeekday === 0 ? 6 : startWeekday - 1;
    
    const prevMonthLastDay = new Date(year, month, 0).getDate();
    const placeholders = [];
    for (let i = numPlaceholders - 1; i >= 0; i--) {
      placeholders.push(prevMonthLastDay - i);
    }
    
    const days = Array.from({ length: numDays }, (_, i) => i + 1);
    return { placeholders, days, monthName: firstDayOfMonth.toLocaleString('default', { month: 'long' }).toUpperCase() };
  };

  const currentYear = today.getFullYear();
  const currentMonthIdx = today.getMonth();
  const calendarData = getCalendarMonthData(currentYear, currentMonthIdx);

  const getDayAttendance = (day: number, monthIdx: number, year: number) => {
    const dayRecords = records.filter(r => {
      const recDate = new Date(r.date);
      return recDate.getFullYear() === year &&
             recDate.getMonth() === monthIdx &&
             recDate.getDate() === day;
    });
    if (dayRecords.length === 0) return null;
    return dayRecords.some(r => r.status === 'Absent') ? 'Absent' : 'Present';
  };

  const insets = useSafeAreaInsets();

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <StatusBar barStyle="light-content" backgroundColor="transparent" translucent />

      {/* Top Profile Header */}
      <View style={styles.header}>
        <View style={styles.headerProfile}>
          <View style={styles.avatarBorder}>
            <View style={styles.avatarInner}>
              <Text style={styles.avatarText}>
                {(userProfile?.userName || 'ST').substring(0, 2).toUpperCase()}
              </Text>
            </View>
          </View>
          <View>
            <Text style={styles.welcomeLabel}>Welcome!</Text>
            <Text style={styles.userName}>{userProfile?.userName || 'Wahab Babatunde'}</Text>
          </View>
        </View>

        <TouchableOpacity style={styles.iconButton} activeOpacity={0.7}>
          <Bell color={AppTheme.colors.primary} size={20} />
        </TouchableOpacity>
      </View>

      <FlatList
        data={filteredSubjects}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.list}
        ListHeaderComponent={() => {
          const selectedDayName = dayLabelsFull[selectedDayDate.getDay()];

          return (
            <View style={styles.listHeader}>

              {/* Weekly Navigation */}
              <View style={styles.weeklyNavContainer}>
                {weeklyNavDays.map((day) => (
                  <View key={`${day.label}-${day.date}`} style={styles.weeklyDayBox}>
                    <Text style={[styles.weeklyDayLabel, day.active && styles.weeklyDayLabelActive]}>
                      {day.label}
                    </Text>
                    <TouchableOpacity
                      style={[styles.weeklyDayBtn, day.active && styles.weeklyDayBtnActive]}
                      activeOpacity={0.8}
                      onPress={() => setSelectedDayDate(day.fullDate)}
                    >
                      <Text style={[styles.weeklyDayText, day.active && styles.weeklyDayTextActive]}>
                        {day.date}
                      </Text>
                    </TouchableOpacity>
                  </View>
                ))}
              </View>

              {/* Attendance History Section Header */}
              <View style={styles.sectionHeaderRow}>
                <Text style={styles.sectionHeader}>Attendance History</Text>
                <TouchableOpacity style={styles.viewAllBadge} onPress={() => navigation.navigate('MonthlyLogs')}>
                  <Text style={styles.viewAllText}>View all</Text>
                </TouchableOpacity>
              </View>
            </View>
          );
        }}
        ListEmptyComponent={() => {
          if (subjects.length === 0) {
            return (
              <View style={styles.emptyContainer}>
                <Text style={styles.emptyText}>No subjects loaded.</Text>
                <Text style={styles.emptySubtext}>Use the AI Import module to parse and sync your schedule.</Text>
                <TouchableOpacity style={styles.emptyImportBtn} onPress={() => navigation.navigate('Import')}>
                  <Text style={styles.emptyImportText}>IMPORT TIMETABLE</Text>
                </TouchableOpacity>
              </View>
            );
          } else {
            return (
              <View style={styles.emptyContainer}>
                <Text style={styles.emptyText}>No classes scheduled</Text>
                <Text style={styles.emptySubtext}>
                  You have no classes scheduled for {dayLabelsFull[selectedDayDate.getDay()]}. Enjoy your day off!
                </Text>
                <Text style={{ ...AppTheme.typography.caption, fontSize: 11, color: AppTheme.colors.primary, marginTop: 8, textAlign: 'center' }}>
                  💡 Tip: Select other weekdays above to track attendance.
                </Text>
              </View>
            );
          }
        }}
        renderItem={({ item, index }) => {
          const initPresent = item.initialPresent || 0;
          const initAbsent = item.initialAbsent || 0;

          const percentage = getAttendancePercentage(item.code, records, initPresent, initAbsent);
          const needed = getClassesNeededToReach75(item.code, records, initPresent, initAbsent);
          const canBunk = getBunkBudget(item.code, records, initPresent, initAbsent);
          const isSafe = percentage >= 75;
          const bubbleTheme = getSubjectBubbleBg(index);

          const subjRecords = records.filter(r => r.subjectCode === item.code);
          const subjPresent = subjRecords.filter(r => r.status === 'Present').length + initPresent;
          const subjAbsent = subjRecords.filter(r => r.status === 'Absent').length + initAbsent;
          const subjTotal = subjPresent + subjAbsent;

          // Check if a record already exists for this subject on the selected day
          const existingDayRecord = records.find(r => {
            const d = new Date(r.date);
            return r.subjectCode === item.code &&
                   d.getFullYear() === selectedDayDate.getFullYear() &&
                   d.getMonth() === selectedDayDate.getMonth() &&
                   d.getDate() === selectedDayDate.getDate();
          });
          const isPresentActive = existingDayRecord?.status === 'Present';
          const isAbsentActive = existingDayRecord?.status === 'Absent';

          const handleMarkAttendance = (status: 'Present' | 'Absent') => {
            const recordDate = new Date(selectedDayDate);
            const now = new Date();
            recordDate.setHours(now.getHours(), now.getMinutes(), now.getSeconds(), now.getMilliseconds());

            toggleAttendance(item.code, recordDate.toISOString(), status);
          };

          return (
            <View style={styles.card}>
              <View style={styles.cardMainRow}>
                <View style={[styles.codeBubble, { backgroundColor: bubbleTheme.bg }]}>
                  <Text style={[styles.codeBubbleText, { color: bubbleTheme.text }]}>
                    {item.code.substring(0, 3)}
                  </Text>
                </View>
                
                <View style={styles.subjectDetails}>
                  <Text style={styles.subjectName} numberOfLines={1}>{item.name}</Text>
                  <Text style={styles.subjectSubtext}>
                    {item.code.toLowerCase()} • {subjPresent}/{subjTotal} classes
                  </Text>
                  
                  {/* Status alert text under course title */}
                  <View style={styles.alertStatusRow}>
                    {isSafe ? (
                      <>
                        <CheckCircle2 color={AppTheme.colors.primary} size={11} />
                        <Text style={styles.alertStatusTextSafe}>Safe to skip {canBunk} classes</Text>
                      </>
                    ) : (
                      <>
                        <AlertTriangle color={AppTheme.colors.danger} size={11} />
                        <Text style={styles.alertStatusTextDanger}>Attend {needed} more to recover</Text>
                      </>
                    )}
                  </View>
                </View>

                <View style={styles.percentageColumn}>
                  <Text style={[styles.percentageText, { color: isSafe ? AppTheme.colors.primary : AppTheme.colors.danger }]}>
                    {percentage.toFixed(0)}%
                  </Text>
                  <View style={styles.progressBarBg}>
                    <View style={[
                      styles.progressBarFill,
                      {
                        width: `${Math.min(100, percentage)}%`,
                        backgroundColor: isSafe ? AppTheme.colors.primary : '#ef4444'
                      }
                    ]} />
                  </View>
                </View>
              </View>

              <View style={styles.cardFooterRow}>
                <View style={styles.actionButtons}>
                  <TouchableOpacity
                    style={[styles.actionButton, isPresentActive && styles.actionButtonPresentActive]}
                    onPress={() => handleMarkAttendance('Present')}
                    activeOpacity={0.6}
                  >
                    <Text style={[styles.actionTextPresent, isPresentActive && styles.actionTextPresentActive]}>PRESENT</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.actionButton, isAbsentActive && styles.actionButtonAbsentActive]}
                    onPress={() => handleMarkAttendance('Absent')}
                    activeOpacity={0.6}
                  >
                    <Text style={[styles.actionTextAbsent, isAbsentActive && styles.actionTextAbsentActive]}>ABSENT</Text>
                  </TouchableOpacity>
                </View>
              </View>
            </View>
          );
        }}
        ListFooterComponent={() => <View style={{ height: 120 }} />}
      />

      {/* Bottom Floating Navigation Bar */}
      <View style={[styles.floatingNav, { bottom: Math.max(insets.bottom, 16) }]} pointerEvents="box-none">
        <View style={styles.navBar}>
          <TouchableOpacity style={[styles.navItem, styles.navItemActive]} activeOpacity={0.6}>
            <Home color={AppTheme.colors.primary} size={22} />
            <Text style={[styles.navText, styles.navTextActive]}>Dashboard</Text>
          </TouchableOpacity>
          
          <TouchableOpacity 
            style={styles.navItem} 
            onPress={() => {
              if (subjects.length > 0) {
                navigation.navigate('Confirmation', { parsedSubjects: subjects, isEdit: true });
              } else {
                navigation.navigate('Import');
              }
            }} 
            activeOpacity={0.6}
          >
            <Calendar color={AppTheme.colors.textSecondary} size={22} />
            <Text style={styles.navText}>Schedule</Text>
          </TouchableOpacity>

          {/* OCR Trigger Center */}
          <TouchableOpacity style={styles.floatingScanTrigger} onPress={() => navigation.navigate('Import')} activeOpacity={0.8}>
            <Camera color="#fff" size={28} />
          </TouchableOpacity>

          <TouchableOpacity style={styles.navItem} onPress={() => navigation.navigate('MonthlyLogs')} activeOpacity={0.6}>
            <TrendingUp color={AppTheme.colors.textSecondary} size={22} />
            <Text style={styles.navText}>Analytics</Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.navItem} onPress={() => navigation.navigate('Settings')} activeOpacity={0.6}>
            <Sliders color={AppTheme.colors.textSecondary} size={22} />
            <Text style={styles.navText}>System</Text>
          </TouchableOpacity>
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: AppTheme.colors.background },
  
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: AppTheme.spacing.md, paddingTop: 16, paddingBottom: 12 },
  headerProfile: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatarBorder: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, borderColor: AppTheme.colors.primary + '30', padding: 2 },
  avatarInner: { width: '100%', height: '100%', borderRadius: 20, backgroundColor: AppTheme.colors.surfaceLowest, justifyContent: 'center', alignItems: 'center' },
  avatarText: { color: AppTheme.colors.primary, fontWeight: '700', fontSize: 14 },
  welcomeLabel: { ...AppTheme.typography.caption, fontSize: 12, color: AppTheme.colors.textSecondary },
  userName: { ...AppTheme.typography.h2, fontSize: 16, color: AppTheme.colors.textPrimary },
  iconButton: { width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.03)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)', justifyContent: 'center', alignItems: 'center' },

  list: { paddingHorizontal: AppTheme.spacing.md },
  listHeader: { gap: 16, marginVertical: AppTheme.spacing.sm },
  listFooter: { gap: 16, marginTop: 16 },

  reminderCard: { flexDirection: 'row', backgroundColor: 'rgba(255,255,255,0.03)', borderRadius: 24, padding: AppTheme.spacing.md, borderLeftWidth: 4, borderLeftColor: '#5D5FEF', borderWidth: 1, borderColor: 'rgba(255,255,255,0.06)', justifyContent: 'space-between', alignItems: 'center' },
  reminderContent: { flex: 1, marginRight: 8 },
  reminderHeader: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 },
  reminderTitle: { ...AppTheme.typography.label, fontSize: 10, color: '#5D5FEF', letterSpacing: 1 },
  reminderBody: { ...AppTheme.typography.caption, fontSize: 12, color: AppTheme.colors.textPrimary, lineHeight: 18 },
  reminderAction: { width: 40, height: 40, borderRadius: 16, backgroundColor: '#5D5FEF', justifyContent: 'center', alignItems: 'center', shadowColor: '#5D5FEF', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.2, shadowRadius: 8, elevation: 4 },

  weeklyNavContainer: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 8 },
  weeklyDayBox: { alignItems: 'center', gap: 6, flex: 1 },
  weeklyDayLabel: { fontSize: 10, fontWeight: '700', color: AppTheme.colors.textSecondary, textTransform: 'uppercase' },
  weeklyDayLabelActive: { color: AppTheme.colors.primary },
  weeklyDayBtn: { width: 38, height: 38, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.02)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)', justifyContent: 'center', alignItems: 'center' },
  weeklyDayBtnActive: { backgroundColor: AppTheme.colors.primary + '20', borderColor: AppTheme.colors.primary + '50', shadowColor: AppTheme.colors.primary, shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.3, shadowRadius: 8, elevation: 4 },
  weeklyDayText: { fontSize: 12, fontWeight: '600', color: AppTheme.colors.textPrimary },
  weeklyDayTextActive: { color: AppTheme.colors.primary, fontWeight: '900' },

  sectionHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 8 },
  sectionHeader: { ...AppTheme.typography.label, fontSize: 12, letterSpacing: 1.5, color: AppTheme.colors.textSecondary },
  viewAllBadge: { backgroundColor: AppTheme.colors.primary + '10', paddingHorizontal: 12, paddingVertical: 4, borderRadius: 12 },
  viewAllText: { fontSize: 10, fontWeight: '700', color: AppTheme.colors.primary },
  calendarControlRow: { flexDirection: 'row', gap: 8 },

  card: { backgroundColor: AppTheme.colors.card, padding: AppTheme.spacing.md, borderRadius: AppTheme.borderRadius.md, marginBottom: AppTheme.spacing.md, borderWidth: 1, borderColor: AppTheme.colors.border },
  cardMainRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  codeBubble: { width: 44, height: 44, borderRadius: 22, justifyContent: 'center', alignItems: 'center' },
  codeBubbleText: { fontWeight: '700', fontSize: 14, letterSpacing: -0.5 },
  subjectDetails: { flex: 1 },
  subjectName: { ...AppTheme.typography.h3, fontSize: 15, color: AppTheme.colors.textPrimary },
  subjectSubtext: { ...AppTheme.typography.caption, fontSize: 10, color: AppTheme.colors.textSecondary, textTransform: 'uppercase', fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace' },
  
  alertStatusRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4 },
  alertStatusTextSafe: { fontSize: 10, color: AppTheme.colors.primary, fontWeight: '600' },
  alertStatusTextDanger: { fontSize: 10, color: AppTheme.colors.danger, fontWeight: '600' },

  percentageColumn: { alignItems: 'flex-end', width: 60 },
  percentageText: { fontSize: 18, fontWeight: '700' },
  progressBarBg: { width: '100%', height: 4, backgroundColor: 'rgba(255,255,255,0.06)', borderRadius: 2, marginTop: 4, overflow: 'hidden' },
  progressBarFill: { height: '100%', borderRadius: 2 },

  cardFooterRow: { flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', marginTop: 12, paddingTop: 10, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.04)' },
  actionButtons: { flexDirection: 'row', gap: 8 },
  actionButton: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 8, borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)', backgroundColor: 'rgba(255,255,255,0.01)' },
  actionButtonPresentActive: { backgroundColor: 'rgba(0, 255, 194, 0.15)', borderColor: 'rgba(0, 255, 194, 0.4)' },
  actionButtonAbsentActive: { backgroundColor: 'rgba(147, 0, 10, 0.25)', borderColor: 'rgba(147, 0, 10, 0.5)' },
  actionTextPresent: { fontSize: 10, fontWeight: '800', color: AppTheme.colors.primary },
  actionTextPresentActive: { color: '#36ffc4' },
  actionTextAbsent: { fontSize: 10, fontWeight: '800', color: AppTheme.colors.danger },
  actionTextAbsentActive: { color: '#ffb4ab' },

  emptyContainer: { alignItems: 'center', marginTop: 24, padding: 32, backgroundColor: AppTheme.colors.surfaceLowest, borderRadius: AppTheme.borderRadius.md, borderWidth: 1, borderColor: AppTheme.colors.border, borderStyle: 'dashed' },
  emptyText: { ...AppTheme.typography.h2, fontSize: 16, marginBottom: 6, color: AppTheme.colors.textPrimary },
  emptySubtext: { ...AppTheme.typography.caption, fontSize: 13, textAlign: 'center', lineHeight: 18, marginBottom: 16 },
  emptyImportBtn: { backgroundColor: AppTheme.colors.primary, paddingHorizontal: 16, paddingVertical: 10, borderRadius: AppTheme.borderRadius.md },
  emptyImportText: { color: AppTheme.colors.onPrimary, fontWeight: '800', fontSize: 11, letterSpacing: 0.5 },

  calendarCard: { backgroundColor: AppTheme.colors.card, borderRadius: AppTheme.borderRadius.md, padding: AppTheme.spacing.md, borderWidth: 1, borderColor: AppTheme.colors.border },
  calendarGridHeader: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 12 },
  calendarDayLabel: { flex: 1, textAlign: 'center', fontSize: 10, fontWeight: '900', color: AppTheme.colors.textSecondary, opacity: 0.5, textTransform: 'uppercase' },
  calendarGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  calendarDayCellEmpty: { width: (width - 64) / 7 - 5.5, height: 38, justifyContent: 'center', alignItems: 'center', opacity: 0.1 },
  calendarDayTextEmpty: { color: AppTheme.colors.textPrimary, fontSize: 11, fontWeight: '600' },
  calendarDayCell: { width: (width - 64) / 7 - 5.5, height: 38, borderRadius: AppTheme.borderRadius.sm, backgroundColor: 'rgba(255,255,255,0.02)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.04)', justifyContent: 'center', alignItems: 'center', position: 'relative' },
  calendarDayCellToday: { backgroundColor: AppTheme.colors.primary + '20', borderColor: AppTheme.colors.primary + '50' },
  calendarDayText: { color: AppTheme.colors.textPrimary, fontSize: 11, fontWeight: '700' },
  calendarDayTextToday: { color: AppTheme.colors.primary, fontWeight: '900' },
  dotPresent: { width: 3, height: 3, borderRadius: 1.5, backgroundColor: AppTheme.colors.primary, position: 'absolute', bottom: 3 },
  dotAbsent: { width: 3, height: 3, borderRadius: 1.5, backgroundColor: AppTheme.colors.danger, position: 'absolute', bottom: 3 },
  dotTodayActive: { width: 4, height: 4, borderRadius: 2, backgroundColor: AppTheme.colors.primary, position: 'absolute', bottom: 3 },

  floatingNav: { position: 'absolute', bottom: 24, left: 0, right: 0, alignItems: 'center', zIndex: 100 },
  navBar: { flexDirection: 'row', width: '90%', backgroundColor: 'rgba(20, 20, 20, 0.85)', paddingHorizontal: 16, paddingVertical: 12, borderRadius: 28, borderWidth: 1, borderColor: 'rgba(255, 255, 255, 0.1)', shadowColor: '#000', shadowOffset: { width: 0, height: 10 }, shadowOpacity: 0.5, shadowRadius: 20, elevation: 10, justifyContent: 'space-between', alignItems: 'center' },
  navItem: { alignItems: 'center', gap: 4, flex: 1 },
  navItemActive: { opacity: 1 },
  navText: { fontSize: 8, fontWeight: '700', color: AppTheme.colors.textSecondary, opacity: 0.6, textTransform: 'uppercase', letterSpacing: 0.5 },
  navTextActive: { color: AppTheme.colors.primary, opacity: 1 },
  floatingScanTrigger: { width: 50, height: 50, borderRadius: 25, backgroundColor: '#5D5FEF', justifyContent: 'center', alignItems: 'center', marginTop: -24, shadowColor: '#5D5FEF', shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.4, shadowRadius: 10, elevation: 8, borderWidth: 3, borderColor: AppTheme.colors.background }
});
