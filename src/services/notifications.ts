import * as Notifications from 'expo-notifications';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';

const STORAGE_KEYS = {
  REMINDER_ENABLED: '@attendance_reminder_enabled',
  REMINDER_TIME: '@attendance_reminder_time', // format "HH:MM", e.g. "20:00"
};

// Configure how notifications are handled when the app is in the foreground
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

export async function requestPermissions() {
  if (Platform.OS === 'web') return false;
  
  const { status: existingStatus } = await Notifications.getPermissionsAsync();
  let finalStatus = existingStatus;
  if (existingStatus !== 'granted') {
    const { status } = await Notifications.requestPermissionsAsync();
    finalStatus = status;
  }
  return finalStatus === 'granted';
}

export async function setupAndroidNotificationChannel() {
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('default', {
      name: 'default',
      importance: Notifications.AndroidImportance.MAX,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: '#FF231F7C',
    });
  }
}

export async function scheduleDailyReminder(timeStr: string): Promise<boolean> {
  // Parse "HH:MM"
  const [hourStr, minuteStr] = timeStr.split(':');
  const hour = parseInt(hourStr, 10);
  const minute = parseInt(minuteStr, 10);

  if (isNaN(hour) || isNaN(minute)) {
    return false;
  }

  const hasPermission = await requestPermissions();
  if (!hasPermission) {
    return false;
  }

  await setupAndroidNotificationChannel();

  // Cancel any existing notifications first
  await Notifications.cancelAllScheduledNotificationsAsync();

  // Schedule daily notification
  await Notifications.scheduleNotificationAsync({
    content: {
      title: "Don't forget!",
      body: "Mark today's attendance before you lose track.",
      sound: true,
      priority: Notifications.AndroidNotificationPriority.HIGH,
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.DAILY,
      channelId: 'default',
      hour,
      minute,
    },
  });

  return true;
}

export async function getReminderConfig(): Promise<{ enabled: boolean; time: string }> {
  try {
    const enabledVal = await AsyncStorage.getItem(STORAGE_KEYS.REMINDER_ENABLED);
    const timeVal = await AsyncStorage.getItem(STORAGE_KEYS.REMINDER_TIME);

    // Default to true and "20:00" (8:00 PM) on first launch
    const enabled = enabledVal !== null ? enabledVal === 'true' : true;
    const time = timeVal !== null ? timeVal : '20:00';

    return { enabled, time };
  } catch (e) {
    return { enabled: true, time: '20:00' };
  }
}

export async function saveReminderConfig(enabled: boolean, time: string) {
  await AsyncStorage.setItem(STORAGE_KEYS.REMINDER_ENABLED, String(enabled));
  await AsyncStorage.setItem(STORAGE_KEYS.REMINDER_TIME, time);

  if (enabled) {
    await scheduleDailyReminder(time);
  } else {
    await Notifications.cancelAllScheduledNotificationsAsync();
  }
}

export async function initializeDefaultReminderIfFirstTime() {
  try {
    const isConfigured = await AsyncStorage.getItem(STORAGE_KEYS.REMINDER_ENABLED);
    if (isConfigured === null) {
      // First launch: suggest 8:00 PM (20:00) by default and schedule it
      await saveReminderConfig(true, '20:00');
    } else if (isConfigured === 'true') {
      const timeVal = await AsyncStorage.getItem(STORAGE_KEYS.REMINDER_TIME) || '20:00';
      await scheduleDailyReminder(timeVal);
    }
  } catch (e) {
    console.error('Failed to initialize default reminder', e);
  }
}
