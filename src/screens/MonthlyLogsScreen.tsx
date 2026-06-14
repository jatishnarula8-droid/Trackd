import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, FlatList, ScrollView, Dimensions, StatusBar, Alert, Platform } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Terminal, CheckCircle2, XCircle, ChevronLeft, ChevronRight, Bell, Calendar, TrendingUp, Settings, Trash2, Home, Activity, Camera, Sliders } from 'lucide-react-native';
import { useAppStore } from '../store';
import { AppTheme } from '../theme';
import { RootStackParamList } from '../../App';
import { getAttendancePercentage } from '../services/calculations';
import { AttendanceRecord } from '../types';

const { width } = Dimensions.get('window');

export function MonthlyLogsScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const subjects = useAppStore((state) => state.subjects);
  const records = useAppStore((state) => state.attendanceRecords);
  const userProfile = useAppStore((state) => state.userProfile);
  const resetStore = useAppStore((state) => state.resetStore);
  const deleteAttendanceRecord = useAppStore((state) => state.deleteAttendanceRecord);
  const addAttendanceRecord = useAppStore((state) => state.addAttendanceRecord);
  const toggleAttendance = useAppStore((state) => state.toggleAttendance);

  const today = new Date();

  const getSelectorMonths = () => {
    const months = [];
    for (let i = 2; i >= 0; i--) {
      const d = new Date(today.getFullYear(), today.getMonth() - i, 1);
      months.push({
        name: d.toLocaleString('default', { month: 'long' }).toUpperCase(),
        monthIdx: d.getMonth(),
        year: d.getFullYear(),
      });
    }
    return months;
  };

  const selectorMonths = getSelectorMonths();
  const [activeMonthTab, setActiveMonthTab] = useState(selectorMonths[2]); // Default to current month
  const [selectedCalendarDay, setSelectedCalendarDay] = useState<number | null>(null);
  const [showExtraSelector, setShowExtraSelector] = useState(false);

  const handleDeleteRecord = (id: string, name: string, status: string, date: string) => {
    const formattedDate = new Date(date).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
    Alert.alert(
      "Delete Log Node",
      `Delete "${status}" record for ${name} on ${formattedDate}?`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "DELETE LOG",
          style: "destructive",
          onPress: () => deleteAttendanceRecord(id)
        }
      ]
    );
  };

  const handleMarkAttendanceForDay = (subjectCode: string, status: 'Present' | 'Absent') => {
    if (selectedCalendarDay === null) return;
    const selectedDate = new Date(activeMonthTab.year, activeMonthTab.monthIdx, selectedCalendarDay);
    const now = new Date();
    selectedDate.setHours(now.getHours(), now.getMinutes(), now.getSeconds(), now.getMilliseconds());

    toggleAttendance(subjectCode, selectedDate.toISOString(), status);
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

  const getCalendarWeeks = (year: number, month: number) => {
    const firstDayOfMonth = new Date(year, month, 1);
    const lastDayOfMonth = new Date(year, month + 1, 0);
    const numDays = lastDayOfMonth.getDate();
    const startWeekday = firstDayOfMonth.getDay();
    const numPlaceholders = startWeekday === 0 ? 6 : startWeekday - 1;

    const prevMonthLastDay = new Date(year, month, 0).getDate();
    const cells: { type: 'placeholder' | 'day'; day: number }[] = [];
    for (let i = numPlaceholders - 1; i >= 0; i--) {
      cells.push({
        type: 'placeholder',
        day: prevMonthLastDay - i,
      });
    }

    for (let i = 1; i <= numDays; i++) {
      cells.push({
        type: 'day',
        day: i,
      });
    }

    const remaining = cells.length % 7;
    if (remaining > 0) {
      const padding = 7 - remaining;
      for (let i = 1; i <= padding; i++) {
        cells.push({
          type: 'placeholder',
          day: i,
        });
      }
    }

    const weeks = [];
    for (let i = 0; i < cells.length; i += 7) {
      weeks.push(cells.slice(i, i + 7));
    }
    return weeks;
  };

  const weeks = getCalendarWeeks(activeMonthTab.year, activeMonthTab.monthIdx);

  const getSelectedDaySubjects = () => {
    const targetDate = selectedCalendarDay !== null
      ? new Date(activeMonthTab.year, activeMonthTab.monthIdx, selectedCalendarDay)
      : new Date(); // default to today

    const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    const targetDayName = dayNames[targetDate.getDay()];

    const daySubjects = subjects.filter(sub =>
      sub.days.some(d => d.toLowerCase() === targetDayName.toLowerCase())
    );

    // If today is a free day and no day is selected, let's show all subjects so the tiles are not empty
    if (daySubjects.length === 0 && selectedCalendarDay === null) {
      return subjects;
    }
    return daySubjects;
  };

  const activeSubjects = getSelectedDaySubjects();

  // Find if there are records on a specific day of selected month
  const getDayStatus = (day: number) => {
    const dayRecords = records.filter(r => {
      const recDate = new Date(r.date);
      return recDate.getFullYear() === activeMonthTab.year &&
        recDate.getMonth() === activeMonthTab.monthIdx &&
        recDate.getDate() === day;
    });
    if (dayRecords.length === 0) return null;
    return dayRecords.some(r => r.status === 'Absent') ? 'Absent' : 'Present';
  };

  const getSubjectBubbleBg = (index: number) => {
    const colors = ['rgba(249, 115, 22, 0.15)', 'rgba(59, 130, 246, 0.15)', 'rgba(168, 85, 247, 0.15)', 'rgba(16, 185, 129, 0.15)'];
    const textColors = ['#f97316', '#3b82f6', '#a855f7', '#10b981'];
    const idx = index % colors.length;
    return { bg: colors[idx], text: textColors[idx] };
  };

  const insets = useSafeAreaInsets();

  const displayedRecords = [...records]
    .filter(rec => {
      if (selectedCalendarDay === null) return true;
      const d = new Date(rec.date);
      return d.getFullYear() === activeMonthTab.year &&
        d.getMonth() === activeMonthTab.monthIdx &&
        d.getDate() === selectedCalendarDay;
    })
    .reverse();

  const renderLogItem = ({ item: rec }: { item: AttendanceRecord }) => {
    const subject = subjects.find(s => s.code === rec.subjectCode);
    const isPresent = rec.status === 'Present';
    const syncId = `SYNC_${rec.id.substring(0, 5).toUpperCase()}`;

    return (
      <View style={{ paddingHorizontal: AppTheme.spacing.md, marginBottom: 10 }}>
        <View style={[styles.logCard, !isPresent && styles.logCardAbsent]}>
          <View style={styles.logCardLeft}>
            <View style={styles.statusIconContainer}>
              {isPresent ? (
                <CheckCircle2 color={AppTheme.colors.primary} size={22} />
              ) : (
                <XCircle color={AppTheme.colors.danger} size={22} />
              )}
            </View>
            <View style={{ flex: 1 }}>
              <View style={styles.logSubjectRow}>
                <Text style={styles.logSubjectName} numberOfLines={1}>{subject?.name || 'Class Record'}</Text>
                <View style={[styles.statusBadge, isPresent ? styles.statusBadgePresent : styles.statusBadgeAbsent]}>
                  <Text style={[styles.statusBadgeText, isPresent ? styles.statusBadgeTextPresent : styles.statusBadgeTextAbsent]}>
                    {rec.status}
                  </Text>
                </View>
              </View>
              <Text style={styles.logDetailsText} numberOfLines={1}>
                {rec.subjectCode} • {subject?.teacher || 'Dr. Thorne'} • {new Date(rec.date).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </Text>
            </View>
          </View>

          <View style={styles.logCardRight}>
            <View style={{ alignItems: 'flex-end', justifyContent: 'center', marginRight: 10 }}>
              {/* <Text style={styles.syncIdText}>SYNC_ID: {syncId}</Text> */}
              <Text style={styles.logDateText}>
                {new Date(rec.date).toLocaleDateString([], { month: 'short', day: '2-digit' }).toUpperCase()}
              </Text>
            </View>
            <TouchableOpacity
              onPress={() => handleDeleteRecord(rec.id, subject?.name || 'Class Record', rec.status, rec.date)}
              style={styles.deleteLogBtn}
              activeOpacity={0.6}
            >
              <Trash2 color={AppTheme.colors.danger} size={15} />
            </TouchableOpacity>
          </View>
        </View>
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.safeContainer} edges={['top', 'left', 'right']}>
      <StatusBar barStyle="light-content" backgroundColor="transparent" translucent />

      {/* Top App Bar */}
      <View style={styles.topAppBar}>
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
        data={displayedRecords}
        keyExtractor={(item) => item.id}
        extraData={{ selectedCalendarDay, activeMonthTab, records, subjects }}
        renderItem={renderLogItem}
        ListEmptyComponent={() => (
          <View style={{ paddingHorizontal: AppTheme.spacing.md }}>
            <View style={styles.emptyLogsCard}>
              <Text style={styles.emptyLogsText}>
                {selectedCalendarDay !== null
                  ? `No telemetry records logged on ${activeMonthTab.name.substring(0, 3)} ${selectedCalendarDay}.`
                  : "No telemetry records logged in this cycle."}
              </Text>
            </View>
          </View>
        )}
        ListHeaderComponent={() => (
          <View style={styles.contentContainer}>
            {/* Monthly Header & Selector */}
            <View style={styles.monthlyHeader}>
              <View>
                <Text style={styles.mainTitle}>Monthly Logs</Text>
              </View>

              <View style={styles.monthSelector}>
                {selectorMonths.map((m) => {
                  const isActive = activeMonthTab.monthIdx === m.monthIdx && activeMonthTab.year === m.year;
                  return (
                    <TouchableOpacity
                      key={`${m.name}-${m.year}`}
                      style={[styles.monthButton, isActive && styles.monthButtonActive]}
                      onPress={() => {
                        setActiveMonthTab(m);
                        setSelectedCalendarDay(null);
                        setShowExtraSelector(false);
                      }}
                    >
                      <Text style={[styles.monthButtonText, isActive && styles.monthButtonTextActive]}>
                        {m.name}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            {/* Calendar & Subject Cards Grid */}
            <View style={styles.gridContainer}>
              {/* Main Calendar Grid */}
              <View style={styles.calendarCard}>
                <View style={styles.calendarGridHeader}>
                  {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((day, idx) => (
                    <View key={idx} style={styles.calendarHeaderCell}>
                      <Text style={styles.calendarDayLabel}>{day}</Text>
                    </View>
                  ))}
                </View>

                <View style={styles.calendarGrid}>
                  {weeks.map((week, weekIdx) => (
                    <View key={`week-${weekIdx}`} style={styles.calendarRow}>
                      {week.map((cell, cellIdx) => {
                        if (cell.type === 'placeholder') {
                          return (
                            <View key={`placeholder-${weekIdx}-${cellIdx}-${cell.day}`} style={styles.calendarDayCellEmpty}>
                              <Text style={styles.calendarDayTextEmpty}></Text>
                            </View>
                          );
                        }

                        const day = cell.day;
                        const status = getDayStatus(day);
                        const isToday = activeMonthTab.monthIdx === today.getMonth() &&
                          activeMonthTab.year === today.getFullYear() &&
                          day === today.getDate();
                        const isSelected = selectedCalendarDay === day;

                        const cellStyles: any[] = [styles.calendarDayCell];
                        const textStyles: any[] = [styles.calendarDayText];

                        if (isToday) {
                          cellStyles.push(styles.calendarDayCellToday);
                          textStyles.push(styles.calendarDayTextToday);
                        }

                        if (status === 'Present') {
                          cellStyles.push(styles.calendarDayCellPresent);
                          textStyles.push(styles.calendarDayTextPresent);
                        } else if (status === 'Absent') {
                          cellStyles.push(styles.calendarDayCellAbsent);
                          textStyles.push(styles.calendarDayTextAbsent);
                        }

                        if (isSelected) {
                          cellStyles.push(styles.calendarDayCellSelected);
                          textStyles.push(styles.calendarDayTextSelected);
                        }

                        return (
                          <TouchableOpacity
                            key={`day-${day}`}
                            style={cellStyles}
                            onPress={() => {
                              if (selectedCalendarDay === day) {
                                setSelectedCalendarDay(null); // Clear filter
                                setShowExtraSelector(false);
                              } else {
                                setSelectedCalendarDay(day); // Set filter
                                setShowExtraSelector(false);
                              }
                            }}
                            activeOpacity={0.7}
                          >
                            <Text style={textStyles}>
                              {day.toString().padStart(2, '0')}
                            </Text>
                            {isToday && <Text style={[styles.todayText, (status || isSelected) && { color: AppTheme.colors.primary }]}>Today</Text>}
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  ))}
                </View>
              </View>

              {/* Subject Summary Cards */}
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.summaryScrollContainer}
              >
                {activeSubjects.length === 0 ? (
                  <View style={[styles.summaryCard, { width: width - 64, minHeight: 80, justifyContent: 'center', alignItems: 'center' }]}>
                    <Text style={styles.emptyCalibrationText}>No classes scheduled for this day.</Text>
                  </View>
                ) : (
                  activeSubjects.map((item, idx) => {
                    const percentage = getAttendancePercentage(item.code, records, item.initialPresent || 0, item.initialAbsent || 0);
                    const isSafe = percentage >= 75;
                    const accentColor = isSafe ? 'rgba(0, 255, 194, 0.6)' : 'rgba(239, 68, 68, 0.6)';

                    return (
                      <View key={item.id} style={[styles.summaryCard, { borderLeftWidth: 3, borderLeftColor: accentColor }]}>
                        <View>
                          <Text style={styles.summaryCardNode}>Course Node {(idx + 1).toString().padStart(2, '0')}</Text>
                          <Text style={styles.summaryCardName} numberOfLines={1}>{item.name}</Text>
                          <Text style={styles.summaryCardCode} numberOfLines={1}>{item.code}</Text>
                        </View>
                        <View style={styles.summaryCardProgressRow}>
                          <Text style={[styles.summaryCardPercentage, !isSafe && { color: '#ef4444' }]}>{percentage.toFixed(0)}</Text>
                          <Text style={[styles.summaryCardPercentSign, !isSafe && { color: '#ef4444' }]}>%</Text>
                        </View>
                        <View style={styles.summaryProgressBarBg}>
                          <View style={[styles.summaryProgressBarFill, { width: `${Math.min(100, percentage)}%`, backgroundColor: isSafe ? AppTheme.colors.primary : '#ef4444' }]} />
                        </View>
                      </View>
                    );
                  })
                )}
              </ScrollView>
            </View>

            {selectedCalendarDay !== null && (() => {
              const selectedDate = new Date(activeMonthTab.year, activeMonthTab.monthIdx, selectedCalendarDay);
              const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
              const selectedDayName = dayNames[selectedDate.getDay()];

              const scheduledSubjects = subjects.filter(sub =>
                sub.days.some(d => d.toLowerCase() === selectedDayName.toLowerCase())
              );

              const extraSubjects = subjects.filter(sub =>
                !sub.days.some(d => d.toLowerCase() === selectedDayName.toLowerCase())
              );

              const getExistingRecord = (subCode: string) => {
                return records.find(r => {
                  const d = new Date(r.date);
                  return r.subjectCode === subCode &&
                    d.getFullYear() === selectedDate.getFullYear() &&
                    d.getMonth() === selectedDate.getMonth() &&
                    d.getDate() === selectedDate.getDate();
                });
              };

              return (
                <View style={styles.calibrationCard}>
                  <View style={styles.calibrationHeaderRow}>
                    <View>
                      <Text style={styles.calibrationSubTitle}>LOG NODE CALIBRATION</Text>
                      <Text style={styles.calibrationTitle}>
                        {selectedDayName.toUpperCase()}, {activeMonthTab.name.substring(0, 3)} {selectedCalendarDay.toString().padStart(2, '0')}
                      </Text>
                    </View>
                    <TouchableOpacity
                      style={styles.extraClassToggleBtn}
                      onPress={() => setShowExtraSelector(!showExtraSelector)}
                      activeOpacity={0.7}
                    >
                      <Text style={styles.extraClassToggleText}>
                        {showExtraSelector ? "Show Scheduled" : "+ Log Extra Class"}
                      </Text>
                    </TouchableOpacity>
                  </View>

                  <View style={styles.calibrationList}>
                    {(!showExtraSelector ? scheduledSubjects : extraSubjects).length === 0 ? (
                      <View style={styles.emptyCalibrationCard}>
                        <Text style={styles.emptyCalibrationText}>
                          {showExtraSelector
                            ? "All subjects are already scheduled on this day."
                            : "No classes scheduled for this weekday."}
                        </Text>
                      </View>
                    ) : (
                      (!showExtraSelector ? scheduledSubjects : extraSubjects).map((sub) => {
                        const existing = getExistingRecord(sub.code);
                        const isPresentActive = existing?.status === 'Present';
                        const isAbsentActive = existing?.status === 'Absent';

                        return (
                          <View key={sub.id} style={styles.calibrationItemRow}>
                            <View style={{ flex: 1, marginRight: 8 }}>
                              <Text style={styles.calibrationItemName} numberOfLines={1}>{sub.name}</Text>
                              <Text style={styles.calibrationItemDetails}>{sub.code} • {sub.time}</Text>
                            </View>
                            <View style={styles.calibrationActions}>
                              <TouchableOpacity
                                style={[
                                  styles.calibrationBtn,
                                  isPresentActive && styles.calibrationBtnPresentActive
                                ]}
                                onPress={() => handleMarkAttendanceForDay(sub.code, 'Present')}
                                activeOpacity={0.6}
                              >
                                <Text style={[
                                  styles.calibrationBtnText,
                                  isPresentActive && styles.calibrationBtnTextActive
                                ]}>
                                  PRESENT
                                </Text>
                              </TouchableOpacity>
                              <TouchableOpacity
                                style={[
                                  styles.calibrationBtn,
                                  isAbsentActive && styles.calibrationBtnAbsentActive
                                ]}
                                onPress={() => handleMarkAttendanceForDay(sub.code, 'Absent')}
                                activeOpacity={0.6}
                              >
                                <Text style={[
                                  styles.calibrationBtnText,
                                  isAbsentActive && styles.calibrationBtnTextActive
                                ]}>
                                  ABSENT
                                </Text>
                              </TouchableOpacity>
                            </View>
                          </View>
                        );
                      })
                    )}
                  </View>
                </View>
              );
            })()}

            {/* Historical Telemetry */}
            <View style={styles.historicalTelemetryContainer}>
              <View style={styles.sectionHeaderRow}>
                <View style={styles.sectionTitleGroup}>
                  <Terminal color={AppTheme.colors.primary} size={16} />
                  <Text style={styles.sectionTitle}>
                    {selectedCalendarDay !== null
                      ? `Logs: ${activeMonthTab.name.substring(0, 3)} ${selectedCalendarDay.toString().padStart(2, '0')}`
                      : "Historical Telemetry"}
                  </Text>
                </View>
                {selectedCalendarDay !== null && (
                  <TouchableOpacity style={styles.showAllBadge} onPress={() => { setSelectedCalendarDay(null); setShowExtraSelector(false); }} activeOpacity={0.7}>
                    <Text style={styles.showAllBadgeText}>Show All</Text>
                  </TouchableOpacity>
                )}
                <View style={styles.divider} />
              </View>
            </View>
          </View>
        )}
        ListFooterComponent={() => (
          <View style={{ paddingHorizontal: AppTheme.spacing.md, gap: 24, marginTop: 16 }}>
            <View style={{ height: 120 }} />
          </View>
        )}
      />
      {/* Floating Navigation Bar */}
      <View style={[styles.floatingNav, { bottom: Math.max(insets.bottom, 16) }]} pointerEvents="box-none">
        <View style={styles.navBar}>
          <TouchableOpacity style={styles.navItem} onPress={() => navigation.navigate('Home')} activeOpacity={0.6}>
            <Home color={AppTheme.colors.textSecondary} size={22} />
            <Text style={styles.navText}>Dashboard</Text>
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

          <TouchableOpacity style={[styles.navItem, styles.navItemActive]} activeOpacity={0.6}>
            <TrendingUp color={AppTheme.colors.primary} size={22} />
            <Text style={[styles.navText, styles.navTextActive]}>Analytics</Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.navItem} onPress={() => navigation.navigate('Settings')} activeOpacity={0.6}>
            <Sliders color={AppTheme.colors.textSecondary} size={22} />
            <Text style={styles.navText}>System</Text>
          </TouchableOpacity>
        </View>
      </View>
    </SafeAreaView >
  );
}

const styles = StyleSheet.create({
  safeContainer: { flex: 1, backgroundColor: AppTheme.colors.background },
  topAppBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: AppTheme.spacing.md, paddingTop: 16, paddingBottom: 10, backgroundColor: AppTheme.colors.background },
  headerProfile: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatarBorder: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, borderColor: AppTheme.colors.primary + '30', padding: 2 },
  avatarInner: { width: '100%', height: '100%', borderRadius: 20, backgroundColor: AppTheme.colors.surfaceLowest, justifyContent: 'center', alignItems: 'center' },
  avatarText: { color: AppTheme.colors.primary, fontWeight: '700', fontSize: 14 },
  welcomeLabel: { ...AppTheme.typography.caption, fontSize: 12, color: AppTheme.colors.textSecondary },
  userName: { ...AppTheme.typography.h2, fontSize: 16, color: AppTheme.colors.textPrimary },
  iconButton: { width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.03)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)', justifyContent: 'center', alignItems: 'center' },

  contentContainer: { paddingHorizontal: AppTheme.spacing.md, paddingTop: AppTheme.spacing.md, gap: 24 },

  monthlyHeader: { flexDirection: 'column', gap: 12 },
  telemetryLabel: { ...AppTheme.typography.label, fontSize: 10, color: AppTheme.colors.textSecondary, letterSpacing: 1.5 },
  mainTitle: { ...AppTheme.typography.display, fontSize: 36, color: AppTheme.colors.textPrimary, fontStyle: 'italic', fontWeight: '900', textTransform: 'uppercase', letterSpacing: -1 },

  monthSelector: { flexDirection: 'row', backgroundColor: AppTheme.colors.surfaceLowest, padding: 4, borderRadius: AppTheme.borderRadius.md, width: '100%', gap: 4 },
  monthButton: { flex: 1, paddingVertical: 10, borderRadius: AppTheme.borderRadius.sm, alignItems: 'center' },
  monthButtonActive: { backgroundColor: AppTheme.colors.primary },
  monthButtonText: { ...AppTheme.typography.label, fontSize: 10, color: AppTheme.colors.textSecondary, fontWeight: '700' },
  monthButtonTextActive: { color: AppTheme.colors.onPrimary },

  gridContainer: { flexDirection: 'column', gap: 16 },
  calendarCard: { backgroundColor: AppTheme.colors.card, borderRadius: AppTheme.borderRadius.md, padding: AppTheme.spacing.md, borderWidth: 1, borderColor: AppTheme.colors.border },
  calendarGridHeader: { flexDirection: 'row', gap: 6, marginBottom: 12 },
  calendarHeaderCell: { width: (width - 100) / 7, alignItems: 'center' },
  calendarDayLabel: { fontSize: 10, fontWeight: '900', color: AppTheme.colors.textSecondary, opacity: 0.5, textTransform: 'uppercase' },
  calendarGrid: { flexDirection: 'column', gap: 6 },
  calendarRow: { flexDirection: 'row', gap: 6 },
  calendarDayCellEmpty: { width: (width - 100) / 7, height: 44, justifyContent: 'center', alignItems: 'center', opacity: 0.1 },
  calendarDayTextEmpty: { color: AppTheme.colors.textPrimary, fontSize: 12, fontWeight: '600' },
  calendarDayCell: { width: (width - 100) / 7, height: 44, borderRadius: AppTheme.borderRadius.sm, backgroundColor: 'rgba(255,255,255,0.02)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.04)', justifyContent: 'center', alignItems: 'center', position: 'relative' },
  calendarDayCellToday: { borderColor: AppTheme.colors.primary, borderWidth: 1.5 },
  calendarDayCellPresent: { backgroundColor: 'rgba(0, 255, 194, 0.12)', borderColor: 'rgba(0, 255, 194, 0.25)' },
  calendarDayCellAbsent: { backgroundColor: 'rgba(147, 0, 10, 0.2)', borderColor: 'rgba(147, 0, 10, 0.35)' },
  calendarDayCellSelected: { borderColor: AppTheme.colors.primary, borderWidth: 2, shadowColor: AppTheme.colors.primary, shadowOffset: { width: 0, height: 0 }, shadowOpacity: 0.8, shadowRadius: 8, elevation: 6 },
  calendarDayText: { color: AppTheme.colors.textPrimary, fontSize: 12, fontWeight: '700' },
  calendarDayTextToday: { color: AppTheme.colors.primary, fontWeight: '900' },
  calendarDayTextPresent: { color: AppTheme.colors.primary },
  calendarDayTextAbsent: { color: '#ffb4ab' },
  calendarDayTextSelected: { color: AppTheme.colors.primary, fontWeight: '900' },
  todayText: { fontSize: 6, fontWeight: '900', color: AppTheme.colors.primary, textTransform: 'uppercase', marginTop: 1 },

  summaryScrollContainer: { flexDirection: 'row', gap: 12, paddingRight: 16 },
  summaryCard: { width: 170, backgroundColor: AppTheme.colors.cardHigh, padding: AppTheme.spacing.md, borderRadius: AppTheme.borderRadius.md, borderWidth: 1, borderColor: AppTheme.colors.border, minHeight: 140, justifyContent: 'space-between' },
  summaryCardNode: { ...AppTheme.typography.label, fontSize: 8, color: AppTheme.colors.primary, letterSpacing: 0.5 },
  summaryCardName: { ...AppTheme.typography.h3, fontSize: 13, color: AppTheme.colors.textPrimary, marginTop: 2 },
  summaryCardCode: { fontSize: 9, fontWeight: '700', color: AppTheme.colors.textSecondary, fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace', textTransform: 'uppercase', marginTop: 2 },
  summaryCardProgressRow: { flexDirection: 'row', alignItems: 'baseline', marginTop: 8 },
  summaryCardPercentage: { ...AppTheme.typography.display, fontSize: 36, color: AppTheme.colors.textPrimary, lineHeight: 40 },
  summaryCardPercentSign: { fontSize: 14, fontWeight: '700', color: AppTheme.colors.primary, marginLeft: 2 },
  summaryProgressBarBg: { width: '100%', height: 4, backgroundColor: 'rgba(255,255,255,0.06)', borderRadius: 2, marginTop: 8 },
  summaryProgressBarFill: { height: '100%', borderRadius: 2, backgroundColor: AppTheme.colors.primary },

  historicalTelemetryContainer: { gap: 14 },
  sectionHeaderRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  sectionTitleGroup: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  sectionTitle: { ...AppTheme.typography.label, fontSize: 12, letterSpacing: 1.5, color: AppTheme.colors.textSecondary },
  showAllBadge: {
    backgroundColor: AppTheme.colors.primary + '15',
    borderWidth: 1,
    borderColor: AppTheme.colors.primary + '30',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    marginRight: 6
  },
  showAllBadgeText: {
    color: AppTheme.colors.primary,
    fontSize: 8.5,
    fontWeight: '900',
    letterSpacing: 0.5,
    textTransform: 'uppercase'
  },
  divider: { flex: 1, height: 1, backgroundColor: 'rgba(255,255,255,0.06)' },

  logsList: { gap: 10 },
  emptyLogsCard: { backgroundColor: AppTheme.colors.surfaceLowest, borderRadius: AppTheme.borderRadius.md, borderWidth: 1, borderColor: AppTheme.colors.border, borderStyle: 'dashed', padding: 24, alignItems: 'center' },
  emptyLogsText: { ...AppTheme.typography.caption, color: AppTheme.colors.textSecondary },
  logCard: { backgroundColor: 'rgba(255, 255, 255, 0.02)', padding: AppTheme.spacing.md, borderRadius: AppTheme.borderRadius.md, borderWidth: 1, borderColor: AppTheme.colors.border, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  logCardAbsent: { borderLeftWidth: 3, borderLeftColor: AppTheme.colors.danger },
  logCardLeft: { flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1 },
  statusIconContainer: { width: 36, height: 36, borderRadius: AppTheme.borderRadius.sm, backgroundColor: AppTheme.colors.surfaceLowest, justifyContent: 'center', alignItems: 'center', borderWidth: 1, borderColor: 'rgba(255,255,255,0.05)' },
  logSubjectRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  logSubjectName: { ...AppTheme.typography.h3, fontSize: 12, color: AppTheme.colors.textPrimary, flexShrink: 1 },
  statusBadge: { paddingHorizontal: 6, paddingVertical: 1.5, borderRadius: 4, flexShrink: 0, justifyContent: 'center', alignItems: 'center' },
  statusBadgePresent: { backgroundColor: 'rgba(54, 255, 196, 0.1)' },
  statusBadgeAbsent: { backgroundColor: 'rgba(147, 0, 10, 0.1)' },
  statusBadgeText: { fontSize: 8, fontWeight: '900', textTransform: 'uppercase', textAlign: 'center' },
  statusBadgeTextPresent: { color: AppTheme.colors.primary },
  statusBadgeTextAbsent: { color: '#ffb4ab' },
  logDetailsText: { ...AppTheme.typography.caption, fontSize: 11, color: AppTheme.colors.textSecondary, marginTop: 4 },
  logCardRight: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end' },
  deleteLogBtn: { padding: 6, borderRadius: 6, backgroundColor: 'rgba(255,255,255,0.02)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.06)', marginLeft: 4 },
  syncIdText: { fontSize: 8, fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace', color: AppTheme.colors.textSecondary, opacity: 0.4 },
  logDateText: { fontSize: 12, fontWeight: '700', color: AppTheme.colors.textPrimary, marginTop: 4 },

  statsBar: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, width: '100%', marginTop: 8 },
  statBox: { flex: 1, minWidth: (width - 48) / 2, backgroundColor: AppTheme.colors.surfaceLowest, padding: AppTheme.spacing.md, borderRadius: AppTheme.borderRadius.md, borderWidth: 1, borderColor: 'rgba(255,255,255,0.04)' },
  statLabel: { ...AppTheme.typography.label, fontSize: 8, color: AppTheme.colors.textSecondary, letterSpacing: 1.5 },
  statValue: { fontSize: 24, fontWeight: '900', color: AppTheme.colors.textPrimary, marginTop: 4 },
  syncLevelRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 8 },
  pulseDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: AppTheme.colors.primary, shadowColor: AppTheme.colors.primary, shadowOffset: { width: 0, height: 0 }, shadowOpacity: 0.8, shadowRadius: 3, elevation: 3 },
  syncLevelText: { fontSize: 12, fontWeight: '700', color: AppTheme.colors.textPrimary },

  floatingNav: { position: 'absolute', bottom: 24, left: 0, right: 0, alignItems: 'center', zIndex: 100 },
  navBar: { flexDirection: 'row', width: '90%', backgroundColor: 'rgba(20, 20, 20, 0.85)', paddingHorizontal: 16, paddingVertical: 12, borderRadius: 28, borderWidth: 1, borderColor: 'rgba(255, 255, 255, 0.1)', shadowColor: '#000', shadowOffset: { width: 0, height: 10 }, shadowOpacity: 0.5, shadowRadius: 20, elevation: 10, justifyContent: 'space-between', alignItems: 'center' },
  navItem: { alignItems: 'center', gap: 4, flex: 1 },
  navItemActive: { opacity: 1 },
  navText: { fontSize: 8, fontWeight: '700', color: AppTheme.colors.textSecondary, opacity: 0.6, textTransform: 'uppercase', letterSpacing: 0.5 },
  navTextActive: { color: AppTheme.colors.primary, opacity: 1 },
  floatingScanTrigger: { width: 50, height: 50, borderRadius: 25, backgroundColor: '#5D5FEF', justifyContent: 'center', alignItems: 'center', marginTop: -24, shadowColor: '#5D5FEF', shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.4, shadowRadius: 10, elevation: 8, borderWidth: 3, borderColor: AppTheme.colors.background },

  calibrationCard: {
    backgroundColor: AppTheme.colors.card,
    borderRadius: AppTheme.borderRadius.md,
    padding: AppTheme.spacing.md,
    borderWidth: 1,
    borderColor: AppTheme.colors.border,
  },
  calibrationHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.06)',
    paddingBottom: 12,
    marginBottom: 12,
  },
  calibrationTitle: {
    ...AppTheme.typography.h2,
    fontSize: 16,
    color: AppTheme.colors.textPrimary,
    marginTop: 2,
  },
  calibrationSubTitle: {
    ...AppTheme.typography.label,
    fontSize: 8.5,
    color: AppTheme.colors.primary,
    letterSpacing: 1,
  },
  extraClassToggleBtn: {
    backgroundColor: 'rgba(255, 255, 255, 0.03)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  extraClassToggleText: {
    color: AppTheme.colors.primary,
    fontSize: 9.5,
    fontWeight: '800',
    textTransform: 'uppercase',
  },
  calibrationList: {
    gap: 12,
  },
  emptyCalibrationCard: {
    paddingVertical: 12,
    alignItems: 'center',
  },
  emptyCalibrationText: {
    ...AppTheme.typography.caption,
    color: AppTheme.colors.textSecondary,
    fontSize: 11,
  },
  calibrationItemRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.01)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.03)',
    borderRadius: AppTheme.borderRadius.sm,
    padding: 10,
  },
  calibrationItemName: {
    ...AppTheme.typography.h3,
    fontSize: 13,
    color: AppTheme.colors.textPrimary,
  },
  calibrationItemDetails: {
    ...AppTheme.typography.caption,
    fontSize: 10,
    color: AppTheme.colors.textSecondary,
    marginTop: 2,
  },
  calibrationActions: {
    flexDirection: 'row',
    gap: 8,
  },
  calibrationBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
    backgroundColor: 'rgba(255, 255, 255, 0.01)',
    minWidth: 70,
    alignItems: 'center',
  },
  calibrationBtnPresentActive: {
    backgroundColor: 'rgba(0, 255, 194, 0.15)',
    borderColor: 'rgba(0, 255, 194, 0.4)',
  },
  calibrationBtnAbsentActive: {
    backgroundColor: 'rgba(147, 0, 10, 0.25)',
    borderColor: 'rgba(147, 0, 10, 0.5)',
  },
  calibrationBtnText: {
    fontSize: 9,
    fontWeight: '800',
    color: AppTheme.colors.textSecondary,
  },
  calibrationBtnTextActive: {
    color: AppTheme.colors.textPrimary,
  }
});
