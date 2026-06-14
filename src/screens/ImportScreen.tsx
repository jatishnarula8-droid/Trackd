import { useVideoPlayer, VideoView } from 'expo-video';
import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ActivityIndicator, Alert, StatusBar, Dimensions, Platform } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import * as FileSystem from 'expo-file-system/legacy';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Image, FileText, Camera, ShieldAlert, Cpu, Database, Radio, HelpCircle, ChevronLeft } from 'lucide-react-native';
import { AppTheme } from '../theme';
import { RootStackParamList } from '../../App';
import { GeminiService } from '../services/GeminiService';
import { useAppStore } from '../store';

const { width } = Dimensions.get('window');

export function ImportScreen() {
  const player = useVideoPlayer(require('../../assets/import_animation.mp4'), player => {
    player.loop = true;
  });

  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const userProfile = useAppStore(state => state.userProfile);
  const subjects = useAppStore(state => state.subjects);
  const setFirstLaunch = useAppStore(state => state.setFirstLaunch);

  const [loading, setLoading] = useState(false);
  const [loadingText, setLoadingText] = useState('');

  useEffect(() => {
    if (loading) {
      player.play();
    } else {
      player.pause();
    }
  }, [loading, player]);

  const processFile = async (uri: string, mimeType: string) => {
    setLoading(true);
    setLoadingText('Parsing Timetable...\nThis may take a minute.');
    try {
      const API_KEY = 'AIzaSyC-a5ch9mJYfBC_-6Tagir_FUMgqvfyf78';
      const fileBase64 = await FileSystem.readAsStringAsync(uri, { encoding: 'base64' });
      const subjects = await GeminiService.parseTimetableBytes(fileBase64, mimeType, API_KEY, userProfile?.section || 'N.A.');

      setLoading(false);
      navigation.navigate('Confirmation', { parsedSubjects: subjects });
    } catch (e: any) {
      setLoading(false);
      Alert.alert('Error Processing', e.message || 'Something went wrong');
    }
  };

  const pickDocument = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({ type: 'application/pdf', copyToCacheDirectory: true });
      if (!result.canceled && result.assets && result.assets.length > 0) {
        processFile(result.assets[0].uri, 'application/pdf');
      }
    } catch (err) {
      console.log('Error picking document:', err);
    }
  };

  const pickImage = async (useCamera: boolean) => {
    try {
      const options: ImagePicker.ImagePickerOptions = {
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: true,
        quality: 1,
      };

      const result = useCamera
        ? await ImagePicker.launchCameraAsync(options)
        : await ImagePicker.launchImageLibraryAsync(options);

      if (!result.canceled && result.assets && result.assets.length > 0) {
        const uri = result.assets[0].uri;
        const mimeType = uri.toLowerCase().endsWith('.png') ? 'image/png' : 'image/jpeg';
        processFile(uri, mimeType);
      }
    } catch (err) {
      console.log('Error picking image:', err);
    }
  };

  const handleUploadPress = () => {
    Alert.alert(
      "Select Document Source",
      "Choose how you want to upload your academic timetable:",
      [
        { text: "Upload PDF Timetable", onPress: pickDocument },
        { text: "Choose from Gallery", onPress: () => pickImage(false) },
        { text: "Capture with Camera", onPress: () => pickImage(true) },
        { text: "Cancel", style: "cancel" }
      ]
    );
  };

  const handleSkip = () => {
    setFirstLaunch(false);
    navigation.replace('Home');
  };

  if (loading) {
    return (
      <View style={styles.fullscreenContainer}>
        <StatusBar hidden />
        <VideoView
          style={StyleSheet.absoluteFillObject}
          player={player}
          nativeControls={false}
          allowsFullscreen={false}
          contentFit="contain"
        />
        <View style={styles.overlayContainer}>
          <Text style={styles.fullscreenLoadingText}>{loadingText}</Text>
        </View>
      </View>
    );
  }


  const insets = useSafeAreaInsets();

  return (
    <SafeAreaView style={styles.safeContainer} edges={['top', 'left', 'right']}>
      <StatusBar barStyle="light-content" backgroundColor="transparent" translucent />

      {/* Top App Bar */}
      <View style={styles.topAppBar}>
        <View style={styles.headerProfile}>
          {navigation.canGoBack() && (
            <TouchableOpacity
              style={styles.backButton}
              onPress={() => navigation.goBack()}
              activeOpacity={0.7}
            >
              <ChevronLeft color={AppTheme.colors.primary} size={22} />
            </TouchableOpacity>
          )}
          <View style={styles.avatarBorder}>
            <View style={styles.avatarInner}>
              <Text style={styles.avatarText}>
                {(userProfile?.userName || 'ST').substring(0, 2).toUpperCase()}
              </Text>
            </View>
          </View>
          <Text style={styles.headerTitle}>WELCOME, {userProfile?.userName?.toUpperCase() || 'STUDENT'}</Text>
        </View>
        <HelpCircle color={AppTheme.colors.textSecondary} size={20} />
      </View>

      <View style={[styles.container, { paddingBottom: Math.max(insets.bottom, 24) }]}>
        {/* Sync Timetable Hero Section */}
        <View style={styles.heroSection}>
          <View style={styles.statusRow}>
            <View style={styles.pulseDot} />
            <Text style={styles.statusText}>Let's Get Started</Text>
          </View>
          <Text style={styles.title}>Upload Timetable</Text>
          <Text style={styles.subtitle}>
            Upload the PDF or image of your timetable to get started.
          </Text>
        </View>

        {/* Central Drop Zone */}
        <TouchableOpacity style={styles.dropZone} onPress={handleUploadPress} activeOpacity={0.8}>
          <View style={styles.iconContainer}>
            <Camera color={AppTheme.colors.primary} size={36} />
          </View>
          <Text style={styles.dropZoneTitle}>Tap to upload Timetable Image</Text>
          <Text style={styles.dropZoneSubtitle}>Supports JPG, PNG or PDF (Max 10MB)</Text>

          {/* Decorative Scan Line */}
          <View style={styles.scanLine} />
        </TouchableOpacity>

        {/* Actions Row */}
        <View style={styles.actionButtonGroup}>
          {subjects.length > 0 && (
            <TouchableOpacity
              style={styles.manageButton}
              onPress={() => navigation.navigate('Confirmation', { parsedSubjects: subjects })}
              activeOpacity={0.8}
            >
              <Text style={styles.manageButtonText}>Manage Current Timetable</Text>
            </TouchableOpacity>
          )}

          <TouchableOpacity
            style={styles.manualButton}
            onPress={() => navigation.navigate('Confirmation', { parsedSubjects: [] })}
            activeOpacity={0.8}
          >
            <Text style={styles.manualButtonText}>Manual Configuration</Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.skipButton} onPress={handleSkip} activeOpacity={0.6}>
            <Text style={styles.skipButtonText}>Skip for now</Text>
          </TouchableOpacity>
        </View>


      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeContainer: { flex: 1, backgroundColor: AppTheme.colors.background },
  centerContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: AppTheme.colors.background },
  loadingText: { ...AppTheme.typography.h3, textAlign: 'center', marginTop: 24, color: AppTheme.colors.textPrimary, lineHeight: 24 },
  fullscreenContainer: { flex: 1, backgroundColor: '#000000' },
  overlayContainer: { position: 'absolute', bottom: 80, left: 20, right: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.6)', padding: 16, borderRadius: AppTheme.borderRadius.md, borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)' },
  fullscreenLoadingText: { ...AppTheme.typography.h3, color: '#ffffff', textAlign: 'center', fontSize: 16, lineHeight: 24, fontWeight: '700' },

  topAppBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: AppTheme.spacing.md, paddingTop: 16, paddingBottom: 10, backgroundColor: AppTheme.colors.background },
  headerProfile: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  backButton: {
    marginRight: 4,
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255, 255, 255, 0.03)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarBorder: { width: 36, height: 36, borderRadius: 18, borderWidth: 1, borderColor: AppTheme.colors.primary + '30', padding: 2 },
  avatarInner: { width: '100%', height: '100%', borderRadius: 16, backgroundColor: AppTheme.colors.surfaceLowest, justifyContent: 'center', alignItems: 'center' },
  avatarText: { color: AppTheme.colors.primary, fontWeight: '700', fontSize: 12 },
  headerTitle: { ...AppTheme.typography.label, fontSize: 14, color: AppTheme.colors.primary, letterSpacing: 1 },

  container: { flex: 1, padding: AppTheme.spacing.lg, justifyContent: 'space-between', alignItems: 'center' },

  heroSection: { alignItems: 'center', marginTop: 10, gap: 8 },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  pulseDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: AppTheme.colors.primary, shadowColor: AppTheme.colors.primary, shadowOffset: { width: 0, height: 0 }, shadowOpacity: 0.8, shadowRadius: 4, elevation: 4 },
  statusText: { ...AppTheme.typography.label, fontSize: 10, color: AppTheme.colors.primary, letterSpacing: 1.5 },
  title: { ...AppTheme.typography.display, fontSize: 32, color: AppTheme.colors.textPrimary, textTransform: 'uppercase', letterSpacing: -0.5 },
  subtitle: { ...AppTheme.typography.body, textAlign: 'center', color: AppTheme.colors.textSecondary, lineHeight: 22, maxWidth: 340 },

  dropZone: { width: '100%', minHeight: 280, backgroundColor: 'rgba(255, 255, 255, 0.02)', borderWidth: 1.5, borderColor: AppTheme.colors.primary, borderStyle: 'dashed', borderRadius: AppTheme.borderRadius.lg, justifyContent: 'center', alignItems: 'center', padding: AppTheme.spacing.xl, position: 'relative', overflow: 'hidden' },
  iconContainer: { width: 80, height: 80, borderRadius: AppTheme.borderRadius.md, backgroundColor: 'rgba(255, 255, 255, 0.03)', borderWidth: 1, borderColor: 'rgba(255, 255, 255, 0.08)', justifyContent: 'center', alignItems: 'center', marginBottom: 20 },
  dropZoneTitle: { ...AppTheme.typography.h3, fontSize: 18, color: AppTheme.colors.textPrimary, textAlign: 'center', marginBottom: 6 },
  dropZoneSubtitle: { ...AppTheme.typography.caption, fontSize: 13, color: AppTheme.colors.textSecondary },

  scanLine: { position: 'absolute', top: 0, left: 0, right: 0, height: 2, backgroundColor: AppTheme.colors.primary, opacity: 0.3 },

  actionButtonGroup: { width: '100%', alignItems: 'center', gap: 10, marginTop: 12 },
  manageButton: { width: '100%', backgroundColor: AppTheme.colors.primary, paddingVertical: 14, borderRadius: AppTheme.borderRadius.md, alignItems: 'center', justifyContent: 'center', shadowColor: AppTheme.colors.primary, shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.2, shadowRadius: 8, elevation: 4 },
  manageButtonText: { color: AppTheme.colors.onPrimary, fontSize: 13, fontWeight: '800', letterSpacing: 1, textTransform: 'uppercase' },
  manualButton: { width: '100%', backgroundColor: 'rgba(255, 255, 255, 0.02)', borderWidth: 1, borderColor: 'rgba(255, 255, 255, 0.08)', paddingVertical: 14, borderRadius: AppTheme.borderRadius.md, alignItems: 'center', justifyContent: 'center' },
  manualButtonText: { color: AppTheme.colors.textPrimary, fontSize: 13, fontWeight: '800', letterSpacing: 1, textTransform: 'uppercase' },
  skipButton: { padding: 8, marginTop: 4 },
  skipButtonText: { ...AppTheme.typography.label, fontSize: 10, color: AppTheme.colors.textSecondary, letterSpacing: 2 },

  footer: { width: '100%', flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.03)', paddingTop: 16 },
  telemetryGroup: { gap: 6 },
  telemetryLabel: { ...AppTheme.typography.label, fontSize: 8, color: AppTheme.colors.textSecondary, letterSpacing: 2 },
  telemetryRow: { flexDirection: 'row', gap: 12 },
  telemetryItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  telemetryText: { fontSize: 8, fontWeight: '700', color: AppTheme.colors.textPrimary },
  sessionGroup: { alignItems: 'flex-end' },
  sessionIdText: { fontSize: 9, fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace', color: AppTheme.colors.textSecondary }
});
