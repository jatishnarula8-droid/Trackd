import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { grantPremium } from '../_shared/premium.ts'
import { amountInPaise, discountOf } from '../_shared/pricing.ts'
import { grantScans, priceKey, productOf, scansFor } from '../_shared/scans.ts'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    status,
  })

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? ''
    const supabaseServiceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    const razorpayKeyId = (Deno.env.get('RAZORPAY_KEY_ID') ?? '').trim()
    const razorpayKeySecret = (Deno.env.get('RAZORPAY_KEY_SECRET') ?? '').trim()

    if (!razorpayKeyId || !razorpayKeySecret) {
      console.error('RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET are not configured.')
      return json({ error: 'Payment service is not configured.' }, 500)
    }

    const supabase = createClient(supabaseUrl, supabaseServiceRoleKey)

    // The order is bound to the caller so verify-payment can reject replays from other accounts.
    const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
    const { data: { user }, error: userError } = await supabase.auth.getUser(token)
    if (userError || !user) {
      return json({ error: 'Unauthorized: Invalid token or session' }, 401)
    }

    // Read the product and optional couponCode from the request body
    let couponCode: string | undefined = undefined
    let product = productOf(undefined)
    try {
      const body = await req.json()
      product = productOf(body?.product)
      if (typeof body?.couponCode === 'string' && body.couponCode.trim()) {
        couponCode = body.couponCode.trim().toUpperCase()
      }
    } catch (_) {
      // Body may be empty, ignore
    }

    // 1. Fetch dynamic price from app_settings table
    const { data: priceData, error: priceError } = await supabase
      .from('app_settings')
      .select('value')
      .eq('key', priceKey(product))
      .single()

    if (priceError || !priceData) {
      throw new Error('Failed to retrieve the price setting.')
    }

    const baseAmountInInr = parseFloat(priceData.value)
    if (!Number.isFinite(baseAmountInInr) || baseAmountInInr < 0) {
      throw new Error('The price setting is invalid.')
    }

    let discountPercent = 0
    if (couponCode) {
      const { data: couponData, error: couponError } = await supabase
        .from('coupons')
        .select('discount_percent')
        .eq('code', couponCode)
        .maybeSingle()

      if (couponError || !couponData) {
        return json({ error: 'Invalid coupon code.' }, 400)
      }

      const { data: alreadyUsed } = await supabase
        .from('user_coupons')
        .select('coupon_code')
        .eq('user_id', user.id)
        .eq('coupon_code', couponCode)
        .maybeSingle()

      if (alreadyUsed) {
        return json({ error: 'You have already used this coupon code on this account.' }, 400)
      }

      discountPercent = discountOf(couponData.discount_percent)
    }

    // Same calculation check-coupon shows the student, including Razorpay's ₹1 minimum
    const amount = amountInPaise(baseAmountInInr, discountPercent)

    // 2. Fully discounted: no payment needed, unlock directly on the server.
    if (amount <= 0) {
      const premiumUntil = product === 'premium' ? await grantPremium(supabase, user.id, 'Code', new Date()) : undefined
      const scansAdded = await grantScans(supabase, user.id, scansFor(product), couponCode ? `coupon:${couponCode}` : 'free')

      if (couponCode) {
        const { error: redemptionError } = await supabase
          .from('user_coupons')
          .insert({ user_id: user.id, coupon_code: couponCode })
        if (redemptionError) {
          console.error('Failed to record coupon redemption in DB:', redemptionError)
        }
      }

      return json({ unlocked: true, premiumUntil, scansAdded })
    }

    // 3. Create Order in Razorpay via REST call
    const authHeader = 'Basic ' + btoa(`${razorpayKeyId}:${razorpayKeySecret}`)
    const response = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': authHeader
      },
      body: JSON.stringify({
        amount,
        currency: 'INR',
        receipt: `receipt_${Date.now()}`,
        notes: {
          user_id: user.id,
          coupon_code: couponCode ?? '',
          product,
        },
      })
    })

    const order = await response.json()
    if (!response.ok) {
      throw new Error(order.error?.description || 'Razorpay order creation failed.')
    }

    return json({ orderId: order.id, amount: order.amount })

  } catch (error: any) {
    console.error("Error creating order:", error)
    return json({ error: error.message }, 400)
  }
})
