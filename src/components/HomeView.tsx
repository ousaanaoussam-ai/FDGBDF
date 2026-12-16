import {
  ArrowLeft,
  ArrowUpLeft,
  CheckCircle2,
  ChevronLeft,
  MessageCircle,
  Plus,
  Sparkles,
} from 'lucide-react';
import React from 'react';
import {
  formatDh,
  formatDirhamText,
  formatWhatsAppSettlement,
  type LedgerResult,
} from '../lib/finance';
import {
  CATEGORY_MAP,
  FRIENDS,
  FRIEND_MAP,
  TRANSACTION_TYPE_LABELS,
  type FriendId,
  type SettlementTransfer,
  type Transaction,
} from '../types/finance';
import { FriendAvatar } from './FriendAvatar';

interface HomeViewProps {
  ledger: LedgerResult;
  transactions: Transaction[];
  avatars: Partial<Record<FriendId, string>>;
  settlementMode: 'direct' | 'simplified';
  onChangeSettlementMode: (mode: 'direct' | 'simplified') => void;
  onSelectFriend: (friendId: FriendId) => void;
  onOpenAdd: () => void;
  onQuickSettle: (transfer: SettlementTransfer) => void;
  onViewAllHistory: () => void;
  onEditTransaction: (tx: Transaction) => void;
}

export const HomeView: React.FC<HomeViewProps> = ({
  ledger,
  transactions,
  avatars,
  settlementMode,
  onChangeSettlementMode,
  onSelectFriend,
  onOpenAdd,
  onQuickSettle,
  onViewAllHistory,
  onEditTransaction,
}) => {
  const activeSettlements =
    settlementMode === 'simplified'
      ? ledger.simplifiedSettlements
      : ledger.directSettlements;

  const recentTransactions = [...transactions]
    .sort((a, b) => new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime())
    .slice(0, 6);

  const handleShareWhatsApp = () => {
    const text = formatWhatsAppSettlement(
      activeSettlements,
      settlementMode === 'simplified'
    );
    const url = `https://wa.me/?text=${encodeURIComponent(text)}`;
    window.location.href = url;
  };

  return (
    <div className="space-y-6">
      {/* Section 1: Three Friends Cards */}
      <section aria-labelledby="friends-heading">
        <div className="flex items-center justify-between mb-3">
          <div>
            <h2
              id="friends-heading"
              className="text-base sm:text-lg font-bold text-slate-900 dark:text-white"
            >
              الأصدقاء والرصيد الصافي
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              ضغط على أي واحد باش تشوف التفاصيل الكاملة
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenAdd}
            className="hidden lg:inline-flex min-h-[44px] items-center gap-2 rounded-2xl bg-emerald-600 hover:bg-emerald-500 px-4 py-2.5 text-sm font-bold text-white transition-colors shadow-sm shadow-emerald-600/20 whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" />
            <span>إضافة عملية</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
          {FRIENDS.map((friend) => {
            const summary = ledger.summaries[friend.id];
            const net = summary.netBalanceCentimes;
            const isPositive = net > 0;
            const isNegative = net < 0;

            return (
              <button
                key={friend.id}
                type="button"
                onClick={() => onSelectFriend(friend.id)}
                className="group w-full text-right rounded-3xl bg-white dark:bg-[#131A22] border border-slate-200 dark:border-white/8 p-4 sm:p-5 transition-transform duration-150 active:scale-[0.99] hover:border-emerald-500/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <FriendAvatar
                      friendId={friend.id}
                      size="md"
                      avatarUrl={avatars[friend.id]}
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-base font-bold text-slate-900 dark:text-white truncate">
                          {friend.nameAr}
                        </span>
                      </div>
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        {isPositive
                          ? 'كيتسال للناس'
                          : isNegative
                            ? 'خاصو يخلص'
                            : 'الحساب صافي'}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <div className="text-left">
                      <span
                        dir="ltr"
                        className={`block text-lg font-extrabold tabular-nums ${
                          isPositive
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : isNegative
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {formatDh(net, { showSign: true })}
                      </span>
                      <span className="block text-[11px] text-slate-400 dark:text-slate-500">
                        الصافي
                      </span>
                    </div>
                    <ChevronLeft className="h-4 w-4 text-slate-400 group-hover:text-emerald-500 transition-colors" />
                  </div>
                </div>

                <div className="mt-4 pt-3.5 border-t border-slate-100 dark:border-white/8 grid grid-cols-2 gap-x-3 gap-y-2.5 text-right">
                  <div>
                    <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                      اللي خلص
                    </span>
                    <span
                      dir="ltr"
                      className="mt-0.5 block text-xs sm:text-sm font-bold tabular-nums text-slate-900 dark:text-slate-100 text-right"
                    >
                      {formatDh(summary.totalPaidCentimes)}
                    </span>
                  </div>
                  <div>
                    <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                      مصاريفه
                    </span>
                    <span
                      dir="ltr"
                      className="mt-0.5 block text-xs sm:text-sm font-bold tabular-nums text-slate-900 dark:text-slate-100 text-right"
                    >
                      {formatDh(summary.totalPersonalExpenseCentimes)}
                    </span>
                  </div>
                  <div>
                    <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                      كيتسال
                    </span>
                    <span
                      dir="ltr"
                      className={`mt-0.5 block text-xs sm:text-sm font-bold tabular-nums text-right ${
                        summary.owedByOthersCentimes > 0
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {formatDh(summary.owedByOthersCentimes)}
                    </span>
                  </div>
                  <div>
                    <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                      عليه
                    </span>
                    <span
                      dir="ltr"
                      className={`mt-0.5 block text-xs sm:text-sm font-bold tabular-nums text-right ${
                        summary.owedToOthersCentimes > 0
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {formatDh(summary.owedToOthersCentimes)}
                    </span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Main Content Split on Desktop: Settlement + Recent Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Section 2: Settlement Section ("شكون خاصو يخلص شكون؟") */}
        <section
          aria-labelledby="settlement-heading"
          className="lg:col-span-5 rounded-3xl bg-white dark:bg-[#131A22] border border-slate-200 dark:border-white/8 p-4 sm:p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2
                id="settlement-heading"
                className="text-base sm:text-lg font-bold text-slate-900 dark:text-white"
              >
                شكون خاصو يخلص شكون؟
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {settlementMode === 'direct'
                  ? 'الديون المباشرة مع خصم الديون المتبادلة'
                  : 'تسوية مبسطة بأقل عدد ممكن من التحويلات'}
              </p>
            </div>

            <button
              type="button"
              onClick={handleShareWhatsApp}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-emerald-500/12 hover:bg-emerald-500/20 px-3 py-2 text-xs font-bold text-emerald-700 dark:text-emerald-300 transition-colors whitespace-nowrap shrink-0"
            >
              <MessageCircle className="h-4 w-4" />
              <span>واتساب</span>
            </button>
          </div>

          {/* Settlement Mode Segmented Control */}
          <div className="mt-4 grid grid-cols-2 gap-1 rounded-2xl bg-slate-100 dark:bg-[#0B0F14] p-1">
            <button
              type="button"
              onClick={() => onChangeSettlementMode('direct')}
              className={`min-h-[40px] rounded-xl px-3 py-1.5 text-xs font-bold transition-colors whitespace-nowrap ${
                settlementMode === 'direct'
                  ? 'bg-white dark:bg-[#1B2430] text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              ديون مباشرة
            </button>
            <button
              type="button"
              onClick={() => onChangeSettlementMode('simplified')}
              className={`min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition-colors whitespace-nowrap ${
                settlementMode === 'simplified'
                  ? 'bg-white dark:bg-[#1B2430] text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Sparkles className="h-3.5 w-3.5 text-emerald-500" />
              <span>تسوية مبسطة</span>
            </button>
          </div>

          <div className="mt-4">
            {activeSettlements.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-8 text-center">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-500/10 text-emerald-500">
                  <CheckCircle2 className="h-6 w-6" />
                </div>
                <p className="mt-3 text-sm font-bold text-slate-800 dark:text-slate-100">
                  الحساب صافي بيناتنا ✅
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  حتى واحد ما كيتسال للآخر أي درهم دابا (0 DH).
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-slate-100 dark:divide-white/8">
                {activeSettlements.map((transfer) => {
                  const fromFriend = FRIEND_MAP[transfer.from];
                  const toFriend = FRIEND_MAP[transfer.to];
                  return (
                    <li
                      key={`${transfer.from}-${transfer.to}`}
                      className="py-3.5 first:pt-1 last:pb-1 flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <FriendAvatar
                          friendId={transfer.from}
                          size="sm"
                          avatarUrl={avatars[transfer.from]}
                        />
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 leading-snug">
                            <span className="font-bold text-rose-600 dark:text-rose-400">
                              {fromFriend.nameAr}
                            </span>{' '}
                            خاصو يرجع ل
                            <span className="font-bold text-emerald-600 dark:text-emerald-400">
                              {toFriend.nameAr}
                            </span>{' '}
                            <span className="font-extrabold text-slate-900 dark:text-white">
                              {formatDirhamText(transfer.amountCentimes)}
                            </span>
                          </p>
                          <p
                            dir="ltr"
                            className="mt-0.5 text-xs font-bold tabular-nums text-slate-500 dark:text-slate-400 text-right"
                          >
                            {formatDh(transfer.amountCentimes)}
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => onQuickSettle(transfer)}
                        className="inline-flex min-h-[44px] items-center gap-1 rounded-xl border border-emerald-500/30 bg-emerald-500/10 hover:bg-emerald-500/20 px-3 py-2 text-xs font-bold text-emerald-700 dark:text-emerald-300 transition-colors whitespace-nowrap shrink-0"
                      >
                        <span>تصفية</span>
                        <ArrowUpLeft className="h-3.5 w-3.5" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </section>

        {/* Section 3: Recent Transactions */}
        <section
          aria-labelledby="recent-heading"
          className="lg:col-span-7 rounded-3xl bg-white dark:bg-[#131A22] border border-slate-200 dark:border-white/8 p-4 sm:p-5"
        >
          <div className="flex items-center justify-between gap-3 mb-3">
            <div>
              <h2
                id="recent-heading"
                className="text-base sm:text-lg font-bold text-slate-900 dark:text-white"
              >
                آخر العمليات
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                أحدث المصاريف والتسليفات المسجلة
              </p>
            </div>
            {transactions.length > 0 && (
              <button
                type="button"
                onClick={onViewAllHistory}
                className="inline-flex min-h-[44px] items-center gap-1 text-xs font-bold text-emerald-600 dark:text-emerald-400 hover:underline whitespace-nowrap shrink-0"
              >
                <span>شوف كلشي ({transactions.length})</span>
                <ArrowLeft className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {recentTransactions.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-10 text-center">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-100 dark:bg-white/5 text-2xl">
                🧾
              </div>
              <p className="mt-3 text-sm font-bold text-slate-800 dark:text-slate-100">
                ما كاينة حتى عملية دابا
              </p>
              <p className="mt-1 max-w-xs text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                بدا بتسجيل أول قهوة، طاكسي، أو مصروف مشترك بيناتكم بالضغط على زر الإضافة.
              </p>
              <button
                type="button"
                onClick={onOpenAdd}
                className="mt-4 inline-flex min-h-[44px] items-center gap-2 rounded-2xl bg-emerald-600 hover:bg-emerald-500 px-5 py-2.5 text-xs font-bold text-white transition-colors"
              >
                <Plus className="h-4 w-4" />
                <span>سجل أول عملية</span>
              </button>
            </div>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-white/8">
              {recentTransactions.map((tx) => {
                const cat = CATEGORY_MAP[tx.category];
                const payer = FRIEND_MAP[tx.payerId];
                const isRepayment = tx.type === 'repayment';
                const dateStr = new Date(tx.occurredAt).toLocaleDateString('ar-MA', {
                  month: 'short',
                  day: 'numeric',
                });

                return (
                  <li key={tx.id}>
                    <button
                      type="button"
                      onClick={() => onEditTransaction(tx)}
                      className="w-full min-h-[64px] py-3 px-1 flex items-center justify-between gap-3 text-right hover:bg-slate-50 dark:hover:bg-white/[0.03] rounded-2xl transition-colors"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-slate-100 dark:bg-[#1B2430] text-lg">
                          {cat.emoji}
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                            {tx.description}
                          </p>
                          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 truncate">
                            <span>{TRANSACTION_TYPE_LABELS[tx.type]}</span>
                            <span aria-hidden="true"> · </span>
                            <span>خلص {payer.nameAr}</span>
                            <span aria-hidden="true"> · </span>
                            <span>{dateStr}</span>
                          </p>
                        </div>
                      </div>

                      <div className="text-left shrink-0">
                        <span
                          dir="ltr"
                          className={`block text-sm font-extrabold tabular-nums ${
                            isRepayment
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-slate-900 dark:text-white'
                          }`}
                        >
                          {formatDh(tx.amountCentimes)}
                        </span>
                        <span className="block text-[11px] text-slate-400 dark:text-slate-500">
                          {cat.labelAr}
                        </span>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
};
