import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Check } from 'lucide-react-native';
// @ts-ignore - no types shipped
import RazorpayCheckout from 'react-native-razorpay';
import { formatPremiumDate, selectHasPremium, useAppStore } from '../store';
import { supabase } from '../services/supabase';
import { checkCoupon } from '../services/functions';
import { colors, GUTTER } from '../theme';
import { Button, Field, Screen, showToast, Surface, T, TopBar } from '../ui';

const FUNCTIONS_URL = `${process.env.EXPO_PUBLIC_SUPABASE_URL}/functions/v1`;
const INVALID_COUPON = "That coupon isn't valid or has already been used.";
/** ₹ amounts: whole rupees without decimals, otherwise two places */
const rupees = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2));

const BENEFITS = [
  'Add your timetable from a photo or PDF instead of typing it',
  'Picks out your section from a timetable shared by several sections',
  'Add it again whenever your college changes the timetable',
];

export function PremiumScreen() {
  const navigation = useNavigation();
  const isPremium = useAppStore(selectHasPremium);
  const premiumUntil = useAppStore((s) => s.premiumUntil);
  const setPremium = useAppStore((s) => s.setPremium);

  const [basePrice, setBasePrice] = useState('25');
  const [price, setPrice] = useState('25');
  const [coupon, setCoupon] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<string | null>(null);
  const [couponMsg, setCouponMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [checking, setChecking] = useState(false);
  const [paying, setPaying] = useState(false);
  const [payError, setPayError] = useState<string | null>(null);
  const [justUnlocked, setJustUnlocked] = useState(false);

  useEffect(() => {
    supabase
      .from('app_settings')
      .select('value')
      .eq('key', 'premium_price')
      .maybeSingle()
      .then(({ data }) => {
        if (data?.value) {
          setBasePrice(data.value);
          setPrice(data.value);
        }
      });
  }, []);

  const callFunction = async (name: string, body: object, token: string) => {
    const res = await fetch(`${FUNCTIONS_URL}/${name}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
    });
    const json = await res.json();
    return { ok: res.ok, json };
  };

  const unlocked = (until?: string) => {
    setPremium(true, until ?? null);
    setJustUnlocked(true);
  };

  const pay = async () => {
    setPaying(true);
    setPayError(null);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) throw new Error('Sign in again to continue.');

      const order = await callFunction('create-order', { couponCode: appliedCoupon || undefined }, session.access_token);
      if (!order.ok) throw new Error(order.json.error || "Couldn't start the payment.");
      if (order.json.unlocked) return unlocked(order.json.premiumUntil);

      const result = await RazorpayCheckout.open({
        description: 'Attenzex Premium, one semester (5 months)',
        currency: 'INR',
        key: process.env.EXPO_PUBLIC_RAZORPAY_KEY_ID || '',
        amount: order.json.amount,
        name: 'Attenzex',
        order_id: order.json.orderId,
        prefill: { email: session.user.email || '' },
        theme: { color: colors.ink },
      });

      const verify = await callFunction(
        'verify-payment',
        {
          razorpay_payment_id: result.razorpay_payment_id,
          razorpay_order_id: result.razorpay_order_id,
          razorpay_signature: result.razorpay_signature,
        },
        session.access_token
      );
      if (!verify.ok || !verify.json.success) {
        const err: any = new Error(
          `Payment received but not confirmed yet. Don't pay again: write to support with payment ID ${result.razorpay_payment_id}.`
        );
        err.afterPayment = true;
        throw err;
      }
      unlocked(verify.json.premiumUntil);
    } catch (e: any) {
      // Razorpay rejects with { code, description } when the user closes checkout
      const msg = String(e?.description || e?.message || '');
      if (/cancel/i.test(msg)) return;
      setPayError(
        e?.afterPayment ? msg : "Payment didn't go through. You haven't been charged. Try again or use another method."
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
        // create-order re-checks the code and turns Premium on itself
        const { data: { session } } = await supabase.auth.getSession();
        if (!session) throw new Error('Sign in again to continue.');
        const res = await callFunction('create-order', { couponCode: code }, session.access_token);
        if (!res.ok || !res.json.unlocked) throw new Error(INVALID_COUPON);
        setCoupon('');
        unlocked(res.json.premiumUntil);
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

  if (justUnlocked) {
    return (
      <Screen edges={['top', 'left', 'right', 'bottom']}>
        <View style={styles.done} accessibilityLiveRegion="polite">
          <T v="heading" accessibilityRole="header">
            {premiumUntil ? `Premium is on until ${formatPremiumDate(premiumUntil)}.` : 'Premium is on.'}
          </T>
          <T v="body" color={colors.inkSoft} style={{ marginTop: 8 }}>
            Add your timetable from a photo or PDF any time from Profile.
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
        <T v="heading" accessibilityRole="header">Attenzex Premium</T>
        {isPremium ? (
          <T v="body" color={colors.inkSoft} style={{ marginTop: 6 }}>
            {premiumUntil ? `On until ${formatPremiumDate(premiumUntil)}. ` : ''}Add your timetable from a photo or PDF any time from Profile.
          </T>
        ) : (
          <>
            {!!premiumUntil && (
              <T v="body" color={colors.inkSoft} style={{ marginTop: 6 }}>
                Your Premium ended on {formatPremiumDate(premiumUntil)}. Renew it for the new semester.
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

            <View style={styles.priceRow} accessible accessibilityLabel={`${price} rupees for one semester, 5 months${price !== basePrice ? `, usually ${basePrice} rupees` : ''}`}>
              <T v="figure" tabular>₹{price}</T>
              {price !== basePrice && (
                <T v="title" tabular color={colors.inkSoft} style={{ textDecorationLine: 'line-through' }}>₹{basePrice}</T>
              )}
            </View>
            <T v="body" color={colors.inkSoft}>for one semester (5 months)</T>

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
          </>
        )}
      </ScrollView>

      {!isPremium && (
        <View style={styles.footer}>
          {!!payError && <T v="small" color={colors.danger} style={{ marginBottom: 8 }}>{payError}</T>}
          <Button label={`Pay ₹${price}`} onPress={pay} loading={paying} />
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
  priceRow: { flexDirection: 'row', alignItems: 'baseline', gap: 12, marginTop: 32 },
  coupon: { flexDirection: 'row', gap: 10, marginTop: 28, alignItems: 'flex-start' },
  applyBtn: { marginTop: 26, height: 52 },
  footer: { paddingHorizontal: GUTTER, paddingTop: 12, paddingBottom: 16 },
  done: { flex: 1, paddingHorizontal: GUTTER, paddingTop: 72, paddingBottom: 16 },
});
