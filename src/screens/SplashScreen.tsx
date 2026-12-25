import React, { useEffect } from 'react';
import { StatusBar, StyleSheet, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useAppStore } from '../store';
import { supabase } from '../services/supabase';
import { colors, fonts } from '../theme';
import { T } from '../ui';
import { RootStackParamList } from '../../App';

const waitForHydration = () =>
  new Promise<void>((resolve) => {
    if (useAppStore.persist.hasHydrated()) return resolve();
    const unsub = useAppStore.persist.onFinishHydration(() => {
      unsub();
      resolve();
    });
  });

const profileComplete = () => {
  const p = useAppStore.getState().userProfile;
  return !!(p?.userName && p.branch && p.section);
};

export function SplashScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();

  useEffect(() => {
    let cancelled = false;
    (async () => {
      await waitForHydration();
      const { data: { session } } = await supabase.auth.getSession();
      if (cancelled) return;
      if (!session) {
        navigation.replace('Auth');
        return;
      }
      if (profileComplete()) {
        // Open straight away with the copy on this phone; refresh from the server behind it.
        navigation.replace('Main');
        useAppStore.getState().loadFromServer();
        return;
      }
      await useAppStore.getState().loadFromServer();
      if (cancelled) return;
      navigation.replace(profileComplete() ? 'Main' : 'Onboarding');
    })();
    return () => {
      cancelled = true;
    };
  }, [navigation]);

  return (
    <View style={styles.container}>
      <StatusBar barStyle="dark-content" />
      <T style={styles.wordmark} accessibilityLabel="Attenzex, loading">Attenzex</T>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.canvas, justifyContent: 'center', alignItems: 'center' },
  wordmark: { fontFamily: fonts.bold, fontSize: 40, lineHeight: 46, letterSpacing: -0.8, color: colors.ink },
});
