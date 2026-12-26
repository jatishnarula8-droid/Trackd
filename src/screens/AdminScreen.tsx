import React, { useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Trash2 } from 'lucide-react-native';
import { supabase } from '../services/supabase';
import { checkIsAdmin } from '../services/admin';
import { SCANS_PER_PACK } from '../store';
import { colors, GUTTER, HIT } from '../theme';
import { Button, Field, Screen, Sheet, showToast, Skeleton, Surface, T, TopBar } from '../ui';

interface Coupon {
  id: string;
  code: string;
  discount_percent?: number | null;
  created_at: string;
}

export function AdminScreen() {
  const navigation = useNavigation();
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [loading, setLoading] = useState(true);
  const [code, setCode] = useState('');
  const [discount, setDiscount] = useState('100');
  const [adding, setAdding] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [price, setPrice] = useState('');
  const [savingPrice, setSavingPrice] = useState(false);

  const loadCoupons = async () => {
    setLoading(true);
    const { data, error } = await supabase.from('coupons').select('*').order('created_at', { ascending: false });
    if (error) Alert.alert("Couldn't load codes", error.message);
    setCoupons(data || []);
    setLoading(false);
  };

  useEffect(() => {
    // Profile only shows the way in to admins, but check here too in case of a stale screen or deep link
    checkIsAdmin().then((ok) => {
      if (!ok) navigation.goBack();
    });
    loadCoupons();
    supabase
      .from('app_settings')
      .select('value')
      .eq('key', 'scan_pack_price')
      .maybeSingle()
      .then(({ data }) => data?.value && setPrice(data.value));
  }, []);

  const savePrice = async () => {
    const p = price.trim();
    if (!p || isNaN(Number(p)) || Number(p) < 0) return Alert.alert('Enter a price in rupees');
    setSavingPrice(true);
    const { error } = await supabase.from('app_settings').upsert({ key: 'scan_pack_price', value: p });
    setSavingPrice(false);
    if (error) Alert.alert("Couldn't save the price", error.message);
    else showToast(`Price saved: ₹${p}`);
  };

  const addCoupon = async () => {
    const c = code.trim().toUpperCase();
    const pct = parseInt(discount, 10);
    if (!c) return Alert.alert('Enter a coupon code');
    if (isNaN(pct) || pct < 1 || pct > 100) return Alert.alert('Discount must be 1 to 100');
    setAdding(true);
    const { error } = await supabase.from('coupons').insert([{ code: c, is_used: false, discount_percent: pct }]);
    setAdding(false);
    if (error) return Alert.alert("Couldn't add the code", error.message);
    setCode('');
    setDiscount('100');
    setSheetOpen(false);
    showToast('Coupon added');
    loadCoupons();
  };

  const removeCoupon = (c: Coupon) =>
    Alert.alert(`Delete ${c.code}?`, 'People who already used it keep their scans.', [
      { text: 'Keep coupon', style: 'cancel' },
      {
        text: 'Delete coupon',
        style: 'destructive',
        onPress: async () => {
          const { error } = await supabase.from('coupons').delete().eq('id', c.id);
          if (error) Alert.alert("Couldn't delete the coupon", error.message);
          else {
            showToast('Coupon deleted');
            loadCoupons();
          }
        },
      },
    ]);

  return (
    <Screen>
      <TopBar title="Coupons and price" onBack={() => navigation.goBack()} />
      <ScrollView contentContainerStyle={{ paddingHorizontal: GUTTER, paddingBottom: 48 }} keyboardShouldPersistTaps="handled">
        <View style={styles.inline}>
          <Field label={`Scan pack price (₹ for ${SCANS_PER_PACK} scans)`} value={price} onChangeText={setPrice} keyboardType="decimal-pad" style={{ flex: 1 }} />
          <Button label="Save price" variant="secondary" onPress={savePrice} loading={savingPrice} style={styles.inlineBtn} />
        </View>

        <View style={styles.listHead}>
          <T v="title" style={{ flex: 1 }} accessibilityRole="header">Coupons</T>
          <Button label="New coupon" variant="secondary" onPress={() => setSheetOpen(true)} />
        </View>
        <Surface>
          {loading ? (
            [0, 1, 2].map((i) => (
              <View key={i} style={[styles.coupon, i < 2 && styles.rule]}>
                <View style={{ flex: 1, gap: 6 }}>
                  <Skeleton width="40%" height={16} />
                  <Skeleton width="60%" height={12} />
                </View>
              </View>
            ))
          ) : coupons.length === 0 ? (
            <T v="body" color={colors.inkSoft} style={{ padding: 16 }}>No coupons yet.</T>
          ) : (
            coupons.map((c, i) => (
              <View key={c.id} style={[styles.coupon, i < coupons.length - 1 && styles.rule]}>
                <View style={{ flex: 1 }}>
                  <T v="bodyStrong">{c.code}</T>
                  <T v="small" color={colors.inkSoft} tabular>
                    {c.discount_percent == null ? 'No discount set (0% off)' : `${c.discount_percent}% off`}, added {new Date(c.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
                  </T>
                </View>
                <Pressable onPress={() => removeCoupon(c)} accessibilityRole="button" accessibilityLabel={`Delete ${c.code}`} style={styles.del}>
                  <Trash2 color={colors.danger} size={20} strokeWidth={1.75} />
                </Pressable>
              </View>
            ))
          )}
        </Surface>
      </ScrollView>

      <Sheet visible={sheetOpen} title="New coupon" onClose={() => setSheetOpen(false)} footer={<Button label="Add coupon" onPress={addCoupon} loading={adding} />}>
        <Field label="Code" value={code} onChangeText={setCode} autoCapitalize="characters" autoCorrect={false} placeholder="FRESHERS50" />
        <Field
          label="Discount (%)"
          value={discount}
          onChangeText={setDiscount}
          keyboardType="number-pad"
          maxLength={3}
          hint={`100% gives ${SCANS_PER_PACK} scans without payment. Each account can use a coupon once.`}
        />
      </Sheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  inline: { flexDirection: 'row', gap: 10, marginTop: 8, alignItems: 'flex-start' },
  inlineBtn: { marginTop: 26, height: 52 },
  listHead: { flexDirection: 'row', alignItems: 'center', marginTop: 32, marginBottom: 12, marginLeft: 4 },
  coupon: { flexDirection: 'row', alignItems: 'center', paddingLeft: 16, paddingRight: 4, minHeight: 56, paddingVertical: 8, gap: 8 },
  rule: { borderBottomWidth: 1, borderBottomColor: colors.mist },
  del: { width: HIT, height: HIT, alignItems: 'center', justifyContent: 'center' },
});
