import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { grantPremium } from '../_shared/premium.ts'
import { grantScans, productOf, scansOnOrder } from '../_shared/scans.ts'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    status,
  })

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = await req.json()
    const razorpayKeyId = (Deno.env.get('RAZORPAY_KEY_ID') ?? '').trim()
    const razorpayKeySecret = (Deno.env.get('RAZORPAY_KEY_SECRET') ?? '').trim()

    // Without a secret, an HMAC keyed with "" would be trivially forgeable.
    if (!razorpayKeySecret || !razorpayKeyId) {
      console.error("RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET are not set on the server!")
      return json({ success: false, error: 'Payment service is not configured.' }, 500)
    }

    if (
      typeof razorpay_order_id !== 'string' || !razorpay_order_id ||
      typeof razorpay_payment_id !== 'string' || !razorpay_payment_id ||
      typeof razorpay_signature !== 'string' || !razorpay_signature
    ) {
      return json({ success: false, error: 'Missing payment details.' }, 400)
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? ''
    const supabaseServiceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    const supabase = createClient(supabaseUrl, supabaseServiceRoleKey)

    // Get user from JWT
    const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
    const { data: { user }, error: userError } = await supabase.auth.getUser(token)
    if (userError || !user) {
      return json({ success: false, error: 'Unauthorized: Invalid token or session' }, 401)
    }

    // Verify Razorpay signature: HMAC_SHA256(order_id|payment_id, key_secret)
    const encoder = new TextEncoder()
    const key = await crypto.subtle.importKey(
      "raw",
      encoder.encode(razorpayKeySecret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"]
    )
    const signatureBuffer = await crypto.subtle.sign(
      "HMAC",
      key,
      encoder.encode(`${razorpay_order_id}|${razorpay_payment_id}`)
    )
    const computedSignature = Array.from(new Uint8Array(signatureBuffer))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("")

    if (!timingSafeEqual(computedSignature, razorpay_signature)) {
      console.error(`Signature verification failed for order ${razorpay_order_id}`)
      return json({ success: false, error: 'Signature mismatch' }, 400)
    }

    // A valid signature only proves *someone* paid for this order. Make sure the order was
    // created for this account, so one payment can't be replayed to unlock other accounts.
    const orderRes = await fetch(`https://api.razorpay.com/v1/orders/${encodeURIComponent(razorpay_order_id)}`, {
      headers: { 'Authorization': 'Basic ' + btoa(`${razorpayKeyId}:${razorpayKeySecret}`) },
    })
    const order = await orderRes.json()
    if (!orderRes.ok) {
      throw new Error(order?.error?.description || 'Could not fetch order from Razorpay.')
    }
    if (order?.notes?.user_id !== user.id) {
      console.error(`Order ${razorpay_order_id} does not belong to user ${user.id}`)
      return json({ success: false, error: 'This payment does not belong to your account.' }, 403)
    }

    // What was bought comes from the order we created, not from the app. The order id is the credit
    // reference, so sending the same payment again adds nothing.
    const product = productOf(order.notes.product)

    // Premium (old installs) runs one semester from when the order was created. Basing it on the order (not on
    // "now") means replaying this request with the same payment can't push the end date further.
    const orderCreatedAt = typeof order.created_at === 'number' ? new Date(order.created_at * 1000) : new Date()
    let premiumUntil: string | undefined
    let scansAdded: number
    try {
      if (product === 'premium') premiumUntil = await grantPremium(supabase, user.id, 'Paid', orderCreatedAt)
      scansAdded = await grantScans(supabase, user.id, scansOnOrder(order.notes), `order:${razorpay_order_id}`)
    } catch (e: any) {
      console.error("Failed to credit a verified payment:", e)
      throw new Error('Payment verified, but database update failed: ' + e.message)
    }

    // Record the coupon redemption from the server-side order notes (not client input).
    const couponCode = typeof order.notes.coupon_code === 'string' ? order.notes.coupon_code.trim().toUpperCase() : ''
    if (couponCode) {
      const { error: redemptionError } = await supabase
        .from('user_coupons')
        .insert({ user_id: user.id, coupon_code: couponCode })

      if (redemptionError) {
        console.error("Failed to record coupon redemption in DB:", redemptionError)
      }
    }

    console.log(`Credited ${scansAdded} scans (${product}) for user: ${user.id}`)
    return json({ success: true, premiumUntil, scansAdded })

  } catch (error: any) {
    console.error("Verification function error:", error)
    return json({ success: false, error: error.message }, 400)
  }
})
