import { supabase } from './supabase';
import { Subject } from '../types';

const FUNCTIONS_URL = `${process.env.EXPO_PUBLIC_SUPABASE_URL}/functions/v1`;

/** An Edge Function said no. `code` is stable (e.g. "limit_day"); `message` is safe to show. */
export class FunctionError extends Error {
  constructor(readonly code: string, message: string, readonly status: number) {
    super(message);
  }
}

/** POSTs to an Edge Function as the signed-in user. Throws FunctionError on any non-2xx answer. */
export async function callFunction<T = any>(name: string, body: object): Promise<T> {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new FunctionError('unauthorized', 'Sign in again to continue.', 401);

  let res: Response;
  try {
    res = await fetch(`${FUNCTIONS_URL}/${name}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
      body: JSON.stringify(body),
    });
  } catch {
    throw new FunctionError('offline', "Couldn't reach the server. Check your connection, then try again.", 0);
  }
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new FunctionError(json.code || 'server_error', json.error || 'Something went wrong. Try again in a minute.', res.status);
  }
  return json as T;
}

/** Largest file the parse-timetable function accepts (it checks too). */
export const MAX_TIMETABLE_BYTES = 5 * 1024 * 1024;

/** Reads a timetable photo or PDF on the server. The scan balance, limits and the AI keys are all handled there. */
export async function parseTimetable(base64: string, mimeType: string, section: string): Promise<Subject[]> {
  const { subjects } = await callFunction<{ subjects: Subject[] }>('parse-timetable', { file: base64, mimeType, section });
  return Array.isArray(subjects) ? subjects : [];
}

/** Tells the payment functions this is a scan pack; old installs send nothing and buy Premium. */
const SCAN_PACK = 'scan_pack';

export interface CouponCheck {
  valid: boolean;
  error?: string;
  code?: string;
  discountPercent?: number;
  basePrice?: number;
  /** What the student will pay, in rupees */
  price?: number;
  /** 100% off: create-order adds the scans without payment */
  free?: boolean;
}

export const checkCoupon = (code: string, packId: number) =>
  callFunction<CouponCheck>('check-coupon', { code, product: SCAN_PACK, packId });

/** A pack on sale. Admins edit these; the server looks the price and size up again when someone pays. */
export interface ScanPack {
  id: number;
  scans: number;
  price: number;
}

/** Packs on sale, smallest first. Throws if they can't be loaded. */
export async function loadScanPacks(): Promise<ScanPack[]> {
  const { data, error } = await supabase.from('scan_packs').select('id, scans, price_inr').order('scans').order('price_inr');
  if (error) throw new Error(error.message);
  return (data || []).map((p) => ({ id: p.id, scans: p.scans, price: Number(p.price_inr) }));
}

/** ₹ amounts: whole rupees without decimals, otherwise two places */
export const rupees = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2));

export interface ScanOrder {
  /** Set when a 100% coupon added the scans without payment */
  unlocked?: boolean;
  scansAdded?: number;
  orderId?: string;
  amount?: number;
}

export const createScanOrder = (packId: number, couponCode?: string) =>
  callFunction<ScanOrder>('create-order', { product: SCAN_PACK, packId, couponCode });

export interface PaymentProof {
  razorpay_payment_id: string;
  razorpay_order_id: string;
  razorpay_signature: string;
}

/**
 * Confirms a finished payment so its scans are added. The money has already been taken, so a dropped
 * connection is retried; the server credits each order once however often this is sent.
 */
export async function confirmPayment(proof: PaymentProof): Promise<void> {
  for (let attempt = 0; ; attempt++) {
    try {
      await callFunction('verify-payment', proof);
      return;
    } catch (e) {
      if (attempt >= 2) throw e;
      await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
    }
  }
}
