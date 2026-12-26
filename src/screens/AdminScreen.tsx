import React, { useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Trash2 } from 'lucide-react-native';
import { supabase } from '../services/supabase';
import { checkIsAdmin } from '../services/admin';
import { loadScanPacks, rupees, ScanPack } from '../services/functions';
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
  const [packs, setPacks] = useState<ScanPack[] | null>(null);
  const [packSheetOpen, setPackSheetOpen] = useState(false);
  /** null while adding a new pack */
  const [editingPack, setEditingPack] = useState<ScanPack | null>(null);
  const [packScans, setPackScans] = useState('');
  const [packPrice, setPackPrice] = useState('');
  const [savingPack, setSavingPack] = useState(false);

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
    loadPacks();
  }, []);

  const loadPacks = async () => {
    try {
      setPacks(await loadScanPacks());
    } catch (e: any) {
      setPacks((current) => current ?? []);
      Alert.alert("Couldn't load packs", e.message);
    }
  };

  const openPack = (p: ScanPack | null) => {
    setEditingPack(p);
    setPackScans(p ? String(p.scans) : '');
    setPackPrice(p ? rupees(p.price) : '');
    setPackSheetOpen(true);
  };

  const savePack = async () => {
    const scans = Number(packScans.trim());
    const price = Number(packPrice.trim());
    if (!Number.isInteger(scans) || scans < 1 || scans > 1000) return Alert.alert('Scans must be a whole number from 1 to 1000');
    if (!packPrice.trim() || !Number.isFinite(price) || price < 1 || price > 10000) return Alert.alert('Price must be from ₹1 to ₹10,000');
    setSavingPack(true);
    const row = { scans, price_inr: Math.round(price * 100) / 100 };
    // .select() so a write the database quietly ignores (not an admin, or already deleted) is noticed
    const { data, error } = editingPack
      ? await supabase.from('scan_packs').update(row).eq('id', editingPack.id).select('id')
      : await supabase.from('scan_packs').insert(row).select('id');
    setSavingPack(false);
    if (error || !data?.length) return Alert.alert("Couldn't save the pack", error?.message || 'It may have been deleted. Close this and try again.');
    setPackSheetOpen(false);
    showToast(editingPack ? 'Pack saved' : 'Pack added');
    loadPacks();
  };

  const removePack = (p: ScanPack) =>
    Alert.alert(`Delete ${p.scans} scans for ₹${rupees(p.price)}?`, 'Students can no longer buy it. Anyone who already did keeps their scans.', [
      { text: 'Keep pack', style: 'cancel' },
      {
        text: 'Delete pack',
        style: 'destructive',
        onPress: async () => {
          const { error } = await supabase.from('scan_packs').delete().eq('id', p.id);
          if (error) Alert.alert("Couldn't delete the pack", error.message);
          else {
            showToast('Pack deleted');
            loadPacks();
          }
        },
      },
    ]);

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
      <TopBar title="Packs and coupons" onBack={() => navigation.goBack()} />
      <ScrollView contentContainerStyle={{ paddingHorizontal: GUTTER, paddingBottom: 48 }} keyboardShouldPersistTaps="handled">
        <View style={[styles.listHead, { marginTop: 8 }]}>
          <T v="title" style={{ flex: 1 }} accessibilityRole="header">Scan packs</T>
          <Button label="New pack" variant="secondary" onPress={() => openPack(null)} />
        </View>
        <Surface>
          {packs === null ? (
            <View style={styles.coupon}><Skeleton width="50%" height={16} /></View>
          ) : packs.length === 0 ? (
            <T v="body" color={colors.inkSoft} style={{ padding: 16 }}>No packs. Students can't buy scans until you add one.</T>
          ) : (
            packs.map((p, i) => (
              <View key={p.id} style={[styles.coupon, i < packs.length - 1 && styles.rule]}>
                <Pressable onPress={() => openPack(p)} accessibilityRole="button" accessibilityLabel={`Edit ${p.scans} scans for ${rupees(p.price)} rupees`} style={styles.packText}>
                  <T v="bodyStrong" tabular>{p.scans} {p.scans === 1 ? 'scan' : 'scans'} for ₹{rupees(p.price)}</T>
                  <T v="small" color={colors.inkSoft} tabular>₹{(p.price / p.scans).toFixed(2)} a scan. Tap to edit.</T>
                </Pressable>
                <Pressable onPress={() => removePack(p)} accessibilityRole="button" accessibilityLabel={`Delete ${p.scans} scans for ${rupees(p.price)} rupees`} style={styles.del}>
                  <Trash2 color={colors.danger} size={20} strokeWidth={1.75} />
                </Pressable>
              </View>
            ))
          )}
        </Surface>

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

      <Sheet
        visible={packSheetOpen}
        title={editingPack ? 'Edit pack' : 'New pack'}
        onClose={() => setPackSheetOpen(false)}
        footer={<Button label={editingPack ? 'Save pack' : 'Add pack'} onPress={savePack} loading={savingPack} />}
      >
        <Field label="Number of scans" value={packScans} onChangeText={setPackScans} keyboardType="number-pad" maxLength={4} placeholder="5" />
        <Field label="Price (₹)" value={packPrice} onChangeText={setPackPrice} keyboardType="decimal-pad" maxLength={8} placeholder="19" />
      </Sheet>

      <Sheet visible={sheetOpen} title="New coupon" onClose={() => setSheetOpen(false)} footer={<Button label="Add coupon" onPress={addCoupon} loading={adding} />}>
        <Field label="Code" value={code} onChangeText={setCode} autoCapitalize="characters" autoCorrect={false} placeholder="FRESHERS50" />
        <Field
          label="Discount (%)"
          value={discount}
          onChangeText={setDiscount}
          keyboardType="number-pad"
          maxLength={3}
          hint="Works on every pack. 100% gives the chosen pack, even the largest, without payment. Each account can use a coupon once."
        />
      </Sheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  packText: { flex: 1, minHeight: HIT, justifyContent: 'center' },
  listHead: { flexDirection: 'row', alignItems: 'center', marginTop: 32, marginBottom: 12, marginLeft: 4 },
  coupon: { flexDirection: 'row', alignItems: 'center', paddingLeft: 16, paddingRight: 4, minHeight: 56, paddingVertical: 8, gap: 8 },
  rule: { borderBottomWidth: 1, borderBottomColor: colors.mist },
  del: { width: HIT, height: HIT, alignItems: 'center', justifyContent: 'center' },
});
