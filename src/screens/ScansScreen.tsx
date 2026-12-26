import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Check } from 'lucide-react-native';
// @ts-ignore - no types shipped
import RazorpayCheckout from 'react-native-razorpay';
import { scansText, useAppStore } from '../store';
import { supabase } from '../services/supabase';
import { checkCoupon, confirmPayment, createScanOrder, FunctionError, loadScanPacks, rupees, ScanPack } from '../services/functions';
import { colors, GUTTER, radius } from '../theme';
import { Button, Field, Screen, showToast, Skeleton, Surface, T, TopBar } from '../ui';

const INVALID_COUPON = "That coupon isn't valid or has already been used.";
const scanCount = (n: number) => `${n} ${n === 1 ? 'scan' : 'scans'}`;

const BENEFITS = [
  'Add your timetable from a photo or PDF instead of typing it',
  'Picks out your section from a timetable shared by several sections',
  'Only uses a scan when classes are found',
  "Scans don't expire",
];

export function ScansScreen() {
  const navigation = useNavigation();
  const scansLeft = useAppStore((s) => s.scansLeft);
  const refreshScans = useAppStore((s) => s.refreshScans);

  // null = loading
  const [packs, setPacks] = useState<ScanPack[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [packId, setPackId] = useState<number | null>(null);
  const [coupon, setCoupon] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<{ code: string; discount: number } | null>(null);
  const [couponMsg, setCouponMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [checking, setChecking] = useState(false);
  const [paying, setPaying] = useState(false);
  const [payError, setPayError] = useState<string | null>(null);
  const [addedScans, setAddedScans] = useState<number | null>(null);

  useEffect(() => {
    refreshScans();
    loadPacks();
  }, []);

  const loadPacks = async () => {
    setLoadFailed(false);
    try {
      const list = await loadScanPacks();
      setPacks(list);
      setPackId((current) => (list.some((p) => p.id === current) ? current : (list[0]?.id ?? null)));
    } catch {
      setLoadFailed(true);
    }
  };

  const pack = packs?.find((p) => p.id === packId);
  /** Same sum as amountInPaise() on the server, which decides the real charge (₹1 minimum) */
  const priceOf = (p: ScanPack) =>
    appliedCoupon ? Math.max(1, Math.round(p.price * (100 - appliedCoupon.discount)) / 100) : p.price;

  const added = (scans: number) => {
    refreshScans();
    setAddedScans(scans);
  };

  /** A pack edited or removed by an admin while this screen was open */
  const reloadIfGone = (e: unknown) => {
    if (e instanceof FunctionError && e.code === 'pack_gone') loadPacks();
  };

  const pay = async () => {
    if (!pack) return;
    setPaying(true);
    setPayError(null);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const order = await createScanOrder(pack.id, appliedCoupon?.code);
      if (order.unlocked) return added(order.scansAdded ?? pack.scans);

      const result = await RazorpayCheckout.open({
        description: `Timetable scans: ${pack.scans}`,
        currency: 'INR',
        key: process.env.EXPO_PUBLIC_RAZORPAY_KEY_ID || '',
        amount: order.amount,
        name: 'Attenzex',
        order_id: order.orderId,
        prefill: { email: session?.user.email || '' },
        theme: { color: colors.ink },
      });

      // From here the money has been taken, so never say it hasn't
      try {
        await confirmPayment({
          razorpay_payment_id: result.razorpay_payment_id,
          razorpay_order_id: result.razorpay_order_id,
          razorpay_signature: result.razorpay_signature,
        });
      } catch {
        setPayError(
          `Payment received but not confirmed yet. Don't pay again: write to support with payment ID ${result.razorpay_payment_id}.`
        );
        return;
      }
      added(pack.scans);
    } catch (e: any) {
      reloadIfGone(e);
      // Razorpay rejects with { code, description } when the user closes checkout
      if (/cancel/i.test(String(e?.description || e?.message || ''))) return;
      setPayError(
        e instanceof FunctionError ? e.message : "Payment didn't go through. You haven't been charged. Try again or use another method."
      );
    } finally {
      setPaying(false);
    }
  };

  const applyCoupon = async () => {
    const code = coupon.trim().toUpperCase();
    if (!code || !pack) return;
    setChecking(true);
    setCouponMsg(null);
    try {
      // The server checks the code; students can't read the coupons table any more
      const check = await checkCoupon(code, pack.id);
      if (!check.valid) {
        setCouponMsg({ ok: false, text: check.error || INVALID_COUPON });
        return;
      }
      if (check.free) {
        // create-order re-checks the code and adds the scans itself
        const order = await createScanOrder(pack.id, code);
        if (!order.unlocked) throw new Error(INVALID_COUPON);
        setCoupon('');
        added(order.scansAdded ?? pack.scans);
        return;
      }
      const discount = check.discountPercent ?? 0;
      setAppliedCoupon({ code, discount });
      setCoupon('');
      setCouponMsg(null);
      showToast(`Coupon applied: ${discount}% off`);
    } catch (e: any) {
      reloadIfGone(e);
      setCouponMsg({ ok: false, text: e.message || "Couldn't check the coupon. Check your connection, then try again." });
    } finally {
      setChecking(false);
    }
  };

  if (addedScans !== null) {
    return (
      <Screen edges={['top', 'left', 'right', 'bottom']}>
        <View style={styles.done} accessibilityLiveRegion="polite">
          <T v="heading" accessibilityRole="header">{scanCount(addedScans)} added.</T>
          <T v="body" color={colors.inkSoft} style={{ marginTop: 8 }}>
            Add your timetable from a photo or PDF whenever you're ready. Your scans don't expire.
          </T>
          <Button label="Done" onPress={() => navigation.goBack()} style={{ marginTop: 'auto' }} />
        </View>
      </Screen>
    );
  }

  return (
    <Screen edges={['top', 'left', 'right', 'bottom']}>
      <TopBar onBack={() => navigation.goBack()} />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <T v="heading" accessibilityRole="header">Timetable scans</T>
        {scansLeft !== null && (
          <T v="body" color={colors.inkSoft} style={{ marginTop: 6 }}>
            {scansLeft === 0 ? 'You have no scans left.' : `You have ${scansText(scansLeft)}.`}
          </T>
        )}
        <Surface style={styles.benefits}>
          {BENEFITS.map((b, i) => (
            <View key={b} style={[styles.benefit, i < BENEFITS.length - 1 && styles.rule]}>
              <Check color={colors.ink} size={20} strokeWidth={2} />
              <T v="body" style={{ flex: 1 }}>{b}</T>
            </View>
          ))}
        </Surface>

        {loadFailed ? (
          <View style={{ marginTop: 24, gap: 12 }}>
            <T v="body" color={colors.danger}>Couldn't load the packs. Check your connection, then try again.</T>
            <Button label="Try again" variant="secondary" onPress={loadPacks} />
          </View>
        ) : packs === null ? (
          <Surface style={styles.packs}>
            <View style={styles.pack}><Skeleton width="40%" height={16} /></View>
          </Surface>
        ) : packs.length === 0 ? (
          <T v="body" color={colors.inkSoft} style={{ marginTop: 24 }}>No packs are on sale right now. You can still type your timetable in for free.</T>
        ) : (
          <Surface style={styles.packs}>
            <View accessibilityRole="radiogroup">
              {packs.map((p, i) => {
                const selected = p.id === packId;
                const price = priceOf(p);
                return (
                  <Pressable
                    key={p.id}
                    onPress={() => setPackId(p.id)}
                    disabled={paying || checking}
                    style={({ pressed }) => [styles.pack, i < packs.length - 1 && styles.rule, pressed && { backgroundColor: colors.canvas }]}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: selected }}
                    accessibilityLabel={`${scanCount(p.scans)} for ${rupees(price)} rupees${price !== p.price ? `, usually ${rupees(p.price)} rupees` : ''}`}
                  >
                    <View style={[styles.radio, selected && styles.radioOn]}>
                      {selected && <Check color={colors.ink} size={14} strokeWidth={3} />}
                    </View>
                    <T v="bodyStrong" style={{ flex: 1 }}>{scanCount(p.scans)}</T>
                    {price !== p.price && (
                      <T v="body" tabular color={colors.inkSoft} style={{ textDecorationLine: 'line-through' }}>₹{rupees(p.price)}</T>
                    )}
                    <T v="title" tabular>₹{rupees(price)}</T>
                  </Pressable>
                );
              })}
            </View>
          </Surface>
        )}

        {!!pack && (
          <View style={styles.coupon}>
            <Field
              label="Coupon"
              value={coupon}
              onChangeText={(t) => {
                setCoupon(t);
                setCouponMsg(null);
              }}
              autoCapitalize="characters"
              autoCorrect={false}
              placeholder={appliedCoupon ? `${appliedCoupon.code} applied` : 'FRESHERS50'}
              error={couponMsg && !couponMsg.ok ? couponMsg.text : undefined}
              style={{ flex: 1 }}
            />
            <Button label="Apply coupon" variant="secondary" onPress={applyCoupon} loading={checking} disabled={!coupon.trim()} style={styles.applyBtn} />
          </View>
        )}
      </ScrollView>

      {!!pack && (
        <View style={styles.footer}>
          {!!payError && <T v="small" color={colors.danger} style={{ marginBottom: 8 }}>{payError}</T>}
          <Button label={`Pay ₹${rupees(priceOf(pack))}`} onPress={pay} loading={paying} />
          <T v="small" color={colors.inkSoft} style={{ marginTop: 8 }}>Paid through Razorpay: UPI, cards and netbanking.</T>
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: GUTTER, paddingBottom: 24 },
  benefits: { marginTop: 24 },
  benefit: { flexDirection: 'row', gap: 12, alignItems: 'flex-start', padding: 16 },
  rule: { borderBottomWidth: 1, borderBottomColor: colors.mist },
  packs: { marginTop: 24 },
  pack: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12, minHeight: 60 },
  radio: { width: 24, height: 24, borderRadius: radius.pill, borderWidth: 1.5, borderColor: colors.lineStrong, alignItems: 'center', justifyContent: 'center' },
  radioOn: { backgroundColor: colors.iris, borderColor: colors.ink },
  coupon: { flexDirection: 'row', gap: 10, marginTop: 28, alignItems: 'flex-start' },
  applyBtn: { marginTop: 26, height: 52 },
  footer: { paddingHorizontal: GUTTER, paddingTop: 12, paddingBottom: 16 },
  done: { flex: 1, paddingHorizontal: GUTTER, paddingTop: 72, paddingBottom: 16 },
});
