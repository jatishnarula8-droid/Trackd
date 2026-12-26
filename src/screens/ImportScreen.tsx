import React, { useEffect, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import * as FileSystem from 'expo-file-system/legacy';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { useNavigation, useRoute } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Camera, ChevronRight, FileText, Image as ImageIcon, Keyboard } from 'lucide-react-native';
import { colors, GUTTER, radius } from '../theme';
import { Button, Screen, Skeleton, Surface, T, TopBar } from '../ui';
import { FunctionError, MAX_TIMETABLE_BYTES, parseTimetable } from '../services/functions';
import { scansText, useAppStore } from '../store';
import { RootStackParamList } from '../../App';

/** Longest side of a photo sent for reading. Timetable text stays sharp; upload and reading get faster and cheaper. */
const MAX_PHOTO_SIDE = 2000;

/** Shrinks a photo to MAX_PHOTO_SIDE and re-saves it as JPEG. Returns null if that fails, so the original is used. */
async function shrinkPhoto(uri: string, width?: number, height?: number) {
  try {
    const context = ImageManipulator.manipulate(uri);
    if (width && height && Math.max(width, height) > MAX_PHOTO_SIDE) {
      context.resize(width >= height ? { width: MAX_PHOTO_SIDE } : { height: MAX_PHOTO_SIDE });
    }
    const image = await context.renderAsync();
    const saved = await image.saveAsync({ compress: 0.7, format: SaveFormat.JPEG });
    context.release();
    image.release();
    return { uri: saved.uri, mimeType: 'image/jpeg' };
  } catch (e) {
    console.log('Could not shrink photo, sending the original:', e);
    return null;
  }
}

export function ImportScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const route = useRoute<any>();
  const userProfile = useAppStore((s) => s.userProfile);
  const subjects = useAppStore((s) => s.subjects);
  const scansLeft = useAppStore((s) => s.scansLeft);
  const refreshScans = useAppStore((s) => s.refreshScans);
  const setFirstLaunch = useAppStore((s) => s.setFirstLaunch);
  const [loading, setLoading] = useState(false);
  // A ref, not state: processFile reads it in the same tick the picker sets it
  const lastSource = useRef<'camera' | 'gallery' | 'pdf'>('camera');

  useEffect(() => {
    refreshScans();
  }, []);

  const importMode = route.params?.importMode || 'overwrite';
  const section = userProfile?.section && userProfile.section !== 'N.A.' ? userProfile.section : null;

  const typeItIn = () => navigation.navigate('Timetable', { parsedSubjects: [], importMode: 'merge' });

  const retry = () => {
    if (lastSource.current === 'pdf') pickPdf();
    else pickImage(lastSource.current === 'camera');
  };

  const processFile = async (uri: string, mimeType: string) => {
    const retryLabel = lastSource.current === 'camera' ? 'Retake photo' : 'Try again';
    const offerRetry = (title: string, message: string) =>
      Alert.alert(title, message, [
        { text: 'Type it in', onPress: typeItIn },
        { text: retryLabel, onPress: retry },
      ]);

    setLoading(true);
    try {
      const base64 = await FileSystem.readAsStringAsync(uri, { encoding: 'base64' });
      // Checked again on the server; this just saves uploading a file that will be refused
      if ((base64.length * 3) / 4 > MAX_TIMETABLE_BYTES) {
        setLoading(false);
        offerRetry('That file is too large', 'That file is over 5 MB. Use a smaller photo or PDF.');
        return;
      }
      const parsed = await parseTimetable(base64, mimeType, section || 'N.A.');
      refreshScans();
      setLoading(false);
      if (parsed.length === 0) {
        offerRetry(
          "Couldn't read that timetable",
          `No classes${section ? ` for section ${section}` : ''} were found. Try a sharper photo with the whole grid in frame, or type it in.`
        );
        return;
      }
      navigation.navigate('Timetable', { parsedSubjects: parsed, importMode, isFreshImport: true });
    } catch (e: any) {
      setLoading(false);
      const code = e instanceof FunctionError ? e.code : 'unknown';
      if (code === 'no_scans') {
        // The server is the judge: scans may have been used on another phone
        refreshScans();
        navigation.navigate('Scans');
      } else if (code === 'limit_day') {
        Alert.alert('Scan limit reached', e.message, [
          { text: 'Type it in', onPress: typeItIn },
          { text: 'Close', style: 'cancel' },
        ]);
      } else if (code === 'busy') {
        // Nothing wrong with the photo: offer the same file again, not a retake
        Alert.alert('Scanning is busy', e.message, [
          { text: 'Type it in', onPress: typeItIn },
          { text: 'Try again', onPress: () => processFile(uri, mimeType) },
        ]);
      } else if (code === 'too_large' || code === 'unsupported_type' || code === 'offline' || code === 'not_configured') {
        offerRetry("Couldn't read that timetable", e.message);
      } else {
        console.log('Timetable parse failed:', code);
        offerRetry(
          "Couldn't read that timetable",
          'Try a sharper photo with the whole grid in frame, or type it in.'
        );
      }
    }
  };

  /** Opens the scans screen when the balance is known to be 0. Unknown (offline) goes ahead: the server decides. */
  const requireScans = () => {
    if (scansLeft !== 0) return true;
    navigation.navigate('Scans');
    return false;
  };

  const pickPdf = async () => {
    if (!requireScans()) return;
    lastSource.current = 'pdf';
    const res = await DocumentPicker.getDocumentAsync({ type: 'application/pdf', copyToCacheDirectory: true });
    if (!res.canceled && res.assets?.length) processFile(res.assets[0].uri, 'application/pdf');
  };

  const pickImage = async (camera: boolean) => {
    if (!requireScans()) return;
    lastSource.current = camera ? 'camera' : 'gallery';
    try {
      if (camera) {
        const perm = await ImagePicker.requestCameraPermissionsAsync();
        if (!perm.granted) {
          Alert.alert('Camera access is off', 'Allow camera access for Attenzex in your phone settings, or choose a photo from the gallery.');
          return;
        }
      }
      // Shrunk to MAX_PHOTO_SIDE below; 0.8 here keeps the fallback (original photo) under 5 MB too
      const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.8 };
      const res = camera ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
      if (!res.canceled && res.assets?.length) {
        const asset = res.assets[0];
        const mime = asset.mimeType || (asset.uri.toLowerCase().endsWith('.png') ? 'image/png' : 'image/jpeg');
        setLoading(true);
        const small = await shrinkPhoto(asset.uri, asset.width, asset.height);
        processFile(small?.uri ?? asset.uri, small?.mimeType ?? mime);
      }
    } catch (err) {
      console.log('Error picking image:', err);
    }
  };

  const skip = () => {
    setFirstLaunch(false);
    navigation.reset({ index: 0, routes: [{ name: 'Main' }] });
  };

  if (loading) {
    return (
      <Screen>
        <View style={styles.loading} accessible accessibilityLabel="Reading your timetable. This can take up to a minute." accessibilityLiveRegion="polite">
          <T v="heading">Reading your timetable</T>
          <T v="body" color={colors.inkSoft} style={{ marginTop: 6 }}>
            This can take up to a minute. You'll check every period before anything is saved.
          </T>
          <Surface style={styles.skeleton}>
            {[0, 1, 2, 3, 4].map((i) => (
              <View key={i} style={[styles.skelRow, i < 4 && styles.rule]}>
                <Skeleton width={40} height={12} />
                <View style={{ flex: 1, gap: 8 }}>
                  <Skeleton width={i % 2 ? '55%' : '75%'} height={16} />
                  <Skeleton width="35%" height={12} />
                </View>
              </View>
            ))}
          </Surface>
        </View>
      </Screen>
    );
  }

  const options = [
    { label: 'Take a photo', detail: 'Photograph the printed timetable', icon: Camera, scan: true, onPress: () => pickImage(true) },
    { label: 'Choose from gallery', detail: 'A screenshot or a saved photo', icon: ImageIcon, scan: true, onPress: () => pickImage(false) },
    { label: 'Upload PDF', detail: 'The timetable file from your college', icon: FileText, scan: true, onPress: pickPdf },
    { label: 'Type it in', detail: 'Add each period yourself. Free.', icon: Keyboard, scan: false, onPress: typeItIn },
  ];

  return (
    <Screen edges={['top', 'left', 'right', 'bottom']}>
      <TopBar onBack={navigation.canGoBack() ? () => navigation.goBack() : undefined} />
      <ScrollView contentContainerStyle={styles.content}>
        <T v="heading" accessibilityRole="header">Add your timetable</T>
        <T v="body" color={colors.inkSoft} style={{ marginTop: 6 }}>
          {section
            ? `Attenzex picks out section ${section}'s classes from your college timetable. You check every period before it's saved.`
            : "Attenzex picks out your classes from your college timetable. You check every period before it's saved."}
        </T>

        <Surface style={{ marginTop: 24 }}>
          {options.map((o, i) => (
            <Pressable
              key={o.label}
              onPress={o.onPress}
              style={({ pressed }) => [styles.option, i < options.length - 1 && styles.rule, pressed && { backgroundColor: colors.canvas }]}
              accessibilityRole="button"
              accessibilityLabel={`${o.label}. ${o.detail}${o.scan && scansLeft === 0 ? ' No scans left.' : ''}`}
            >
              <o.icon color={colors.ink} size={22} strokeWidth={1.75} />
              <View style={{ flex: 1 }}>
                <T v="bodyStrong">{o.label}</T>
                <T v="small" color={colors.inkSoft}>{o.detail}</T>
              </View>
              {o.scan && scansLeft === 0 ? (
                <View style={styles.chip}>
                  <T v="small">Get scans</T>
                </View>
              ) : (
                <ChevronRight color={colors.inkSoft} size={20} strokeWidth={1.75} />
              )}
            </Pressable>
          ))}
        </Surface>
        {scansLeft !== null && scansLeft > 0 && (
          <T v="small" color={colors.inkSoft} style={{ marginTop: 12, marginLeft: 4 }}>
            {scansText(scansLeft)}. A photo or PDF only uses one if classes are found.
          </T>
        )}
      </ScrollView>
      {subjects.length === 0 && (
        <View style={styles.footer}>
          <Button label="Skip for now" variant="plain" onPress={skip} />
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: GUTTER, paddingBottom: 24 },
  loading: { flex: 1, paddingHorizontal: GUTTER, paddingTop: 56 },
  skeleton: { marginTop: 28 },
  skelRow: { flexDirection: 'row', gap: 12, padding: 16 },
  option: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 16, paddingHorizontal: 16, minHeight: 72 },
  rule: { borderBottomWidth: 1, borderBottomColor: colors.mist },
  chip: { borderWidth: 1.5, borderColor: colors.lineStrong, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 2 },
  footer: { alignItems: 'center', paddingBottom: 8 },
});
