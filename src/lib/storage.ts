import type { FriendId, Transaction } from '../types/finance';

const SESSION_TOKEN_KEY = 'hsabna_session_token_v1';
const SESSION_FRIEND_KEY = 'hsabna_session_friend_v1';
const CACHE_TX_KEY = 'hsabna_cached_transactions_v1';
const OUTBOX_KEY = 'hsabna_pending_outbox_v1';
const THEME_KEY = 'hsabna_theme_v1';
const SETTLEMENT_MODE_KEY = 'hsabna_settlement_mode_v1';
const PUSH_PREF_KEY = 'hsabna_push_enabled_v1';

export type PendingMutation =
  | { kind: 'upsert'; transaction: Transaction; queuedAt: string }
  | { kind: 'delete'; id: string; clientTxId: string; queuedAt: string };

function safeParseJson<T>(raw: string | null, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function loadStoredSession(): { token: string; friendId: FriendId } | null {
  if (typeof window === 'undefined') return null;
  const token = window.localStorage.getItem(SESSION_TOKEN_KEY);
  const friendId = window.localStorage.getItem(SESSION_FRIEND_KEY);
  if (
    token &&
    (friendId === 'oussama' || friendId === 'houssam' || friendId === 'hamza')
  ) {
    return { token, friendId };
  }
  return null;
}

export function saveStoredSession(token: string, friendId: FriendId): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(SESSION_TOKEN_KEY, token);
  window.localStorage.setItem(SESSION_FRIEND_KEY, friendId);
}

export function clearStoredSession(): void {
  if (typeof window === 'undefined') return;
  window.localStorage.removeItem(SESSION_TOKEN_KEY);
  window.localStorage.removeItem(SESSION_FRIEND_KEY);
}

export function loadCachedRemoteTransactions(): Transaction[] {
  if (typeof window === 'undefined') return [];
  return safeParseJson<Transaction[]>(window.localStorage.getItem(CACHE_TX_KEY), []);
}

export function saveCachedRemoteTransactions(transactions: Transaction[]): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(CACHE_TX_KEY, JSON.stringify(transactions));
}

export function loadPendingOutbox(): PendingMutation[] {
  if (typeof window === 'undefined') return [];
  return safeParseJson<PendingMutation[]>(window.localStorage.getItem(OUTBOX_KEY), []);
}

export function savePendingOutbox(outbox: PendingMutation[]): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(OUTBOX_KEY, JSON.stringify(outbox));
}

export function loadThemePreference(): 'dark' | 'light' {
  if (typeof window === 'undefined') return 'dark';
  const stored = window.localStorage.getItem(THEME_KEY);
  return stored === 'light' ? 'light' : 'dark';
}

export function saveThemePreference(theme: 'dark' | 'light'): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(THEME_KEY, theme);
}

export function loadSettlementMode(): 'direct' | 'simplified' {
  if (typeof window === 'undefined') return 'direct';
  const stored = window.localStorage.getItem(SETTLEMENT_MODE_KEY);
  return stored === 'simplified' ? 'simplified' : 'direct';
}

export function saveSettlementMode(mode: 'direct' | 'simplified'): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(SETTLEMENT_MODE_KEY, mode);
}

export function loadPushPreference(): boolean {
  if (typeof window === 'undefined') return false;
  return window.localStorage.getItem(PUSH_PREF_KEY) === 'true';
}

export function savePushPreference(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(PUSH_PREF_KEY, enabled ? 'true' : 'false');
}

export function generateClientTxId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `tx-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}
