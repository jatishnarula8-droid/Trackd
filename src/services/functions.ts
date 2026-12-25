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

/** Reads a timetable photo or PDF on the server. Premium, limits and the AI keys are all handled there. */
export async function parseTimetable(base64: string, mimeType: string, section: string): Promise<Subject[]> {
  const { subjects } = await callFunction<{ subjects: Subject[] }>('parse-timetable', { file: base64, mimeType, section });
  return Array.isArray(subjects) ? subjects : [];
}

export interface CouponCheck {
  valid: boolean;
  error?: string;
  code?: string;
  discountPercent?: number;
  basePrice?: number;
  /** What the student will pay, in rupees */
  price?: number;
  /** 100% off: create-order turns Premium on without payment */
  free?: boolean;
}

export const checkCoupon = (code: string) => callFunction<CouponCheck>('check-coupon', { code });
