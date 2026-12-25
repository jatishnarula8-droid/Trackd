import 'react-native-url-polyfill/auto';
import React, { useEffect } from 'react';
import { LogBox, Platform, View } from 'react-native';
import { NavigationContainer, DefaultTheme, NavigatorScreenParams } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import * as NavigationBar from 'expo-navigation-bar';
import { useFonts } from 'expo-font';
// Per-weight imports so only the four font files we use are bundled
import { AnekLatin_400Regular } from '@expo-google-fonts/anek-latin/400Regular';
import { AnekLatin_500Medium } from '@expo-google-fonts/anek-latin/500Medium';
import { AnekLatin_600SemiBold } from '@expo-google-fonts/anek-latin/600SemiBold';
import { AnekLatin_700Bold } from '@expo-google-fonts/anek-latin/700Bold';
import { BookOpen, CalendarCheck, CalendarDays, UserRound } from 'lucide-react-native';

import { SplashScreen } from './src/screens/SplashScreen';
import { AuthScreen } from './src/screens/AuthScreen';
import { OnboardingScreen } from './src/screens/OnboardingScreen';
import { ImportScreen } from './src/screens/ImportScreen';
import { TimetableScreen } from './src/screens/TimetableScreen';
import { TodayScreen } from './src/screens/TodayScreen';
import { CoursesScreen } from './src/screens/CoursesScreen';
import { CalendarScreen } from './src/screens/CalendarScreen';
import { ProfileScreen } from './src/screens/ProfileScreen';
import { PremiumScreen } from './src/screens/PremiumScreen';
import { AdminScreen } from './src/screens/AdminScreen';
import { colors, fonts, liftShadow } from './src/theme';
import { ToastHost } from './src/ui';
import { Subject } from './src/types';
import { initializeDefaultReminderIfFirstTime } from './src/services/notifications';

LogBox.ignoreLogs(['expo-notifications: Android Push notifications']);

export type TabParamList = {
  Today: undefined;
  /** open: a course code to open straight away (from the Today answer panel) */
  Courses: { open?: string } | undefined;
  Calendar: undefined;
  Profile: undefined;
};

export type RootStackParamList = {
  Splash: undefined;
  Auth: undefined;
  Onboarding: undefined;
  Main: NavigatorScreenParams<TabParamList> | undefined;
  Import: { importMode?: 'merge' | 'overwrite' } | undefined;
  Timetable: { parsedSubjects?: Subject[]; importMode?: 'merge' | 'overwrite'; isFreshImport?: boolean } | undefined;
  Premium: undefined;
  Admin: undefined;
};

const Stack = createNativeStackNavigator<RootStackParamList>();
const Tab = createBottomTabNavigator<TabParamList>();

const navigationTheme = {
  ...DefaultTheme,
  colors: {
    ...DefaultTheme.colors,
    primary: colors.ink,
    background: colors.canvas,
    card: colors.paper,
    text: colors.ink,
    border: colors.mist,
  },
};

const TAB_ICONS = { Today: CalendarCheck, Courses: BookOpen, Calendar: CalendarDays, Profile: UserRound };

function MainTabs() {
  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarActiveTintColor: colors.ink,
        tabBarInactiveTintColor: colors.inkSoft,
        tabBarStyle: { backgroundColor: colors.paper, borderTopWidth: 0, boxShadow: liftShadow },
        tabBarLabelStyle: { fontFamily: fonts.semibold, fontSize: 12 },
        tabBarAllowFontScaling: false,
        tabBarIcon: ({ color, focused }) => {
          const Icon = TAB_ICONS[route.name];
          return (
            <View style={{ alignItems: 'center' }}>
              {/* 3px iris bar above the active tab's icon */}
              <View style={{ position: 'absolute', top: -9, width: 28, height: 3, borderRadius: 2, backgroundColor: focused ? colors.iris : 'transparent' }} />
              <Icon color={color} size={22} strokeWidth={1.75} />
            </View>
          );
        },
      })}
    >
      <Tab.Screen name="Today" component={TodayScreen} />
      <Tab.Screen name="Courses" component={CoursesScreen} />
      <Tab.Screen name="Calendar" component={CalendarScreen} />
      <Tab.Screen name="Profile" component={ProfileScreen} />
    </Tab.Navigator>
  );
}

export default function App() {
  const [fontsLoaded] = useFonts({
    AnekLatin_400Regular,
    AnekLatin_500Medium,
    AnekLatin_600SemiBold,
    AnekLatin_700Bold,
  });

  useEffect(() => {
    if (Platform.OS === 'android') {
      // Edge-to-edge is mandatory from SDK 55: the bar is transparent over our light screens,
      // so we only pick dark buttons.
      NavigationBar.NavigationBar.setStyle('light');
    }
    initializeDefaultReminderIfFirstTime().catch((err) => {
      console.error('Failed to initialize notifications in App:', err);
    });
  }, []);

  if (!fontsLoaded) return <View style={{ flex: 1, backgroundColor: colors.canvas }} />;

  return (
    <SafeAreaProvider>
      <NavigationContainer theme={navigationTheme}>
        <Stack.Navigator
          initialRouteName="Splash"
          screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.canvas } }}
        >
          <Stack.Screen name="Splash" component={SplashScreen} />
          <Stack.Screen name="Auth" component={AuthScreen} />
          <Stack.Screen name="Onboarding" component={OnboardingScreen} />
          <Stack.Screen name="Main" component={MainTabs} />
          <Stack.Screen name="Import" component={ImportScreen} />
          <Stack.Screen name="Timetable" component={TimetableScreen} />
          <Stack.Screen name="Premium" component={PremiumScreen} />
          <Stack.Screen name="Admin" component={AdminScreen} />
        </Stack.Navigator>
      </NavigationContainer>
      <ToastHost />
    </SafeAreaProvider>
  );
}
