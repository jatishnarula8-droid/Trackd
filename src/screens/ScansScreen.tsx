import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Check } from 'lucide-react-native';
// @ts-ignore - no types shipped
import RazorpayCheckout from 'react-native-razorpay';
import { SCANS_PER_PACK, scansText, useAppStore } from '../store';
import { supabase } from '../services/supabase';
import { checkCoupon, confirmPayment, createScanOrder, FunctionError } from '../services/functions';
import { colors, GUTTER } from '../theme';
import { Button, Field, Screen, showToast, Surface, T, TopBar } from '../ui';

const INVALID_COUPON = "That coupon isn't valid or has already been used.";
/** ₹ amounts: whole rupees without decimals, otherwise two places */
const rupees = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2));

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

  const [basePrice, setBasePrice] = useState('19');
  const [price, setPrice] = useState('19');
  const [coupon, setCoupon] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<string | null>(null);
  const [couponMsg, setCouponMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [checking, setChecking] = useState(false);
  const [paying, setPaying] = useState(false);
  const [payError, setPayError] = useState<string | null>(null);
  const [justAdded, setJustAdded] = useState(false);

  useEffect(() => {
    refreshScans();
    supabase
      .from('app_settings')
      .select('value')
      .eq('key', 'scan_pack_price')
      .maybeSingle()
      .then(({ data }) => {
        if (data?.value) {
          setBasePrice(data.value);
          setPrice(data.value);
        }
      });
  }, []);

  const added = () => {
    refreshScans();
    setJustAdded(true);
  };

  const pay = async () => {
    setPaying(true);
    setPayError(null);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const order = await createScanOrder(appliedCoupon || undefined);
      if (order.unlocked) return added();

      const result = await RazorpayCheckout.open({
        description: `${SCANS_PER_PACK} timetable scans`,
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
      added();
    } catch (e: any) {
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
    if (!code) return;
    setChecking(true);
    setCouponMsg(null);
    try {
      // The server checks the code; students can't read the coupons table any more
      const check = await checkCoupon(code);
      if (!check.valid) {
        setCouponMsg({ ok: false, text: check.error || INVALID_COUPON });
        return;
      }
      if (check.free) {
        // create-order re-checks the code and adds the scans itself
        const order = await createScanOrder(code);
        if (!order.unlocked) throw new Error(INVALID_COUPON);
        setCoupon('');
        added();
        return;
      }
      const base = check.basePrice ?? parseFloat(basePrice);
      const next = check.price ?? base;
      setBasePrice(rupees(base));
      setPrice(rupees(next));
      setAppliedCoupon(code);
      setCoupon('');
      setCouponMsg(null);
      showToast(`Coupon applied: ₹${rupees(base - next)} off`);
    } catch (e: any) {
      setCouponMsg({ ok: false, text: e.message || "Couldn't check the coupon. Check your connection, then try again." });
    } finally {
      setChecking(false);
    }
  };

  if (justAdded) {
    return (
      <Screen edges={['top', 'left', 'right', 'bottom']}>
        <View style={styles.done} accessibilityLiveRegion="polite">
          <T v="heading" accessibilityRole="header">{SCANS_PER_PACK} scans added.</T>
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

        <View style={styles.priceRow} accessible accessibilityLabel={`${price} rupees for ${SCANS_PER_PACK} scans${price !== basePrice ? `, usually ${basePrice} rupees` : ''}`}>
          <T v="figure" tabular>₹{price}</T>
          {price !== basePrice && (
            <T v="title" tabular color={colors.inkSoft} style={{ textDecorationLine: 'line-through' }}>₹{basePrice}</T>
          )}
        </View>
        <T v="body" color={colors.inkSoft}>for {SCANS_PER_PACK} scans</T>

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
            placeholder={appliedCoupon ? `${appliedCoupon} applied` : 'FRESHERS50'}
            error={couponMsg && !couponMsg.ok ? couponMsg.text : undefined}
            style={{ flex: 1 }}
          />
          <Button label="Apply coupon" variant="secondary" onPress={applyCoupon} loading={checking} disabled={!coupon.trim()} style={styles.applyBtn} />
        </View>
      </ScrollView>

      <View style={styles.footer}>
        {!!payError && <T v="small" color={colors.danger} style={{ marginBottom: 8 }}>{payError}</T>}
        <Button label={`Pay ₹${price}`} onPress={pay} loading={paying} />
        <T v="small" color={colors.inkSoft} style={{ marginTop: 8 }}>Paid through Razorpay: UPI, cards and netbanking.</T>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: GUTTER, paddingBottom: 24 },
  benefits: { marginTop: 24 },
  benefit: { flexDirection: 'row', gap: 12, alignItems: 'flex-start', padding: 16 },
  rule: { borderBottomWidth: 1, borderBottomColor: colors.mist },
  priceRow: { flexDirection: 'row', alignItems: 'baseline', gap: 12, marginTop: 32 },
  coupon: { flexDirection: 'row', gap: 10, marginTop: 28, alignItems: 'flex-start' },
  applyBtn: { marginTop: 26, height: 52 },
  footer: { paddingHorizontal: GUTTER, paddingTop: 12, paddingBottom: 16 },
  done: { flex: 1, paddingHorizontal: GUTTER, paddingTop: 72, paddingBottom: 16 },
});
