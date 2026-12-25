import React, { useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  KeyboardAvoidingView,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  StyleProp,
  StyleSheet,
  Switch as RNSwitch,
  Text,
  TextInput,
  TextInputProps,
  TextStyle,
  View,
  ViewStyle,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Check, ChevronLeft, ChevronRight, X } from 'lucide-react-native';
import { colors, fonts, GUTTER, HIT, liftShadow, motion, radius, type } from '../theme';

// ---------------------------------------------------------------- motion

/** True when the system asks for reduced motion. */
export function useReduceMotion() {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setReduce);
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduce);
    return () => sub.remove();
  }, []);
  return reduce;
}

// ---------------------------------------------------------------- text

type Variant = keyof typeof type;

export function T({
  v = 'body',
  color = colors.ink,
  tabular,
  center,
  style,
  children,
  ...rest
}: {
  v?: Variant;
  color?: string;
  tabular?: boolean;
  center?: boolean;
  style?: StyleProp<TextStyle>;
  children?: React.ReactNode;
  numberOfLines?: number;
  accessibilityRole?: 'header' | 'text';
  accessibilityLabel?: string;
}) {
  return (
    <Text
      style={[type[v], { color }, tabular && s.tabular, center && { textAlign: 'center' }, style]}
      maxFontSizeMultiplier={1.4}
      {...rest}
    >
      {children}
    </Text>
  );
}

// ---------------------------------------------------------------- layout

export function Screen({
  children,
  edges = ['top', 'left', 'right'],
  style,
}: {
  children: React.ReactNode;
  edges?: ('top' | 'bottom' | 'left' | 'right')[];
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <SafeAreaView style={[s.screen, style]} edges={edges}>
      <StatusBar barStyle="dark-content" />
      {children}
    </SafeAreaView>
  );
}

export function TopBar({ title, onBack, right }: { title?: string; onBack?: () => void; right?: React.ReactNode }) {
  return (
    <View style={s.topBar}>
      {onBack ? (
        <Pressable onPress={onBack} style={s.iconBtn} accessibilityRole="button" accessibilityLabel="Back">
          <ChevronLeft color={colors.ink} size={24} strokeWidth={1.75} />
        </Pressable>
      ) : (
        <View style={{ width: 8 }} />
      )}
      <T v="title" style={{ flex: 1 }} numberOfLines={1} accessibilityRole="header">
        {title}
      </T>
      {right}
    </View>
  );
}

/** Screen title, left-aligned, with an optional one-line summary beneath. */
export function PageTitle({ title, subtitle, right }: { title: string; subtitle?: string; right?: React.ReactNode }) {
  return (
    <View style={s.pageTitle}>
      <View style={{ flex: 1 }}>
        <T v="heading" accessibilityRole="header">{title}</T>
        {!!subtitle && <T v="small" color={colors.inkSoft} style={{ marginTop: 2 }}>{subtitle}</T>}
      </View>
      {right}
    </View>
  );
}

/** A single paper surface that list rows sit on. Rows are separated by mist dividers. */
export function Surface({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[s.surface, style]}>{children}</View>;
}

export function Divider({ inset = 0 }: { inset?: number }) {
  return <View style={[s.divider, { marginLeft: inset }]} />;
}

// ---------------------------------------------------------------- the answer panel

/** The one dark surface on a screen: a plain sentence that answers the student's question. */
export function AnswerPanel({
  answer,
  detail,
  onPress,
  accessibilityHint,
}: {
  answer: string;
  detail?: string;
  onPress?: () => void;
  accessibilityHint?: string;
}) {
  const body = (
    <>
      <T v="answer" color={colors.paper}>{answer}</T>
      {!!detail && <T v="small" color={colors.mist} tabular style={{ marginTop: 10 }}>{detail}</T>}
    </>
  );
  if (!onPress) {
    return (
      <View style={s.panel} accessible accessibilityRole="summary">
        {body}
      </View>
    );
  }
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityHint={accessibilityHint}
      style={({ pressed }) => [s.panel, pressed && s.pressed]}
    >
      {body}
    </Pressable>
  );
}

// ---------------------------------------------------------------- buttons

type ButtonVariant = 'primary' | 'secondary' | 'plain' | 'destructive' | 'destructiveFilled';

const btn: Record<ButtonVariant, { box: ViewStyle; text: string }> = {
  primary: { box: { backgroundColor: colors.ink, height: 52 }, text: colors.paper },
  secondary: { box: { backgroundColor: colors.paper, borderWidth: 1.5, borderColor: colors.lineStrong }, text: colors.ink },
  plain: { box: { backgroundColor: 'transparent', paddingHorizontal: 4 }, text: colors.ink },
  destructive: { box: { backgroundColor: 'transparent', paddingHorizontal: 4 }, text: colors.danger },
  destructiveFilled: { box: { backgroundColor: colors.danger, height: 52 }, text: colors.paper },
};

export function Button({
  label,
  onPress,
  variant = 'primary',
  loading,
  disabled,
  style,
  accessibilityHint,
}: {
  label: string;
  onPress: () => void;
  variant?: ButtonVariant;
  loading?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityHint?: string;
}) {
  const v = btn[variant];
  const off = !!(disabled || loading);
  const filled = variant === 'primary' || variant === 'destructiveFilled' || variant === 'secondary';
  return (
    <Pressable
      onPress={onPress}
      disabled={off}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: off, busy: !!loading }}
      style={({ pressed }) => [
        s.btn,
        v.box,
        disabled && !loading && filled && { backgroundColor: colors.mist, borderColor: colors.mist },
        pressed && s.pressed,
        style,
      ]}
    >
      {/* The label stays in the layout while loading so the button keeps its width */}
      <T v="bodyStrong" color={disabled && !loading ? colors.inkSoft : v.text} style={loading && { opacity: 0 }}>
        {label}
      </T>
      {loading && (
        <View style={s.dotsWrap} pointerEvents="none">
          <Dots color={v.text} />
        </View>
      )}
    </Pressable>
  );
}

/** Loading indicator for buttons: three dots that pulse in turn. Static under reduce-motion. */
export function Dots({ color }: { color: string }) {
  const reduce = useReduceMotion();
  const vals = useRef([0, 1, 2].map(() => new Animated.Value(0.35))).current;
  useEffect(() => {
    if (reduce) {
      vals.forEach((v) => v.setValue(0.8));
      return;
    }
    const loop = Animated.loop(
      Animated.stagger(
        160,
        vals.map((v) =>
          Animated.sequence([
            Animated.timing(v, { toValue: 1, duration: 240, useNativeDriver: true }),
            Animated.timing(v, { toValue: 0.35, duration: 240, useNativeDriver: true }),
          ])
        )
      )
    );
    loop.start();
    return () => loop.stop();
  }, [reduce, vals]);
  return (
    <View style={{ flexDirection: 'row', gap: 6 }}>
      {vals.map((v, i) => (
        <Animated.View key={i} style={[s.dot, { backgroundColor: color, opacity: v }]} />
      ))}
    </View>
  );
}

// ---------------------------------------------------------------- inputs

export function Field({
  label,
  hint,
  error,
  trailing,
  style,
  ...input
}: TextInputProps & { label: string; hint?: string; error?: string; trailing?: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  const [focused, setFocused] = useState(false);
  return (
    <View style={[{ gap: 6 }, style]}>
      <T v="small">{label}</T>
      <View style={[s.input, focused && s.inputFocus, !!error && s.inputError]}>
        <TextInput
          placeholderTextColor={colors.inkSoft}
          style={s.inputText}
          accessibilityLabel={label}
          accessibilityHint={error || hint}
          maxFontSizeMultiplier={1.4}
          {...input}
          onFocus={(e) => {
            setFocused(true);
            input.onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            input.onBlur?.(e);
          }}
        />
        {trailing}
      </View>
      {!!error && (
        <T v="small" color={colors.danger} accessibilityLabel={`Error: ${error}`}>
          {error}
        </T>
      )}
      {!error && !!hint && <T v="small" color={colors.inkSoft}>{hint}</T>}
    </View>
  );
}

/** A field-shaped button, for values picked from a dialog (times, dates). */
export function PickerField({ label, value, placeholder, onPress }: { label: string; value?: string; placeholder: string; onPress: () => void }) {
  return (
    <View style={{ gap: 6, flex: 1 }}>
      <T v="small">{label}</T>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={`${label}, ${value || 'not set'}`}
        style={({ pressed }) => [s.input, pressed && { backgroundColor: colors.canvas }]}
      >
        <T v="body" tabular color={value ? colors.ink : colors.inkSoft}>{value || placeholder}</T>
      </Pressable>
    </View>
  );
}

export function Chip({ label, selected, onPress, accessibilityLabel }: { label: string; selected?: boolean; onPress: () => void; accessibilityLabel?: string }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="checkbox"
      accessibilityLabel={accessibilityLabel || label}
      accessibilityState={{ checked: !!selected }}
      hitSlop={4}
      style={({ pressed }) => [s.chip, selected && s.chipOn, pressed && s.pressed]}
    >
      {selected && <Check color={colors.ink} size={16} strokeWidth={2.25} />}
      <T v="smallStrong">{label}</T>
    </Pressable>
  );
}

export function Switch({ value, onValueChange, label }: { value: boolean; onValueChange: (v: boolean) => void; label: string }) {
  return (
    <RNSwitch
      value={value}
      onValueChange={onValueChange}
      accessibilityLabel={label}
      trackColor={{ true: colors.ink, false: colors.lineStrong }}
      thumbColor={colors.paper}
    />
  );
}

export function Stepper({
  value,
  onChange,
  label,
  min = 0,
  max = 999,
  suffix,
}: {
  value: number;
  onChange: (n: number) => void;
  label: string;
  min?: number;
  max?: number;
  suffix?: string;
}) {
  const clamp = (n: number) => Math.min(max, Math.max(min, n));
  return (
    <View style={s.stepperRow}>
      <T v="body" style={{ flex: 1 }}>{label}</T>
      <Pressable
        onPress={() => onChange(clamp(value - 1))}
        disabled={value <= min}
        style={({ pressed }) => [s.stepBtn, pressed && s.pressed, value <= min && { borderColor: colors.mist }]}
        accessibilityRole="button"
        accessibilityLabel={`Decrease ${label}`}
      >
        <T v="title" color={value <= min ? colors.inkSoft : colors.ink}>−</T>
      </Pressable>
      <View style={s.stepValue}>
        <TextInput
          value={String(value)}
          onChangeText={(t) => {
            const n = parseInt(t.replace(/[^0-9]/g, ''), 10);
            onChange(clamp(isNaN(n) ? min : n));
          }}
          keyboardType="number-pad"
          selectTextOnFocus
          accessibilityLabel={label}
          maxFontSizeMultiplier={1.4}
          style={s.stepInput}
        />
        {!!suffix && <T v="bodyStrong" color={colors.inkSoft}>{suffix}</T>}
      </View>
      <Pressable
        onPress={() => onChange(clamp(value + 1))}
        disabled={value >= max}
        style={({ pressed }) => [s.stepBtn, pressed && s.pressed, value >= max && { borderColor: colors.mist }]}
        accessibilityRole="button"
        accessibilityLabel={`Increase ${label}`}
      >
        <T v="title" color={value >= max ? colors.inkSoft : colors.ink}>+</T>
      </Pressable>
    </View>
  );
}

// ---------------------------------------------------------------- lists

export function Group({ title, children, footer }: { title?: string; children: React.ReactNode; footer?: string }) {
  return (
    <View style={{ marginTop: 28 }}>
      {!!title && <T v="smallStrong" color={colors.inkSoft} style={{ marginBottom: 8, marginLeft: 4 }} accessibilityRole="header">{title}</T>}
      <Surface>{children}</Surface>
      {!!footer && <T v="small" color={colors.inkSoft} style={{ marginTop: 8, marginHorizontal: 4 }}>{footer}</T>}
    </View>
  );
}

export function Row({
  title,
  detail,
  right,
  onPress,
  destructive,
  chevron = !!onPress,
  last,
}: {
  title: string;
  detail?: string;
  right?: React.ReactNode;
  onPress?: () => void;
  destructive?: boolean;
  chevron?: boolean;
  last?: boolean;
}) {
  const content = (
    <View style={[s.row, !last && s.rowRule]}>
      <View style={{ flex: 1 }}>
        <T v="body" color={destructive ? colors.danger : colors.ink}>{title}</T>
        {!!detail && <T v="small" color={colors.inkSoft}>{detail}</T>}
      </View>
      {right}
      {chevron && <ChevronRight color={colors.inkSoft} size={20} strokeWidth={1.75} />}
    </View>
  );
  if (!onPress) return content;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={detail ? `${title}, ${detail}` : title}
      style={({ pressed }) => pressed && { backgroundColor: colors.canvas }}
    >
      {content}
    </Pressable>
  );
}

// ---------------------------------------------------------------- empty, skeleton

export function EmptyState({ title, body, action }: { title: string; body?: string; action?: React.ReactNode }) {
  return (
    <View style={s.empty}>
      <T v="title">{title}</T>
      {!!body && <T v="body" color={colors.inkSoft} style={{ marginTop: 4 }}>{body}</T>}
      {!!action && <View style={{ marginTop: 20 }}>{action}</View>}
    </View>
  );
}

/** A mist block in the shape of content that's loading. Pulses gently unless reduce-motion is on. */
export function Skeleton({ width, height = 14, style }: { width: number | `${number}%`; height?: number; style?: StyleProp<ViewStyle> }) {
  const reduce = useReduceMotion();
  const opacity = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (reduce) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, { toValue: 0.5, duration: 700, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 1, duration: 700, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [reduce, opacity]);
  return <Animated.View style={[{ width, height, borderRadius: 6, backgroundColor: colors.mist, opacity }, style]} />;
}

// ---------------------------------------------------------------- sheet

export function Sheet({
  visible,
  title,
  onClose,
  children,
  footer,
}: {
  visible: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const drag = useRef(new Animated.Value(0)).current;
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    if (visible) drag.setValue(0);
  }, [visible, drag]);

  // Drag the handle or title down to dismiss
  const pan = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => g.dy > 6 && Math.abs(g.dy) > Math.abs(g.dx),
      onPanResponderMove: (_, g) => drag.setValue(Math.max(0, g.dy)),
      onPanResponderRelease: (_, g) => {
        if (g.dy > 110 || g.vy > 1.2) closeRef.current();
        else Animated.timing(drag, { toValue: 0, duration: motion.mark, useNativeDriver: true }).start();
      },
    })
  ).current;

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <Pressable style={s.scrim} onPress={onClose} accessibilityLabel="Close" accessibilityRole="button" />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={s.sheetWrap} pointerEvents="box-none">
        <Animated.View
          style={[s.sheet, { paddingBottom: Math.max(insets.bottom, 16), transform: [{ translateY: drag }] }]}
          accessibilityViewIsModal
        >
          <View {...pan.panHandlers}>
            <View style={s.handle} />
            <View style={s.sheetHeader}>
              <T v="title" style={{ flex: 1 }} accessibilityRole="header">{title}</T>
              <Pressable onPress={onClose} style={s.iconBtn} accessibilityRole="button" accessibilityLabel="Close">
                <X color={colors.inkSoft} size={22} strokeWidth={1.75} />
              </Pressable>
            </View>
          </View>
          <ScrollView contentContainerStyle={s.sheetBody} keyboardShouldPersistTaps="handled">
            {children}
          </ScrollView>
          {!!footer && <View style={s.sheetFooter}>{footer}</View>}
        </Animated.View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

// ---------------------------------------------------------------- toast

type ToastListener = (message: string) => void;
let toastListener: ToastListener | null = null;

/** Confirms something that isn't visible on screen ("Timetable saved"). */
export function showToast(message: string) {
  toastListener?.(message);
  AccessibilityInfo.announceForAccessibility(message);
}

/** Mount once, near the root. Sits above the tab bar. */
export function ToastHost() {
  const insets = useSafeAreaInsets();
  const [message, setMessage] = useState<string | null>(null);
  const opacity = useRef(new Animated.Value(0)).current;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    toastListener = (m) => {
      setMessage(m);
      if (timer.current) clearTimeout(timer.current);
      Animated.timing(opacity, { toValue: 1, duration: motion.mark, useNativeDriver: true }).start();
      timer.current = setTimeout(() => {
        Animated.timing(opacity, { toValue: 0, duration: motion.mark, useNativeDriver: true }).start(() => setMessage(null));
      }, 3000);
    };
    return () => {
      toastListener = null;
      if (timer.current) clearTimeout(timer.current);
    };
  }, [opacity]);

  if (!message) return null;
  return (
    <Animated.View pointerEvents="none" style={[s.toast, { bottom: insets.bottom + 76, opacity }]}>
      <T v="smallStrong" color={colors.paper}>{message}</T>
    </Animated.View>
  );
}

// ---------------------------------------------------------------- styles

const s = StyleSheet.create({
  tabular: { fontVariant: ['tabular-nums'] },
  screen: { flex: 1, backgroundColor: colors.canvas },
  pressed: { transform: [{ scale: 0.97 }] },
  topBar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, paddingRight: GUTTER, height: 56, gap: 4 },
  iconBtn: { width: HIT, height: HIT, alignItems: 'center', justifyContent: 'center' },
  pageTitle: { flexDirection: 'row', alignItems: 'flex-end', paddingHorizontal: GUTTER, paddingTop: 16, paddingBottom: 16, gap: 12 },
  surface: { backgroundColor: colors.paper, borderRadius: radius.surface, overflow: 'hidden' },
  divider: { height: 1, backgroundColor: colors.mist },
  panel: { backgroundColor: colors.ink, borderRadius: radius.panel, padding: 20 },
  btn: {
    minHeight: 44,
    height: 44,
    borderRadius: radius.control,
    paddingHorizontal: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dotsWrap: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 6, height: 6, borderRadius: 3 },
  input: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.paper,
    borderWidth: 1.5,
    borderColor: colors.lineStrong,
    borderRadius: radius.control,
    paddingHorizontal: 14,
  },
  inputFocus: { borderWidth: 2, borderColor: colors.irisDeep, paddingHorizontal: 13.5 },
  inputError: { borderWidth: 2, borderColor: colors.danger, paddingHorizontal: 13.5 },
  inputText: { ...type.body, flex: 1, color: colors.ink, paddingVertical: Platform.OS === 'ios' ? 14 : 10 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 16,
    height: 40,
    borderRadius: radius.pill,
    borderWidth: 1.5,
    borderColor: colors.lineStrong,
    backgroundColor: colors.paper,
  },
  chipOn: { backgroundColor: colors.sky, borderColor: colors.ink, paddingLeft: 12 },
  stepperRow: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: HIT },
  stepBtn: {
    width: 44,
    height: 44,
    borderRadius: radius.control,
    borderWidth: 1.5,
    borderColor: colors.lineStrong,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.paper,
  },
  stepValue: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', minWidth: 64 },
  stepInput: { ...type.title, color: colors.ink, textAlign: 'center', fontVariant: ['tabular-nums'], paddingVertical: 4, minWidth: 36 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14, paddingHorizontal: 16, minHeight: 64 },
  rowRule: { borderBottomWidth: 1, borderBottomColor: colors.mist },
  empty: { paddingHorizontal: 4, paddingVertical: 16 },
  scrim: { ...StyleSheet.absoluteFill, backgroundColor: colors.scrim },
  sheetWrap: { flex: 1, justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: colors.paper,
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
    maxHeight: '92%',
    boxShadow: liftShadow,
  },
  handle: { alignSelf: 'center', width: 36, height: 4, borderRadius: 2, backgroundColor: colors.mist, marginTop: 10 },
  sheetHeader: { flexDirection: 'row', alignItems: 'center', paddingLeft: GUTTER, paddingRight: 8, paddingTop: 4, minHeight: 56 },
  sheetBody: { paddingHorizontal: GUTTER, paddingBottom: 12, gap: 20 },
  sheetFooter: { paddingHorizontal: GUTTER, paddingTop: 12, gap: 4, borderTopWidth: 1, borderTopColor: colors.mist },
  toast: {
    position: 'absolute',
    alignSelf: 'center',
    backgroundColor: colors.ink,
    borderRadius: radius.pill,
    paddingHorizontal: 18,
    paddingVertical: 12,
    maxWidth: '88%',
  },
});

export { fonts };
