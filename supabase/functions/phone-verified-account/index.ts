import { createClient } from 'npm:@supabase/supabase-js@2'
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors'
import { z } from 'npm:zod@3.25.76'
import { verifiedMobileFromIdToken } from '../_shared/firebasePhone.ts'
import {
  findValidSignupEmailTicket,
  isSyntheticAuthEmail,
  markSignupEmailTicketConsumed,
} from '../_shared/signupEmailTicket.ts'

function json(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }
  if (req.method !== 'POST') {
    return json(405, { error: 'Method not allowed' })
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? ''
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
  if (!supabaseUrl || !serviceKey) {
    return json(500, { error: 'Server is not configured for account creation.' })
  }

  const parsed = z.object({
    action: z.enum(['create_worker','create_partner','bind_mobile']), mobile: z.string().max(30),
    idToken: z.string().min(1).max(16000), email: z.string().max(320).optional(),
    password: z.string().max(72).optional(), fullName: z.string().max(160).optional(),
    emailOtpTicket: z.string().max(4000).optional(), assisted: z.boolean().optional(),
    contactEmail: z.string().email().max(320).optional(),
  }).strict().safeParse(await req.json().catch(() => null))
  if (!parsed.success) return json(400, { error: 'Invalid account request. Check the submitted details.' })
  const payload = parsed.data

  const action = String(payload.action || '').trim()
  if (!['create_worker', 'create_partner', 'bind_mobile'].includes(action)) {
    return json(400, { error: 'Unknown action.' })
  }

  try {
    const mobile = await verifiedMobileFromIdToken(String(payload.idToken ?? ''), String(payload.mobile ?? ''))
    const admin = createClient(supabaseUrl, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    })

    if (action === 'bind_mobile') {
      const authHeader = req.headers.get('Authorization') || ''
      const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : ''
      if (!token) return json(401, { error: 'Not authenticated' })

      const {
        data: { user },
        error: userErr,
      } = await admin.auth.getUser(token)
      if (userErr || !user) return json(401, { error: 'Not authenticated' })

      const { data: mobileTaken, error: mobileTakenErr } = await admin.rpc('signup_mobile_taken', {
        p_phone: mobile,
        p_except_user_id: user.id,
      })
      if (mobileTakenErr) throw new Error(mobileTakenErr.message)
      if (mobileTaken) {
        return json(409, { error: 'mobile already registered' })
      }

      const { error: updErr } = await admin
        .from('profiles')
        .update({ phone: mobile, mobile_verified: true, updated_at: new Date().toISOString() })
        .eq('id', user.id)
      if (updErr) throw new Error(updErr.message)

      await admin
        .from('partner_profiles')
        .update({ mobile_verified: true })
        .eq('user_id', user.id)

      try {
        await admin.auth.admin.updateUserById(user.id, {
          user_metadata: {
            ...(user.user_metadata || {}),
            phone: mobile,
            mobile_verified: true,
          },
        })
      } catch {
        /* non-fatal */
      }

      return json(200, { user_id: user.id, mobile })
    }

    const email = String(payload.email || '').trim().toLowerCase()
    const password = String(payload.password || '')
    const fullName = String(payload.fullName || '').trim()
    let emailTicketId: string | null = null
    if (action === 'create_worker' && !isSyntheticAuthEmail(email)) {
      emailTicketId = await findValidSignupEmailTicket(
        admin,
        email,
        String(payload.emailOtpTicket || ''),
      )
      if (!emailTicketId) {
        return json(400, { error: 'Verify your email with the OTP we sent, then try again.' })
      }
    }
    let partnerUserId: string | null = null
    if (action === 'create_worker' && payload.assisted) {
      const token = (req.headers.get('Authorization') || '').replace(/^Bearer /i,'')
      const { data, error } = await admin.auth.getUser(token)
      if (error || !data.user) return json(401, { error: 'Partner sign-in is required.' })
      partnerUserId = data.user.id
    }
    const args = { p_email: email, p_password: password, p_full_name: fullName, p_phone: mobile }
    const { data: userId, error } = partnerUserId
      ? await admin.rpc('create_partner_phone_verified_worker', { ...args, p_partner_user_id: partnerUserId, p_contact_email: payload.contactEmail || null })
      : await admin.rpc(action === 'create_partner' ? 'create_phone_verified_partner_account' : 'create_phone_verified_worker_account', args)
    if (error) {
      const msg = error.message || 'Could not create account.'
      if (/email already registered/i.test(msg)) {
        return json(409, { error: 'email already registered' })
      }
      if (/mobile already registered/i.test(msg)) {
        return json(409, { error: 'mobile already registered' })
      }
      if (/already registered|already exists|duplicate/i.test(msg)) {
        return json(409, { error: 'already registered' })
      }
      return json(400, { error: msg })
    }
    if (!userId) return json(500, { error: 'Could not create account. Please try again.' })
    if (emailTicketId) {
      await markSignupEmailTicketConsumed(admin, emailTicketId)
    }

    return json(200, { user_id: userId, mobile })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Could not complete verification.'
    const status = /not authenticated/i.test(message) ? 401 : /already registered/i.test(message) ? 409 : 400
    return json(status, { error: message })
  }
})
