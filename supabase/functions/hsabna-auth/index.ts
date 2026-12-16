import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-hsabna-token',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const VALID_FRIENDS = new Set(['oussama', 'houssam', 'hamza']);
const SESSION_DAYS = 30;
const MAX_FAILED_ATTEMPTS = 5;
const LOCK_MINUTES = 15;
const PBKDF2_ITERATIONS = 310000;

function jsonResponse(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function hexToBytes(hex: string): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(new ArrayBuffer(hex.length / 2));
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

async function sha256Hex(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  const hash = await crypto.subtle.digest('SHA-256', data);
  return bytesToHex(new Uint8Array(hash));
}

async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const derived = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );
  return `pbkdf2_sha256$${PBKDF2_ITERATIONS}$${bytesToHex(salt)}$${bytesToHex(new Uint8Array(derived))}`;
}

async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split('$');
  if (parts.length !== 4 || parts[0] !== 'pbkdf2_sha256') {
    return false;
  }
  const iterations = Number(parts[1]);
  const salt = hexToBytes(parts[2]);
  const expected = hexToBytes(parts[3]);

  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const derived = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt,
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );
  return constantTimeEqual(new Uint8Array(derived), expected);
}

function generateSessionToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return bytesToHex(bytes);
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !serviceRoleKey) {
    return jsonResponse({ error: 'Server configuration missing' }, 500);
  }

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  let payload: Record<string, unknown>;
  try {
    payload = (await req.json()) as Record<string, unknown>;
  } catch {
    return jsonResponse({ error: 'Invalid JSON payload' }, 400);
  }

  const action = String(payload.action ?? '');
  const clientIp = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'unknown';

  // Helper: Check and enforce rate limit
  async function checkRateLimit(rateKey: string): Promise<string | null> {
    const { data } = await admin
      .from('auth_rate_limits')
      .select('*')
      .eq('rate_key', rateKey)
      .maybeSingle();

    if (data?.locked_until) {
      const lockedUntil = new Date(data.locked_until).getTime();
      if (lockedUntil > Date.now()) {
        const mins = Math.ceil((lockedUntil - Date.now()) / 60000);
        return `حاولتي بزاف ديال المرات. تسنى ${mins} دقيقة وعاود جرب.`;
      }
    }
    return null;
  }

  async function recordFailure(rateKey: string): Promise<void> {
    const now = new Date();
    const { data } = await admin
      .from('auth_rate_limits')
      .select('*')
      .eq('rate_key', rateKey)
      .maybeSingle();

    const windowMs = LOCK_MINUTES * 60 * 1000;
    const isSameWindow =
      data?.window_started_at &&
      now.getTime() - new Date(data.window_started_at).getTime() < windowMs;

    const attempts = isSameWindow ? Number(data.failed_attempts) + 1 : 1;
    const lockedUntil =
      attempts >= MAX_FAILED_ATTEMPTS
        ? new Date(now.getTime() + windowMs).toISOString()
        : null;

    await admin.from('auth_rate_limits').upsert(
      {
        rate_key: rateKey,
        failed_attempts: attempts,
        window_started_at: isSameWindow ? data.window_started_at : now.toISOString(),
        locked_until: lockedUntil,
      },
      { onConflict: 'rate_key' }
    );
  }

  async function clearFailures(rateKey: string): Promise<void> {
    await admin.from('auth_rate_limits').delete().eq('rate_key', rateKey);
  }

  async function issueSession(friendId: string) {
    const token = generateSessionToken();
    const tokenHash = await sha256Hex(token);
    const expiresAt = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000).toISOString();

    const { error } = await admin.from('app_sessions').insert({
      friend_id: friendId,
      token_hash: tokenHash,
      expires_at: expiresAt,
    });
    if (error) {
      throw new Error('Failed to create session');
    }
    return { sessionToken: token, friendId, expiresAt };
  }

  async function resolveRequestSession() {
    const rawToken = req.headers.get('x-hsabna-token')?.trim() ?? '';
    if (rawToken.length < 16) return null;
    const tokenHash = await sha256Hex(rawToken);
    const { data } = await admin
      .from('app_sessions')
      .select('id, friend_id, expires_at, revoked_at')
      .eq('token_hash', tokenHash)
      .is('revoked_at', null)
      .gt('expires_at', new Date().toISOString())
      .maybeSingle();
    return data ?? null;
  }

  try {
    if (action === 'activate') {
      const friendId = String(payload.friendId ?? '');
      const activationCode = String(payload.activationCode ?? '').trim();
      const newPassword = String(payload.password ?? '');

      if (!VALID_FRIENDS.has(friendId)) {
        return jsonResponse({ error: 'مستخدم غير معروف' }, 400);
      }
      if (!activationCode) {
        return jsonResponse({ error: 'عافاك دخل كود التفعيل الخاص بك' }, 400);
      }
      if (newPassword.length < 6) {
        return jsonResponse({ error: 'كلمة السر خاصها تكون 6 أحرف أو أرقام على الأقل' }, 400);
      }

      const rateKey = `activate:${friendId}:${clientIp}`;
      const lockedMsg = await checkRateLimit(rateKey);
      if (lockedMsg) return jsonResponse({ error: lockedMsg }, 429);

      const { data: codeRow } = await admin
        .from('activation_codes')
        .select('code_hash, used_at')
        .eq('friend_id', friendId)
        .maybeSingle();

      if (!codeRow || codeRow.used_at) {
        await recordFailure(rateKey);
        return jsonResponse({ error: 'هاد الحساب مفعل دابا أو كود التفعيل مستعمل من قبل' }, 403);
      }

      const incomingHash = await sha256Hex(activationCode);
      if (!constantTimeEqual(hexToBytes(incomingHash), hexToBytes(codeRow.code_hash))) {
        await recordFailure(rateKey);
        return jsonResponse({ error: 'كود التفعيل غير صحيح' }, 401);
      }

      const pwHash = await hashPassword(newPassword);
      const nowIso = new Date().toISOString();

      await admin.from('member_credentials').upsert(
        { friend_id: friendId, password_hash: pwHash, updated_at: nowIso },
        { onConflict: 'friend_id' }
      );
      await admin
        .from('activation_codes')
        .update({ used_at: nowIso })
        .eq('friend_id', friendId);
      await admin
        .from('group_members')
        .update({ activated_at: nowIso, updated_at: nowIso })
        .eq('friend_id', friendId);

      await clearFailures(rateKey);
      const session = await issueSession(friendId);
      return jsonResponse(session, 200);
    }

    if (action === 'login') {
      const friendId = String(payload.friendId ?? '');
      const password = String(payload.password ?? '');

      if (!VALID_FRIENDS.has(friendId)) {
        return jsonResponse({ error: 'مستخدم غير معروف' }, 400);
      }
      if (!password) {
        return jsonResponse({ error: 'عافاك دخل كلمة السر' }, 400);
      }

      const rateKey = `login:${friendId}:${clientIp}`;
      const lockedMsg = await checkRateLimit(rateKey);
      if (lockedMsg) return jsonResponse({ error: lockedMsg }, 429);

      const { data: cred } = await admin
        .from('member_credentials')
        .select('password_hash')
        .eq('friend_id', friendId)
        .maybeSingle();

      if (!cred) {
        await recordFailure(rateKey);
        return jsonResponse(
          { error: 'الحساب باقي ما تفعلش. استعمل كود التفعيل لأول مرة لتحديد كلمة السر.' },
          401
        );
      }

      const ok = await verifyPassword(password, cred.password_hash);
      if (!ok) {
        await recordFailure(rateKey);
        return jsonResponse({ error: 'كلمة السر غير صحيحة' }, 401);
      }

      await clearFailures(rateKey);
      const session = await issueSession(friendId);
      return jsonResponse(session, 200);
    }

    if (action === 'session') {
      const session = await resolveRequestSession();
      if (!session) {
        return jsonResponse({ error: 'Session expired' }, 401);
      }
      return jsonResponse({ friendId: session.friend_id, expiresAt: session.expires_at }, 200);
    }

    if (action === 'change_password') {
      const session = await resolveRequestSession();
      if (!session) {
        return jsonResponse({ error: 'خاصك تسجل الدخول أولاً' }, 401);
      }

      const currentPassword = String(payload.currentPassword ?? '');
      const newPassword = String(payload.newPassword ?? '');

      if (newPassword.length < 6) {
        return jsonResponse({ error: 'كلمة السر الجديدة خاصها تكون 6 أحرف على الأقل' }, 400);
      }

      const { data: cred } = await admin
        .from('member_credentials')
        .select('password_hash')
        .eq('friend_id', session.friend_id)
        .maybeSingle();

      if (!cred || !(await verifyPassword(currentPassword, cred.password_hash))) {
        return jsonResponse({ error: 'كلمة السر الحالية غير صحيحة' }, 401);
      }

      const newHash = await hashPassword(newPassword);
      await admin
        .from('member_credentials')
        .update({ password_hash: newHash, updated_at: new Date().toISOString() })
        .eq('friend_id', session.friend_id);

      // Revoke older sessions and issue a fresh token
      await admin
        .from('app_sessions')
        .update({ revoked_at: new Date().toISOString() })
        .eq('friend_id', session.friend_id);

      const newSession = await issueSession(session.friend_id);
      return jsonResponse(newSession, 200);
    }

    if (action === 'logout') {
      const session = await resolveRequestSession();
      if (session) {
        await admin
          .from('app_sessions')
          .update({ revoked_at: new Date().toISOString() })
          .eq('id', session.id);
      }
      return jsonResponse({ ok: true }, 200);
    }

    return jsonResponse({ error: 'Unknown action' }, 400);
  } catch (err) {
    console.error('hsabna-auth error:', err);
    return jsonResponse({ error: 'وقع خطأ فالمعالجة، عاود المحاولة' }, 500);
  }
});
