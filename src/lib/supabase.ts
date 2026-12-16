import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type {
  AppNotification,
  AuditLogEntry,
  CategoryId,
  FriendId,
  Transaction,
  TransactionSplit,
  TransactionType,
} from '../types/finance';

const rawUrl = import.meta.env.VITE_SUPABASE_URL?.trim() ?? '';
const rawAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim() ?? '';

const isPlaceholderUrl =
  !rawUrl ||
  rawUrl.includes('your-project-id') ||
  rawUrl.startsWith('MY_');

const isPlaceholderKey =
  !rawAnonKey ||
  rawAnonKey.includes('your-supabase-anon-key') ||
  rawAnonKey.startsWith('MY_');

export const isSupabaseConfigured = Boolean(!isPlaceholderUrl && !isPlaceholderKey);

export function createHsabnaClient(sessionToken?: string | null): SupabaseClient | null {
  if (!isSupabaseConfigured) return null;
  return createClient(rawUrl, rawAnonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
    global: {
      headers: sessionToken ? { 'x-hsabna-token': sessionToken } : {},
    },
  });
}

let resolvedAuthSlug: string | null = null;

async function callAuthEdgeFunction(
  body: Record<string, unknown>,
  sessionToken?: string | null
): Promise<Record<string, unknown>> {
  if (!isSupabaseConfigured) {
    throw new Error('إعدادات Supabase غير متوفرة');
  }

  const slugs = resolvedAuthSlug
    ? [resolvedAuthSlug, ...['smooth-task', 'hsabna-auth'].filter((s) => s !== resolvedAuthSlug)]
    : ['smooth-task', 'hsabna-auth'];
  let lastError: Error | null = null;

  for (let i = 0; i < slugs.length; i++) {
    const slug = slugs[i];
    try {
      const res = await fetch(`${rawUrl}/functions/v1/${slug}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: rawAnonKey,
          Authorization: `Bearer ${rawAnonKey}`,
          ...(sessionToken ? { 'x-hsabna-token': sessionToken } : {}),
        },
        body: JSON.stringify(body),
      });

      if (res.status === 404 && i < slugs.length - 1) {
        continue;
      }

      resolvedAuthSlug = slug;

      let parsed: Record<string, unknown> = {};
      try {
        parsed = (await res.json()) as Record<string, unknown>;
      } catch {
        parsed = {};
      }

      if (!res.ok) {
        throw new Error(String(parsed.error ?? 'تعذر الاتصال بخدمة المصادقة'));
      }

      return parsed;
    } catch (err) {
      const isNetworkOrCors =
        err instanceof TypeError ||
        (err instanceof Error &&
          (err.message.includes('Failed to fetch') ||
            err.message.includes('NetworkError') ||
            err.message.includes('Load failed')));

      if (isNetworkOrCors && i < slugs.length - 1) {
        lastError =
          err instanceof Error ? err : new Error('تعذر الاتصال بخدمة المصادقة');
        continue;
      }
      throw err;
    }
  }

  throw lastError ?? new Error('تعذر الاتصال بخدمة المصادقة');
}

export async function authActivateAccount(
  friendId: FriendId,
  activationCode: string,
  password: string
): Promise<{ sessionToken: string; friendId: FriendId }> {
  const data = await callAuthEdgeFunction({
    action: 'activate',
    friendId,
    activationCode,
    password,
  });
  return {
    sessionToken: String(data.sessionToken),
    friendId: data.friendId as FriendId,
  };
}

export async function authLoginWithPassword(
  friendId: FriendId,
  password: string
): Promise<{ sessionToken: string; friendId: FriendId }> {
  const data = await callAuthEdgeFunction({
    action: 'login',
    friendId,
    password,
  });
  return {
    sessionToken: String(data.sessionToken),
    friendId: data.friendId as FriendId,
  };
}

export async function authVerifySession(
  sessionToken: string
): Promise<{ friendId: FriendId } | null> {
  try {
    const data = await callAuthEdgeFunction({ action: 'session' }, sessionToken);
    if (
      data.friendId === 'oussama' ||
      data.friendId === 'houssam' ||
      data.friendId === 'hamza'
    ) {
      return { friendId: data.friendId };
    }
    return null;
  } catch (err) {
    if (err instanceof Error && err.message === 'Session expired') {
      return null;
    }
    throw err;
  }
}

export async function authChangePassword(
  sessionToken: string,
  currentPassword: string,
  newPassword: string
): Promise<{ sessionToken: string; friendId: FriendId }> {
  const data = await callAuthEdgeFunction(
    {
      action: 'change_password',
      currentPassword,
      newPassword,
    },
    sessionToken
  );
  return {
    sessionToken: String(data.sessionToken),
    friendId: data.friendId as FriendId,
  };
}

export async function authLogout(sessionToken: string): Promise<void> {
  try {
    await callAuthEdgeFunction({ action: 'logout' }, sessionToken);
  } catch {
    // Best-effort server revoke
  }
}

interface DbSplitRow {
  participant_id: FriendId;
  share_centimes: number;
}

interface DbTransactionRow {
  id: string;
  client_tx_id: string;
  type: TransactionType;
  amount_centimes: number;
  payer_id: FriendId;
  category: CategoryId;
  description: string;
  notes: string | null;
  occurred_at: string;
  created_by: FriendId;
  created_at: string;
  updated_at: string | null;
  transaction_splits?: DbSplitRow[];
}

export function mapDbRowToTransaction(row: DbTransactionRow): Transaction {
  const splits: TransactionSplit[] = (row.transaction_splits ?? []).map((s) => ({
    participantId: s.participant_id,
    shareCentimes: s.share_centimes,
  }));

  return {
    id: row.id,
    clientTxId: row.client_tx_id,
    type: row.type,
    amountCentimes: row.amount_centimes,
    payerId: row.payer_id,
    category: row.category,
    description: row.description,
    notes: row.notes ?? undefined,
    occurredAt: row.occurred_at,
    createdBy: row.created_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at ?? undefined,
    splits,
  };
}

export async function fetchAllTransactions(client: SupabaseClient): Promise<Transaction[]> {
  const { data, error } = await client
    .from('transactions')
    .select(
      'id, client_tx_id, type, amount_centimes, payer_id, category, description, notes, occurred_at, created_by, created_at, updated_at, transaction_splits(participant_id, share_centimes)'
    )
    .order('occurred_at', { ascending: false });

  if (error) {
    throw new Error(error.message);
  }

  return ((data ?? []) as DbTransactionRow[]).map(mapDbRowToTransaction);
}

export async function upsertTransactionRemote(
  client: SupabaseClient,
  tx: Transaction
): Promise<string> {
  const isUuid =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      tx.id
    );

  const { data, error } = await client.rpc('upsert_transaction_with_splits', {
    p_id: isUuid ? tx.id : null,
    p_client_tx_id: tx.clientTxId,
    p_type: tx.type,
    p_amount_centimes: tx.amountCentimes,
    p_payer_id: tx.payerId,
    p_category: tx.category,
    p_description: tx.description,
    p_notes: tx.notes ?? null,
    p_occurred_at: tx.occurredAt,
    p_created_by: tx.createdBy,
    p_splits: tx.splits.map((s) => ({
      participant_id: s.participantId,
      share_centimes: s.shareCentimes,
    })),
  });

  if (error) {
    throw new Error(error.message);
  }

  return String(data);
}

export async function deleteTransactionRemote(
  client: SupabaseClient,
  txId: string
): Promise<void> {
  const { error } = await client.rpc('delete_transaction_with_audit', {
    p_tx_id: txId,
  });
  if (error) {
    throw new Error(error.message);
  }
}

export async function fetchMemberAvatars(
  client: SupabaseClient
): Promise<Partial<Record<FriendId, string>>> {
  const { data, error } = await client
    .from('group_members')
    .select('friend_id, avatar_url');
  if (error || !data) return {};
  const map: Partial<Record<FriendId, string>> = {};
  for (const row of data as { friend_id: FriendId; avatar_url: string | null }[]) {
    if (row.avatar_url) {
      map[row.friend_id] = row.avatar_url;
    }
  }
  return map;
}

export async function updateMyAvatarRemote(
  client: SupabaseClient,
  avatarUrl: string | null
): Promise<void> {
  const { error } = await client.rpc('update_my_avatar', {
    p_avatar_url: avatarUrl ?? '',
  });
  if (error) {
    throw new Error(error.message);
  }
}

export async function fetchAuditLogs(client: SupabaseClient): Promise<AuditLogEntry[]> {
  const { data, error } = await client
    .from('audit_logs')
    .select('id, transaction_id, action, actor_id, summary_ar, created_at')
    .order('created_at', { ascending: false })
    .limit(60);

  if (error) return [];
  return (data ?? []).map((row: Record<string, unknown>) => ({
    id: String(row.id),
    transactionId: row.transaction_id ? String(row.transaction_id) : null,
    action: row.action as AuditLogEntry['action'],
    actorId: row.actor_id as FriendId,
    summaryAr: String(row.summary_ar),
    createdAt: String(row.created_at),
  }));
}

export async function fetchNotifications(
  client: SupabaseClient
): Promise<AppNotification[]> {
  const { data, error } = await client
    .from('notifications')
    .select('id, recipient_id, actor_id, event_type, message_ar, transaction_id, is_read, created_at')
    .order('created_at', { ascending: false })
    .limit(40);

  if (error) return [];
  return (data ?? []).map((row: Record<string, unknown>) => ({
    id: String(row.id),
    recipientId: row.recipient_id as FriendId,
    actorId: row.actor_id as FriendId,
    eventType: row.event_type as AppNotification['eventType'],
    messageAr: String(row.message_ar),
    transactionId: row.transaction_id ? String(row.transaction_id) : null,
    isRead: Boolean(row.is_read),
    createdAt: String(row.created_at),
  }));
}

export async function markNotificationReadRemote(
  client: SupabaseClient,
  notificationId: string
): Promise<void> {
  await client
    .from('notifications')
    .update({ is_read: true })
    .eq('id', notificationId);
}

export async function markAllNotificationsReadRemote(
  client: SupabaseClient,
  recipientId: FriendId
): Promise<void> {
  await client
    .from('notifications')
    .update({ is_read: true })
    .eq('recipient_id', recipientId)
    .eq('is_read', false);
}
