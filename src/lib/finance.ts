import {
  CATEGORIES,
  FRIENDS,
  FRIEND_MAP,
  type CategoryId,
  type FriendId,
  type FriendSummary,
  type PairwiseTransactionItem,
  type SettlementTransfer,
  type Transaction,
  type TransactionSplit,
  type TransactionType,
} from '../types/finance';

const FRIEND_IDS: FriendId[] = ['oussama', 'houssam', 'hamza'];

/**
 * Converts a DH amount (number or numeric string) into exact integer centimes.
 */
export function dhToCentimes(amount: number | string): number {
  if (typeof amount === 'string') {
    const normalized = amount.replace(',', '.').trim();
    if (!normalized) return 0;
    const parsed = Number(normalized);
    if (!Number.isFinite(parsed)) return 0;
    return Math.round(parsed * 100);
  }
  if (!Number.isFinite(amount)) return 0;
  return Math.round(amount * 100);
}

/**
 * Converts integer centimes to DH decimal number.
 */
export function centimesToDh(centimes: number): number {
  return centimes / 100;
}

/**
 * Formats integer centimes for Moroccan Darija UI with DH currency.
 */
export function formatDh(
  centimes: number,
  options?: { showSign?: boolean; alwaysDecimals?: boolean; includeCurrency?: boolean }
): string {
  const showSign = options?.showSign ?? false;
  const alwaysDecimals = options?.alwaysDecimals ?? false;
  const includeCurrency = options?.includeCurrency ?? true;

  const abs = Math.abs(Math.round(centimes));
  const whole = Math.floor(abs / 100);
  const rem = abs % 100;

  let numberStr = whole.toLocaleString('en-US');
  if (alwaysDecimals || rem !== 0) {
    numberStr = `${numberStr}.${rem.toString().padStart(2, '0')}`;
  }

  let sign = '';
  if (centimes < 0) {
    sign = '-';
  } else if (showSign && centimes > 0) {
    sign = '+';
  }

  return includeCurrency ? `${sign}${numberStr} DH` : `${sign}${numberStr}`;
}

export function formatDirhamText(centimes: number): string {
  const abs = Math.abs(Math.round(centimes));
  const whole = Math.floor(abs / 100);
  const rem = abs % 100;
  const numStr =
    rem === 0
      ? whole.toLocaleString('en-US')
      : `${whole.toLocaleString('en-US')}.${rem.toString().padStart(2, '0')}`;
  return `${numStr} درهم`;
}

/**
 * Divides total centimes equally across selected participants without losing a single centime.
 */
export function splitEquallyCentimes(
  totalCentimes: number,
  participantIds: FriendId[],
  payerId?: FriendId
): TransactionSplit[] {
  const unique = Array.from(new Set(participantIds));
  if (unique.length === 0) return [];
  const total = Math.max(0, Math.round(totalCentimes));
  const count = unique.length;
  const base = Math.floor(total / count);
  let remainder = total % count;

  const orderedForRemainder = [...unique].sort((a, b) => {
    if (payerId) {
      if (a === payerId && b !== payerId) return 1;
      if (b === payerId && a !== payerId) return -1;
    }
    return FRIEND_IDS.indexOf(a) - FRIEND_IDS.indexOf(b);
  });

  const shareMap = new Map<FriendId, number>();
  for (const id of unique) {
    shareMap.set(id, base);
  }
  for (const id of orderedForRemainder) {
    if (remainder <= 0) break;
    shareMap.set(id, (shareMap.get(id) ?? 0) + 1);
    remainder -= 1;
  }

  return unique.map((id) => ({
    participantId: id,
    shareCentimes: shareMap.get(id) ?? base,
  }));
}

export interface BuildTransactionSplitsInput {
  type: TransactionType;
  amountCentimes: number;
  payerId: FriendId;
  participantIds?: FriendId[];
  customShares?: Partial<Record<FriendId, number>>;
  beneficiaryId?: FriendId;
}

export function buildValidatedSplits(input: BuildTransactionSplitsInput): {
  splits: TransactionSplit[];
  error?: string;
} {
  const amount = Math.round(input.amountCentimes);
  if (!Number.isInteger(amount) || amount <= 0) {
    return { splits: [], error: 'عافاك دخل مبلغ صحيح أكبر من 0 DH' };
  }

  if (input.type === 'shared') {
    const participants = Array.from(new Set(input.participantIds ?? []));
    if (participants.length === 0) {
      return { splits: [], error: 'خاصك تختار شخص واحد على الأقل فالمصروف المشترك' };
    }
    if (input.customShares) {
      const splits: TransactionSplit[] = participants.map((id) => ({
        participantId: id,
        shareCentimes: Math.max(0, Math.round(input.customShares?.[id] ?? 0)),
      }));
      const total = splits.reduce((acc, s) => acc + s.shareCentimes, 0);
      if (total !== amount) {
        return {
          splits: [],
          error: `مجموع الحصص (${formatDh(total)}) خاصو يساوي المبلغ الكامل (${formatDh(amount)})`,
        };
      }
      return { splits };
    }
    return {
      splits: splitEquallyCentimes(amount, participants, input.payerId),
    };
  }

  const beneficiary = input.beneficiaryId;
  if (!beneficiary) {
    return { splits: [], error: 'عافاك اختار الشخص المعني بالعملية' };
  }
  if (beneficiary === input.payerId) {
    return { splits: [], error: 'ما يمكنش يكون الدافع والمستفيد نفس الشخص فهاد النوع' };
  }
  return {
    splits: [{ participantId: beneficiary, shareCentimes: amount }],
  };
}

/**
 * Validates that a repayment does not exceed the current outstanding debt from payer to creditor.
 */
export function validateRepaymentAmount(
  transactions: readonly Transaction[],
  payerId: FriendId,
  creditorId: FriendId,
  amountCentimes: number,
  editingTxId?: string | null
): { valid: boolean; maxAllowedCentimes: number; error?: string } {
  const withoutEdited = editingTxId
    ? transactions.filter((t) => t.id !== editingTxId)
    : transactions;

  const ledger = computeLedger(withoutEdited);
  const owed = Math.max(0, ledger.pairwiseNetMatrix[payerId]?.[creditorId] ?? 0);

  if (owed <= 0) {
    return {
      valid: false,
      maxAllowedCentimes: 0,
      error: `${FRIEND_MAP[payerId].nameAr} ما عليه حتى دين لـ ${FRIEND_MAP[creditorId].nameAr} حالياً.`,
    };
  }

  if (amountCentimes > owed) {
    return {
      valid: false,
      maxAllowedCentimes: owed,
      error: `ما يمكنش ترجع كتر من الدين الحالي (${formatDirhamText(owed)}).`,
    };
  }

  return { valid: true, maxAllowedCentimes: owed };
}

export interface LedgerResult {
  summaries: Record<FriendId, FriendSummary>;
  /** Direct mutual-offset pairwise debts (default settlement mode) */
  directSettlements: SettlementTransfer[];
  /** Minimal-transfer simplified settlements */
  simplifiedSettlements: SettlementTransfer[];
  /** Signed pairwise net: matrix[a][b] > 0 means `a` owes `b` that amount in centimes */
  pairwiseNetMatrix: Record<FriendId, Record<FriendId, number>>;
}

function createZeroMatrix(): Record<FriendId, Record<FriendId, number>> {
  return {
    oussama: { oussama: 0, houssam: 0, hamza: 0 },
    houssam: { oussama: 0, houssam: 0, hamza: 0 },
    hamza: { oussama: 0, houssam: 0, hamza: 0 },
  };
}

/**
 * Core deterministic accounting engine.
 * Computes exact pairwise debts, automatic mutual debt offsetting,
 * friend balance summaries, and simplified minimal transfers in integer centimes.
 */
export function computeLedger(transactions: readonly Transaction[]): LedgerResult {
  const rawDebt = createZeroMatrix();
  const totalPaid: Record<FriendId, number> = { oussama: 0, houssam: 0, hamza: 0 };
  const totalPersonalExpense: Record<FriendId, number> = {
    oussama: 0,
    houssam: 0,
    hamza: 0,
  };

  for (const tx of transactions) {
    const amount = Math.round(tx.amountCentimes);
    if (amount <= 0) continue;

    if (tx.type === 'shared' || tx.type === 'paid_for') {
      totalPaid[tx.payerId] += amount;

      for (const split of tx.splits) {
        const share = Math.round(split.shareCentimes);
        if (share <= 0) continue;
        totalPersonalExpense[split.participantId] += share;

        if (split.participantId !== tx.payerId) {
          rawDebt[split.participantId][tx.payerId] += share;
        }
      }
    } else if (tx.type === 'loan') {
      for (const split of tx.splits) {
        const share = Math.round(split.shareCentimes);
        if (share <= 0) continue;
        if (split.participantId !== tx.payerId) {
          rawDebt[split.participantId][tx.payerId] += share;
        }
      }
    } else if (tx.type === 'repayment') {
      for (const split of tx.splits) {
        const share = Math.round(split.shareCentimes);
        if (share <= 0) continue;
        if (split.participantId !== tx.payerId) {
          rawDebt[split.participantId][tx.payerId] += share;
        }
      }
    }
  }

  // Offset mutual debts between every pair (i, j)
  const pairwiseNetMatrix = createZeroMatrix();
  const directSettlements: SettlementTransfer[] = [];

  for (let i = 0; i < FRIEND_IDS.length; i++) {
    for (let j = i + 1; j < FRIEND_IDS.length; j++) {
      const a = FRIEND_IDS[i];
      const b = FRIEND_IDS[j];
      const diff = rawDebt[a][b] - rawDebt[b][a];
      if (diff > 0) {
        pairwiseNetMatrix[a][b] = diff;
        pairwiseNetMatrix[b][a] = -diff;
        directSettlements.push({ from: a, to: b, amountCentimes: diff });
      } else if (diff < 0) {
        const abs = -diff;
        pairwiseNetMatrix[b][a] = abs;
        pairwiseNetMatrix[a][b] = -abs;
        directSettlements.push({ from: b, to: a, amountCentimes: abs });
      }
    }
  }

  directSettlements.sort((x, y) => y.amountCentimes - x.amountCentimes);

  const summaries = {} as Record<FriendId, FriendSummary>;
  for (const id of FRIEND_IDS) {
    let owedToOthersCentimes = 0;
    let owedByOthersCentimes = 0;

    for (const other of FRIEND_IDS) {
      if (other === id) continue;
      const val = pairwiseNetMatrix[id][other];
      if (val > 0) {
        owedToOthersCentimes += val;
      } else if (val < 0) {
        owedByOthersCentimes += -val;
      }
    }

    summaries[id] = {
      friendId: id,
      totalPaidCentimes: totalPaid[id],
      totalPersonalExpenseCentimes: totalPersonalExpense[id],
      owedToOthersCentimes,
      owedByOthersCentimes,
      netBalanceCentimes: owedByOthersCentimes - owedToOthersCentimes,
    };
  }

  const simplifiedSettlements = computeSimplifiedSettlements(summaries);

  return {
    summaries,
    directSettlements,
    simplifiedSettlements,
    pairwiseNetMatrix,
  };
}

/**
 * Minimizes the number of transfers to settle all net balances across the 3 friends.
 */
export function computeSimplifiedSettlements(
  summaries: Record<FriendId, FriendSummary>
): SettlementTransfer[] {
  const debtors: { id: FriendId; amount: number }[] = [];
  const creditors: { id: FriendId; amount: number }[] = [];

  for (const id of FRIEND_IDS) {
    const net = summaries[id].netBalanceCentimes;
    if (net < 0) {
      debtors.push({ id, amount: -net });
    } else if (net > 0) {
      creditors.push({ id, amount: net });
    }
  }

  debtors.sort((a, b) => b.amount - a.amount);
  creditors.sort((a, b) => b.amount - a.amount);

  const transfers: SettlementTransfer[] = [];
  let dIdx = 0;
  let cIdx = 0;

  while (dIdx < debtors.length && cIdx < creditors.length) {
    const debtor = debtors[dIdx];
    const creditor = creditors[cIdx];
    const transfer = Math.min(debtor.amount, creditor.amount);

    if (transfer > 0) {
      transfers.push({
        from: debtor.id,
        to: creditor.id,
        amountCentimes: transfer,
      });
    }

    debtor.amount -= transfer;
    creditor.amount -= transfer;

    if (debtor.amount === 0) dIdx++;
    if (creditor.amount === 0) cIdx++;
  }

  return transfers;
}

/**
 * Returns chronological (newest first) transactions that directly affect the balance between two friends.
 */
export function computePairwiseHistory(
  transactions: readonly Transaction[],
  subjectFriendId: FriendId,
  otherFriendId: FriendId
): PairwiseTransactionItem[] {
  const items: PairwiseTransactionItem[] = [];

  const sorted = [...transactions].sort(
    (a, b) => new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime()
  );

  for (const tx of sorted) {
    let signedImpact = 0;

    if (tx.type === 'shared' || tx.type === 'paid_for' || tx.type === 'loan') {
      if (tx.payerId === subjectFriendId) {
        const otherSplit = tx.splits.find((s) => s.participantId === otherFriendId);
        if (otherSplit && otherSplit.shareCentimes > 0) {
          signedImpact = otherSplit.shareCentimes;
        }
      } else if (tx.payerId === otherFriendId) {
        const subjectSplit = tx.splits.find((s) => s.participantId === subjectFriendId);
        if (subjectSplit && subjectSplit.shareCentimes > 0) {
          signedImpact = -subjectSplit.shareCentimes;
        }
      }
    } else if (tx.type === 'repayment') {
      if (tx.payerId === subjectFriendId) {
        const otherSplit = tx.splits.find((s) => s.participantId === otherFriendId);
        if (otherSplit && otherSplit.shareCentimes > 0) {
          signedImpact = otherSplit.shareCentimes;
        }
      } else if (tx.payerId === otherFriendId) {
        const subjectSplit = tx.splits.find((s) => s.participantId === subjectFriendId);
        if (subjectSplit && subjectSplit.shareCentimes > 0) {
          signedImpact = -subjectSplit.shareCentimes;
        }
      }
    }

    if (signedImpact !== 0) {
      items.push({ transaction: tx, signedImpactCentimes: signedImpact });
    }
  }

  return items;
}

export interface StatisticsBreakdown {
  totalExpenseCentimes: number;
  expenseCount: number;
  byCategory: {
    category: CategoryId;
    labelAr: string;
    emoji: string;
    color: string;
    amountCentimes: number;
    amountDh: number;
    percentage: number;
  }[];
  byPerson: {
    friendId: FriendId;
    nameAr: string;
    paidDh: number;
    personalDh: number;
    paidCentimes: number;
    personalCentimes: number;
  }[];
  weeklyTrend: { label: string; totalDh: number; totalCentimes: number }[];
  monthlyTrend: { label: string; totalDh: number; totalCentimes: number }[];
}

function getIsoWeekStart(date: Date): Date {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  const day = d.getDay();
  const diffToMonday = (day + 6) % 7;
  d.setDate(d.getDate() - diffToMonday);
  return d;
}

export function computeStatistics(
  transactions: readonly Transaction[],
  startDate?: string,
  endDate?: string
): StatisticsBreakdown {
  const startTs = startDate ? new Date(`${startDate}T00:00:00`).getTime() : null;
  const endTs = endDate ? new Date(`${endDate}T23:59:59.999`).getTime() : null;

  const expenseTxs = transactions.filter((tx) => {
    if (tx.type !== 'shared' && tx.type !== 'paid_for') return false;
    const ts = new Date(tx.occurredAt).getTime();
    if (startTs !== null && ts < startTs) return false;
    if (endTs !== null && ts > endTs) return false;
    return true;
  });

  let totalExpenseCentimes = 0;
  const catTotals = new Map<CategoryId, number>();
  const personPaid = new Map<FriendId, number>();
  const personPersonal = new Map<FriendId, number>();
  const weekTotals = new Map<string, number>();
  const monthTotals = new Map<string, number>();

  for (const cat of CATEGORIES) {
    catTotals.set(cat.id, 0);
  }
  for (const f of FRIENDS) {
    personPaid.set(f.id, 0);
    personPersonal.set(f.id, 0);
  }

  for (const tx of expenseTxs) {
    totalExpenseCentimes += tx.amountCentimes;
    catTotals.set(tx.category, (catTotals.get(tx.category) ?? 0) + tx.amountCentimes);
    personPaid.set(tx.payerId, (personPaid.get(tx.payerId) ?? 0) + tx.amountCentimes);
    for (const s of tx.splits) {
      personPersonal.set(
        s.participantId,
        (personPersonal.get(s.participantId) ?? 0) + s.shareCentimes
      );
    }

    const d = new Date(tx.occurredAt);
    const weekStart = getIsoWeekStart(d);
    const weekKey = `${weekStart.getFullYear()}-${String(weekStart.getMonth() + 1).padStart(
      2,
      '0'
    )}-${String(weekStart.getDate()).padStart(2, '0')}`;
    weekTotals.set(weekKey, (weekTotals.get(weekKey) ?? 0) + tx.amountCentimes);

    const monthKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    monthTotals.set(monthKey, (monthTotals.get(monthKey) ?? 0) + tx.amountCentimes);
  }

  const byCategory = CATEGORIES.map((cat) => {
    const amountCentimes = catTotals.get(cat.id) ?? 0;
    return {
      category: cat.id,
      labelAr: cat.labelAr,
      emoji: cat.emoji,
      color: cat.color,
      amountCentimes,
      amountDh: centimesToDh(amountCentimes),
      percentage:
        totalExpenseCentimes > 0
          ? Math.round((amountCentimes / totalExpenseCentimes) * 100)
          : 0,
    };
  })
    .filter((item) => item.amountCentimes > 0)
    .sort((a, b) => b.amountCentimes - a.amountCentimes);

  const byPerson = FRIENDS.map((f) => {
    const paidCentimes = personPaid.get(f.id) ?? 0;
    const personalCentimes = personPersonal.get(f.id) ?? 0;
    return {
      friendId: f.id,
      nameAr: f.nameAr,
      paidCentimes,
      personalCentimes,
      paidDh: centimesToDh(paidCentimes),
      personalDh: centimesToDh(personalCentimes),
    };
  });

  const weeklyTrend = Array.from(weekTotals.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .slice(-8)
    .map(([key, centimes]) => {
      const [, m, day] = key.split('-');
      return {
        label: `${day}/${m}`,
        totalCentimes: centimes,
        totalDh: centimesToDh(centimes),
      };
    });

  const arabicMonths = [
    'يناير',
    'فبراير',
    'مارس',
    'أبريل',
    'ماي',
    'يونيو',
    'يوليوز',
    'غشت',
    'شتنبر',
    'أكتوبر',
    'نونبر',
    'دجنبر',
  ];

  const monthlyTrend = Array.from(monthTotals.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .slice(-6)
    .map(([key, centimes]) => {
      const [y, m] = key.split('-');
      const monthName = arabicMonths[Number(m) - 1] ?? m;
      return {
        label: `${monthName} ${y.slice(2)}`,
        totalCentimes: centimes,
        totalDh: centimesToDh(centimes),
      };
    });

  return {
    totalExpenseCentimes,
    expenseCount: expenseTxs.length,
    byCategory,
    byPerson,
    weeklyTrend,
    monthlyTrend,
  };
}

/**
 * Formats settlement summary in Moroccan Darija for WhatsApp sharing.
 */
export function formatWhatsAppSettlement(
  settlements: readonly SettlementTransfer[],
  isSimplified: boolean
): string {
  const title = isSimplified
    ? '📊 *حسابنا — تسوية الديون (مبسطة)*'
    : '📊 *حسابنا — شكون خاصو يخلص شكون؟*';

  if (settlements.length === 0) {
    return `${title}\n\nالحساب صافي بيناتنا ✅`;
  }

  const lines = settlements.map((s) => {
    const fromName = FRIEND_MAP[s.from].nameAr;
    const toName = FRIEND_MAP[s.to].nameAr;
    return `• ${fromName} خاصو يرجع ل${toName} *${formatDirhamText(s.amountCentimes)}*`;
  });

  return `${title}\n\n${lines.join('\n')}`;
}

/**
 * Generates an RFC-4180 compliant CSV string (with UTF-8 BOM for Arabic Excel compatibility).
 */
export function exportTransactionsToCsv(transactions: readonly Transaction[]): string {
  const headers = [
    'التاريخ',
    'النوع',
    'الوصف',
    'الفئة',
    'المبلغ (DH)',
    'اللي خلص',
    'المشاركون / المستفيد',
    'سجلها',
    'ملاحظات',
  ];

  const escape = (val: string) => `"${val.replace(/"/g, '""')}"`;

  const typeMap: Record<TransactionType, string> = {
    shared: 'مصروف مشترك',
    paid_for: 'خلصت على شي واحد',
    loan: 'سلفت الفلوس',
    repayment: 'رجعت الفلوس',
  };

  const rows = [...transactions]
    .sort((a, b) => new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime())
    .map((tx) => {
      const participantsStr = tx.splits
        .map((s) => `${FRIEND_MAP[s.participantId].nameAr} (${formatDh(s.shareCentimes)})`)
        .join(' | ');
      return [
        escape(new Date(tx.occurredAt).toLocaleString('ar-MA')),
        escape(typeMap[tx.type]),
        escape(tx.description),
        escape(tx.category),
        escape(centimesToDh(tx.amountCentimes).toFixed(2)),
        escape(FRIEND_MAP[tx.payerId].nameAr),
        escape(participantsStr),
        escape(FRIEND_MAP[tx.createdBy].nameAr),
        escape(tx.notes ?? ''),
      ].join(',');
    });

  return `\uFEFF${[headers.map(escape).join(','), ...rows].join('\n')}`;
}
