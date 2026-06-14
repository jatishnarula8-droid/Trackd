import React, { useEffect } from 'react';
import { Platform, LogBox } from 'react-native';
import { NavigationContainer, DarkTheme } from '@react-navigation/native';

LogBox.ignoreLogs([
  'expo-notifications: Android Push notifications',
]);
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import * as NavigationBar from 'expo-navigation-bar';

import { HomeScreen } from './src/screens/HomeScreen';
import { ImportScreen } from './src/screens/ImportScreen';
import { ConfirmationScreen } from './src/screens/ConfirmationScreen';
import { OnboardingScreen } from './src/screens/OnboardingScreen';
import { MonthlyLogsScreen } from './src/screens/MonthlyLogsScreen';
import { SettingsScreen } from './src/screens/SettingsScreen';
// import { SubjectDetailScreen } from './src/screens/SubjectDetailScreen';
// import { MarkAttendanceScreen } from './src/screens/MarkAttendanceScreen';
// import { BunkCalculatorScreen } from './src/screens/BunkCalculatorScreen';
// import { ReportsScreen } from './src/screens/ReportsScreen';
import { AppTheme } from './src/theme';
import { useAppStore } from './src/store';

import { initializeDefaultReminderIfFirstTime } from './src/services/notifications';

export type RootStackParamList = {
  Onboarding: undefined;
  Home: undefined;
  Import: undefined;
  Confirmation: { parsedSubjects: any[]; isEdit?: boolean };
  SubjectDetail: { subjectId: string };
  MarkAttendance: undefined;
  BunkCalculator: undefined;
  Reports: undefined;
  MonthlyLogs: undefined;
  Settings: undefined;
};

const Stack = createNativeStackNavigator<RootStackParamList>();

const navigationTheme = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    background: AppTheme.colors.background,
    card: AppTheme.colors.background,
    text: AppTheme.colors.textPrimary,
    border: AppTheme.colors.border,
  },
};

export default function App() {
  const isFirstLaunch = useAppStore((state) => state.isFirstLaunch);

  useEffect(() => {
    if (Platform.OS === 'android') {
      NavigationBar.setBackgroundColorAsync('#00000000').catch(() => { });
      NavigationBar.setButtonStyleAsync('light').catch(() => { });
    }
    // Initialize default notification reminder if first time, or schedule active one
    initializeDefaultReminderIfFirstTime().catch((err) => {
      console.error("Failed to initialize notifications in App:", err);
    });
  }, []);

  return (
    <SafeAreaProvider>
      <NavigationContainer theme={navigationTheme}>
        <Stack.Navigator
          initialRouteName={isFirstLaunch ? "Onboarding" : "Home"}
          screenOptions={{
            headerStyle: { backgroundColor: AppTheme.colors.background },
            headerShadowVisible: false,
            headerTitleStyle: { fontWeight: '600', color: AppTheme.colors.textPrimary },
            headerTintColor: AppTheme.colors.primary,
            contentStyle: { backgroundColor: AppTheme.colors.background },
          }}
        >
          <Stack.Screen name="Onboarding" component={OnboardingScreen} options={{ headerShown: false }} />
          <Stack.Screen name="Home" component={HomeScreen} options={{ headerShown: false }} />
          <Stack.Screen name="MonthlyLogs" component={MonthlyLogsScreen} options={{ headerShown: false }} />
          <Stack.Screen name="Import" component={ImportScreen} options={{ headerShown: false }} />
          <Stack.Screen name="Confirmation" component={ConfirmationScreen} options={{ headerShown: false }} />
          <Stack.Screen name="Settings" component={SettingsScreen} options={{ headerShown: false }} />
        </Stack.Navigator>
      </NavigationContainer>
    </SafeAreaProvider>
  );
}
