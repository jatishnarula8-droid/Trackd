import React, { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Eye, EyeOff } from 'lucide-react-native';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import * as Linking from 'expo-linking';
import { supabase } from '../services/supabase';
import { useAppStore } from '../store';
import { colors, fonts, GUTTER, HIT } from '../theme';
import { Button, Field, Screen, T } from '../ui';
import { RootStackParamList } from '../../App';

type Mode = 'signin' | 'signup' | 'forgot' | 'reset';

export function AuthScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const setUserProfile = useAppStore((s) => s.setUserProfile);
  const loadFromServer = useAppStore((s) => s.loadFromServer);

  const [mode, setMode] = useState<Mode>('signin');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState<{ name?: string; email?: string; password?: string; form?: string }>({});
  const [notice, setNotice] = useState<string | null>(null);

  const switchMode = (m: Mode) => {
    setMode(m);
    setErrors({});
    setNotice(null);
  };

  // Password-reset links open the app with recovery tokens in the URL
  useEffect(() => {
    const handleUrl = async (url: string) => {
      if (!/type=recovery|access_token/.test(url)) return;
      switchMode('reset');
      try {
        const params = new URLSearchParams(url.split('#')[1] || url.split('?')[1] || '');
        const access_token = params.get('access_token');
        const refresh_token = params.get('refresh_token');
        if (access_token && refresh_token) await supabase.auth.setSession({ access_token, refresh_token });
      } catch (err) {
        console.log('Error setting session from deep link:', err);
      }
    };
    const sub = Linking.addEventListener('url', ({ url }) => handleUrl(url));
    Linking.getInitialURL().then((url) => {
      if (url) handleUrl(url);
    });
    return () => sub.remove();
  }, []);

  const proceed = async () => {
    useAppStore.setState({ scansLeft: null }); // never show the previous account's balance
    await loadFromServer();
    const p = useAppStore.getState().userProfile;
    navigation.reset({ index: 0, routes: [{ name: p?.userName && p.branch && p.section ? 'Main' : 'Onboarding' }] });
  };

  /** Supabase messages are written for developers; translate the common ones. */
  const explain = (e: any): { field: 'email' | 'password' | 'form'; text: string } => {
    const msg = String(e?.message || '');
    if (/invalid login credentials/i.test(msg)) return { field: 'password', text: 'Email or password is incorrect.' };
    if (/email not confirmed/i.test(msg)) return { field: 'form', text: 'Open the link we emailed you to activate your account, then sign in.' };
    if (/already registered|already exists/i.test(msg)) return { field: 'email', text: 'An account with this email already exists. Sign in instead.' };
    if (/password should be/i.test(msg)) return { field: 'password', text: 'Use at least 6 characters.' };
    if (/valid email|invalid email/i.test(msg)) return { field: 'email', text: 'Enter a valid email address.' };
    if (/network|fetch/i.test(msg)) return { field: 'form', text: "Couldn't reach the server. Check your connection, then try again." };
    return { field: 'form', text: msg || 'Something went wrong. Try again.' };
  };

  const submit = async () => {
    const next: typeof errors = {};
    if (mode === 'signup' && !name.trim()) next.name = 'Add your name.';
    if (!email.trim()) next.email = 'Enter your email.';
    if (!password) next.password = 'Enter your password.';
    else if (mode === 'signup' && password.trim().length < 6) next.password = 'Use at least 6 characters.';
    setErrors(next);
    setNotice(null);
    if (Object.keys(next).length) return;
    setLoading(true);
    try {
      if (mode === 'signup') {
        const { error, data } = await supabase.auth.signUp({
          email: email.trim(),
          password: password.trim(),
          options: { data: { name: name.trim() } },
        });
        if (error) throw error;
        if (!data.session) {
          switchMode('signin');
          setNotice(`We sent a link to ${email.trim()}. Open it to activate your account, then sign in.`);
          return;
        }
        setUserProfile({ userName: name.trim(), branch: '', section: '', year: 'N.A.', semester: 'N.A.' });
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password: password.trim() });
        if (error) throw error;
      }
      await proceed();
    } catch (e: any) {
      const { field, text } = explain(e);
      setErrors({ [field]: text });
    } finally {
      setLoading(false);
    }
  };

  const sendReset = async () => {
    if (!email.trim()) return setErrors({ email: 'Enter your email.' });
    setErrors({});
    setLoading(true);
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: 'attenzex://auth/callback' });
      if (error) throw error;
      switchMode('signin');
      setNotice(`Reset link sent to ${email.trim()}. Open it on this phone to set a new password.`);
    } catch (e: any) {
      const { field, text } = explain(e);
      setErrors({ [field]: text });
    } finally {
      setLoading(false);
    }
  };

  const updatePassword = async () => {
    if (newPassword.trim().length < 6) return setErrors({ password: 'Use at least 6 characters.' });
    setErrors({});
    setLoading(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) throw new Error('This reset link has expired. Request a new one.');
      const { error } = await supabase.auth.updateUser({ password: newPassword.trim() });
      if (error) throw error;
      setNewPassword('');
      setPassword('');
      switchMode('signin');
      setNotice('Password changed. Sign in with your new password.');
    } catch (e: any) {
      setErrors({ form: e?.message || "Couldn't change the password. Try again." });
    } finally {
      setLoading(false);
    }
  };

  const eye = (
    <Pressable
      onPress={() => setShowPassword((v) => !v)}
      style={styles.eye}
      accessibilityRole="button"
      accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
    >
      {showPassword ? <EyeOff color={colors.inkSoft} size={20} strokeWidth={1.75} /> : <Eye color={colors.inkSoft} size={20} strokeWidth={1.75} />}
    </Pressable>
  );

  const heading = { signin: 'Sign in', signup: 'Create account', forgot: 'Reset password', reset: 'Set new password' }[mode];

  return (
    <Screen>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <T style={styles.wordmark} accessibilityRole="header">Attenzex</T>
          <T v="body" color={colors.inkSoft} style={{ marginTop: 4 }}>
            Mark every class. Always know how many you can skip.
          </T>

          <T v="heading" style={{ marginTop: 40 }} accessibilityRole="header">{heading}</T>
          {!!notice && (
            <View style={styles.notice} accessibilityLiveRegion="polite">
              <T v="body">{notice}</T>
            </View>
          )}

          {(mode === 'signin' || mode === 'signup') && (
            <View style={styles.form}>
              {mode === 'signup' && (
                <Field label="Name" value={name} onChangeText={setName} autoCapitalize="words" textContentType="name" error={errors.name} />
              )}
              <Field
                label="Email"
                value={email}
                onChangeText={setEmail}
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                textContentType="emailAddress"
                autoComplete="email"
                error={errors.email}
              />
              <Field
                label="Password"
                value={password}
                onChangeText={setPassword}
                secureTextEntry={!showPassword}
                autoCapitalize="none"
                textContentType={mode === 'signup' ? 'newPassword' : 'password'}
                hint={mode === 'signup' ? 'At least 6 characters.' : undefined}
                error={errors.password}
                trailing={eye}
              />
              <Button label={heading} onPress={submit} loading={loading} style={{ marginTop: 8 }} />
              {!!errors.form && <T v="small" color={colors.danger}>{errors.form}</T>}
              <View style={styles.links}>
                {mode === 'signin' ? (
                  <>
                    <Button label="Create an account" variant="plain" onPress={() => switchMode('signup')} />
                    <Button label="Forgot password?" variant="plain" onPress={() => switchMode('forgot')} />
                  </>
                ) : (
                  <Button label="I already have an account" variant="plain" onPress={() => switchMode('signin')} />
                )}
              </View>
            </View>
          )}

          {mode === 'forgot' && (
            <View style={styles.form}>
              <T v="body" color={colors.inkSoft}>We'll email you a link to set a new password.</T>
              <Field label="Email" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} error={errors.email} />
              <Button label="Send reset link" onPress={sendReset} loading={loading} />
              {!!errors.form && <T v="small" color={colors.danger}>{errors.form}</T>}
              <Button label="Back to sign in" variant="plain" onPress={() => switchMode('signin')} style={{ alignSelf: 'flex-start' }} />
            </View>
          )}

          {mode === 'reset' && (
            <View style={styles.form}>
              <Field
                label="New password"
                value={newPassword}
                onChangeText={setNewPassword}
                secureTextEntry={!showPassword}
                autoCapitalize="none"
                textContentType="newPassword"
                hint="At least 6 characters."
                error={errors.password}
                trailing={eye}
              />
              <Button label="Set new password" onPress={updatePassword} loading={loading} />
              {!!errors.form && <T v="small" color={colors.danger}>{errors.form}</T>}
              <Button label="Back to sign in" variant="plain" onPress={() => switchMode('signin')} style={{ alignSelf: 'flex-start' }} />
            </View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: GUTTER, paddingTop: 56, paddingBottom: 40 },
  wordmark: { fontFamily: fonts.bold, fontSize: 40, lineHeight: 46, letterSpacing: -0.8, color: colors.ink },
  notice: { marginTop: 16, backgroundColor: colors.paper, borderRadius: 12, borderLeftWidth: 4, borderLeftColor: colors.irisDeep, padding: 14 },
  form: { gap: 16, marginTop: 20 },
  links: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 8 },
  eye: { width: HIT, height: HIT, alignItems: 'center', justifyContent: 'center', marginRight: -12 },
});
