export type FriendId = 'oussama' | 'houssam' | 'hamza';

export type TransactionType = 'shared' | 'paid_for' | 'loan' | 'repayment';

export type CategoryId =
  | 'coffee'
  | 'food'
  | 'taxi'
  | 'groceries'
  | 'entertainment'
  | 'loan'
  | 'other';

export interface FriendProfile {
  id: FriendId;
  nameAr: string;
  nameEn: string;
  initial: string;
  avatarBg: string;
  avatarText: string;
  accentRing: string;
}

export interface TransactionSplit {
  participantId: FriendId;
  shareCentimes: number;
}

export interface Transaction {
  id: string;
  clientTxId: string;
  type: TransactionType;
  amountCentimes: number;
  payerId: FriendId;
  category: CategoryId;
  description: string;
  notes?: string;
  occurredAt: string; // ISO timestamp
  createdBy: FriendId;
  createdAt: string; // ISO timestamp
  updatedAt?: string;
  splits: TransactionSplit[];
}

export interface SettlementTransfer {
  from: FriendId;
  to: FriendId;
  amountCentimes: number;
}

export interface FriendSummary {
  friendId: FriendId;
  totalPaidCentimes: number;
  totalPersonalExpenseCentimes: number;
  owedToOthersCentimes: number;
  owedByOthersCentimes: number;
  netBalanceCentimes: number;
}

export interface PairwiseTransactionItem {
  transaction: Transaction;
  /** Positive means `otherFriendId` owes `subjectFriendId`; negative means `subjectFriendId` owes `otherFriendId` */
  signedImpactCentimes: number;
}

export interface AuditLogEntry {
  id: string;
  transactionId: string | null;
  action: 'create' | 'update' | 'delete';
  actorId: FriendId;
  summaryAr: string;
  createdAt: string;
}

export interface AppNotification {
  id: string;
  recipientId: FriendId;
  actorId: FriendId;
  eventType: 'expense' | 'debt' | 'repayment' | 'edited' | 'deleted';
  messageAr: string;
  transactionId: string | null;
  isRead: boolean;
  createdAt: string;
}

export interface CategoryMeta {
  id: CategoryId;
  labelAr: string;
  emoji: string;
  color: string;
}

export const FRIENDS: readonly FriendProfile[] = [
  {
    id: 'oussama',
    nameAr: 'أسامة',
    nameEn: 'Oussama',
    initial: 'أ',
    avatarBg: 'bg-emerald-500/15 dark:bg-emerald-500/20',
    avatarText: 'text-emerald-700 dark:text-emerald-300',
    accentRing: 'ring-emerald-500/30',
  },
  {
    id: 'houssam',
    nameAr: 'حسام',
    nameEn: 'Houssam',
    initial: 'حس',
    avatarBg: 'bg-sky-500/15 dark:bg-sky-500/20',
    avatarText: 'text-sky-700 dark:text-sky-300',
    accentRing: 'ring-sky-500/30',
  },
  {
    id: 'hamza',
    nameAr: 'حمزة',
    nameEn: 'Hamza',
    initial: 'حم',
    avatarBg: 'bg-amber-500/15 dark:bg-amber-500/20',
    avatarText: 'text-amber-700 dark:text-amber-300',
    accentRing: 'ring-amber-500/30',
  },
] as const;

export const FRIEND_MAP: Record<FriendId, FriendProfile> = {
  oussama: FRIENDS[0],
  houssam: FRIENDS[1],
  hamza: FRIENDS[2],
};

export const CATEGORIES: readonly CategoryMeta[] = [
  { id: 'coffee', labelAr: 'قهوة', emoji: '☕', color: '#D97706' },
  { id: 'food', labelAr: 'ماكلة', emoji: '🍔', color: '#10B981' },
  { id: 'taxi', labelAr: 'طاكسي', emoji: '🚕', color: '#EAB308' },
  { id: 'groceries', labelAr: 'تقضية', emoji: '🛒', color: '#06B6D4' },
  { id: 'entertainment', labelAr: 'ترفيه', emoji: '🎮', color: '#8B5CF6' },
  { id: 'loan', labelAr: 'سلف', emoji: '💸', color: '#F43F5E' },
  { id: 'other', labelAr: 'أخرى', emoji: '📦', color: '#64748B' },
] as const;

export const CATEGORY_MAP: Record<CategoryId, CategoryMeta> = {
  coffee: CATEGORIES[0],
  food: CATEGORIES[1],
  taxi: CATEGORIES[2],
  groceries: CATEGORIES[3],
  entertainment: CATEGORIES[4],
  loan: CATEGORIES[5],
  other: CATEGORIES[6],
};

export const TRANSACTION_TYPE_LABELS: Record<TransactionType, string> = {
  shared: 'مصروف مشترك',
  paid_for: 'خلصت على شي واحد',
  loan: 'سلفت الفلوس',
  repayment: 'رجعت الفلوس',
};
