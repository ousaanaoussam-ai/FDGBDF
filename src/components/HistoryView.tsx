import { History, Lock, Pencil, RotateCcw, Search, Trash2 } from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { formatDh } from '../lib/finance';
import {
  CATEGORIES,
  CATEGORY_MAP,
  FRIENDS,
  FRIEND_MAP,
  TRANSACTION_TYPE_LABELS,
  type AuditLogEntry,
  type CategoryId,
  type FriendId,
  type Transaction,
} from '../types/finance';
import { FriendAvatar } from './FriendAvatar';

interface HistoryViewProps {
  activeActor: FriendId;
  avatars: Partial<Record<FriendId, string>>;
  transactions: Transaction[];
  auditLogs: AuditLogEntry[];
  onEditTransaction: (tx: Transaction) => void;
  onRequestDelete: (tx: Transaction) => void;
  onOpenAdd: () => void;
}

export const HistoryView: React.FC<HistoryViewProps> = ({
  activeActor,
  avatars,
  transactions,
  auditLogs,
  onEditTransaction,
  onRequestDelete,
  onOpenAdd,
}) => {
  const [subTab, setSubTab] = useState<'transactions' | 'audit'>('transactions');
  const [search, setSearch] = useState('');
  const [personFilter, setPersonFilter] = useState<'all' | FriendId>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | CategoryId>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const fromTs = dateFrom ? new Date(`${dateFrom}T00:00:00`).getTime() : null;
    const toTs = dateTo ? new Date(`${dateTo}T23:59:59.999`).getTime() : null;

    return [...transactions]
      .sort((a, b) => new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime())
      .filter((tx) => {
        if (personFilter !== 'all') {
          const involves =
            tx.payerId === personFilter ||
            tx.splits.some((s) => s.participantId === personFilter);
          if (!involves) return false;
        }

        if (categoryFilter !== 'all' && tx.category !== categoryFilter) {
          return false;
        }

        const ts = new Date(tx.occurredAt).getTime();
        if (fromTs !== null && ts < fromTs) return false;
        if (toTs !== null && ts > toTs) return false;

        if (q) {
          const catLabel = CATEGORY_MAP[tx.category].labelAr;
          const payerName = FRIEND_MAP[tx.payerId].nameAr;
          const typeLabel = TRANSACTION_TYPE_LABELS[tx.type];
          const haystack = `${tx.description} ${tx.notes ?? ''} ${catLabel} ${payerName} ${typeLabel}`.toLowerCase();
          if (!haystack.includes(q)) return false;
        }

        return true;
      });
  }, [transactions, search, personFilter, categoryFilter, dateFrom, dateTo]);

  const hasActiveFilters =
    search !== '' ||
    personFilter !== 'all' ||
    categoryFilter !== 'all' ||
    dateFrom !== '' ||
    dateTo !== '';

  const resetFilters = () => {
    setSearch('');
    setPersonFilter('all');
    setCategoryFilter('all');
    setDateFrom('');
    setDateTo('');
  };

  return (
    <div className="space-y-5">
      {/* Sub-navigation: Transactions vs Audit Log */}
      <div className="grid grid-cols-2 gap-1 rounded-2xl bg-white dark:bg-[#131A22] border border-slate-200 dark:border-white/8 p-1">
        <button
          type="button"
          onClick={() => setSubTab('transactions')}
          className={`min-h-[42px] rounded-xl px-3 py-2 text-xs font-bold transition-colors ${
            subTab === 'transactions'
              ? 'bg-emerald-600 text-white shadow-sm'
              : 'text-slate-600 dark:text-slate-300'
          }`}
        >
          سجل العمليات ({filtered.length})
        </button>
        <button
          type="button"
          onClick={() => setSubTab('audit')}
          className={`min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold transition-colors ${
            subTab === 'audit'
              ? 'bg-emerald-600 text-white shadow-sm'
              : 'text-slate-600 dark:text-slate-300'
          }`}
        >
          <History className="h-3.5 w-3.5" />
          <span>سجل التعديلات ({auditLogs.length})</span>
        </button>
      </div>

      {subTab === 'audit' ? (
        <section className="rounded-3xl bg-white dark:bg-[#131A22] border border-slate-200 dark:border-white/8 p-4 sm:p-5">
          <div className="mb-3">
            <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white">
              سجل التعديلات والرقابة
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              كل إضافة أو تعديل أو مسح كيتسجل هنا أوتوماتيكياً بالسمية والتوقيت
            </p>
          </div>

          {auditLogs.length === 0 ? (
            <p className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
              ما كاين حتى سجل تعديلات دابا.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-white/8">
              {auditLogs.map((entry) => {
                const actor = FRIEND_MAP[entry.actorId];
                const timeStr = new Date(entry.createdAt).toLocaleString('ar-MA', {
                  month: 'short',
                  day: 'numeric',
                  hour: '2-digit',
                  minute: '2-digit',
                });
                const actionLabel =
                  entry.action === 'create'
                    ? 'إضافة'
                    : entry.action === 'update'
                      ? 'تعديل'
                      : 'مسح';

                return (
                  <li key={entry.id} className="py-3.5 first:pt-1 last:pb-1 flex items-start gap-3">
                    <FriendAvatar
                      friendId={entry.actorId}
                      size="sm"
                      avatarUrl={avatars[entry.actorId]}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100 leading-snug">
                        {entry.summaryAr}
                      </p>
                      <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                        <span>{actor.nameAr}</span>
                        <span aria-hidden="true"> · </span>
                        <span>{actionLabel}</span>
                        <span aria-hidden="true"> · </span>
                        <span>{timeStr}</span>
                      </p>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      ) : (
        <>
          <section className="rounded-3xl bg-white dark:bg-[#131A22] border border-slate-200 dark:border-white/8 p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white">
                  سجل العمليات الكامل
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  تصفية حسب الشخص، الفئة، أو التاريخ ({filtered.length} عملية)
                </p>
              </div>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 dark:border-white/10 px-3 py-1.5 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/5"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>مسح الفلتر</span>
                </button>
              )}
            </div>

            {/* Search Box */}
            <div className="relative">
              <Search className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="قلب بالوصف، الملاحظة، أو السمية..."
                className="w-full min-h-[46px] rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0B0F14] pr-10 pl-4 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none"
              />
            </div>

            {/* Person Filter Buttons */}
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setPersonFilter('all')}
                className={`min-h-[40px] rounded-xl px-3.5 py-1.5 text-xs font-bold transition-colors ${
                  personFilter === 'all'
                    ? 'bg-emerald-600 text-white'
                    : 'bg-slate-100 dark:bg-[#0B0F14] text-slate-600 dark:text-slate-300'
                }`}
              >
                الكل
              </button>
              {FRIENDS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setPersonFilter(f.id)}
                  className={`min-h-[40px] rounded-xl px-3.5 py-1.5 text-xs font-bold transition-colors ${
                    personFilter === f.id
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-100 dark:bg-[#0B0F14] text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {f.nameAr}
                </button>
              ))}
            </div>

            {/* Category & Date Filters */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value as 'all' | CategoryId)}
                aria-label="تصفية حسب الفئة"
                className="min-h-[44px] rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0B0F14] px-3 text-xs font-bold text-slate-800 dark:text-slate-100 focus:border-emerald-500 focus:outline-none"
              >
                <option value="all">جميع الفئات</option>
                {CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.emoji} {c.labelAr}
                  </option>
                ))}
              </select>

              <input
                type="date"
                dir="ltr"
                aria-label="من تاريخ"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                className="min-h-[44px] rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0B0F14] px-3 text-xs font-semibold text-slate-800 dark:text-slate-100 focus:border-emerald-500 focus:outline-none"
              />

              <input
                type="date"
                dir="ltr"
                aria-label="إلى تاريخ"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                className="min-h-[44px] rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0B0F14] px-3 text-xs font-semibold text-slate-800 dark:text-slate-100 focus:border-emerald-500 focus:outline-none"
              />
            </div>
          </section>

          {/* Transactions List */}
          <section className="rounded-3xl bg-white dark:bg-[#131A22] border border-slate-200 dark:border-white/8 p-4 sm:p-5">
            {filtered.length === 0 ? (
              <div className="py-12 text-center">
                <p className="text-sm font-bold text-slate-800 dark:text-slate-100">
                  {transactions.length === 0
                    ? 'السجل خاوي دابا (0 عمليات)'
                    : 'ما لقيناش عمليات مطابقة للبحث'}
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  {transactions.length === 0
                    ? 'أي مصروف أو تسلاف غادي تسجلوه غيظهر هنا مباشرة.'
                    : 'جرب تبدل كلمات البحث أو تمسح الفلاتر.'}
                </p>
                {transactions.length === 0 && (
                  <button
                    type="button"
                    onClick={onOpenAdd}
                    className="mt-4 min-h-[44px] rounded-2xl bg-emerald-600 hover:bg-emerald-500 px-5 py-2 text-xs font-bold text-white transition-colors"
                  >
                    إضافة أول عملية
                  </button>
                )}
              </div>
            ) : (
              <ul className="divide-y divide-slate-100 dark:divide-white/8">
                {filtered.map((tx) => {
                  const cat = CATEGORY_MAP[tx.category];
                  const payer = FRIEND_MAP[tx.payerId];
                  const creator = FRIEND_MAP[tx.createdBy];
                  const canManage = tx.createdBy === activeActor;
                  const dateTimeStr = new Date(tx.occurredAt).toLocaleString('ar-MA', {
                    month: 'short',
                    day: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                  });
                  const splitText = tx.splits
                    .map((s) => `${FRIEND_MAP[s.participantId].nameAr} (${formatDh(s.shareCentimes)})`)
                    .join(' · ');

                  return (
                    <li key={tx.id} className="py-4 first:pt-1 last:pb-1">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-3 min-w-0">
                          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-slate-100 dark:bg-[#1B2430] text-lg">
                            {cat.emoji}
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-slate-900 dark:text-white break-words">
                              {tx.description}
                            </p>
                            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                              <span>{TRANSACTION_TYPE_LABELS[tx.type]}</span>
                              <span aria-hidden="true"> · </span>
                              <span>خلص {payer.nameAr}</span>
                              <span aria-hidden="true"> · </span>
                              <span>{dateTimeStr}</span>
                            </p>
                            <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                              {tx.type === 'shared'
                                ? `التقسيم: ${splitText}`
                                : tx.type === 'repayment'
                                  ? `استلم: ${splitText}`
                                  : `لفائدة: ${splitText}`}
                            </p>
                            {tx.notes && (
                              <p className="mt-1 text-[11px] text-slate-400 dark:text-slate-500">
                                ملاحظة: {tx.notes}
                              </p>
                            )}
                            <p className="mt-1 text-[11px] text-slate-400 dark:text-slate-500">
                              سجلها: {creator.nameAr}
                              {tx.updatedAt ? ' · معدلة' : ''}
                            </p>
                          </div>
                        </div>

                        <div className="flex flex-col items-end gap-1.5 shrink-0">
                          <span
                            dir="ltr"
                            className={`text-sm sm:text-base font-extrabold tabular-nums ${
                              tx.type === 'repayment'
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-slate-900 dark:text-white'
                            }`}
                          >
                            {formatDh(tx.amountCentimes)}
                          </span>

                          {canManage ? (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => onEditTransaction(tx)}
                                aria-label="تعديل العملية"
                                className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-white/5 hover:text-emerald-500 transition-colors"
                              >
                                <Pencil className="h-4 w-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onRequestDelete(tx)}
                                aria-label="مسح العملية"
                                className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-slate-500 hover:bg-rose-500/10 hover:text-rose-500 transition-colors"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                          ) : (
                            <span
                              title={`التعديل متاح فقط لـ ${creator.nameAr}`}
                              className="inline-flex min-h-[36px] items-center gap-1 text-[11px] text-slate-400 dark:text-slate-500"
                            >
                              <Lock className="h-3 w-3" />
                              <span>{creator.nameAr}</span>
                            </span>
                          )}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  );
};
