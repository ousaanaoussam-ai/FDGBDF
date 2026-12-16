import { ArrowRight, ArrowUpLeft, Camera, KeyRound, LogOut, Trash2 } from 'lucide-react';
import React, { useRef, useState } from 'react';
import {
  computePairwiseHistory,
  formatDh,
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

interface FriendProfileViewProps {
  friendId: FriendId;
  activeActor: FriendId;
  avatars: Partial<Record<FriendId, string>>;
  ledger: LedgerResult;
  transactions: Transaction[];
  onBack: () => void;
  onQuickRepay: (transfer: SettlementTransfer) => void;
  onEditTransaction: (tx: Transaction) => void;
  onUpdateAvatar: (avatarDataUrl: string | null) => Promise<void>;
  onChangePassword: (currentPassword: string, newPassword: string) => Promise<void>;
  onSignOut: () => Promise<void>;
}

async function resizeImageToDataUrl(file: File): Promise<string> {
  const imageUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Invalid image'));
      el.src = imageUrl;
    });

    const size = 180;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable');

    const minDim = Math.min(img.width, img.height);
    const sx = (img.width - minDim) / 2;
    const sy = (img.height - minDim) / 2;
    ctx.drawImage(img, sx, sy, minDim, minDim, 0, 0, size, size);
    return canvas.toDataURL('image/jpeg', 0.82);
  } finally {
    URL.revokeObjectURL(imageUrl);
  }
}

export const FriendProfileView: React.FC<FriendProfileViewProps> = ({
  friendId,
  activeActor,
  avatars,
  ledger,
  transactions,
  onBack,
  onQuickRepay,
  onEditTransaction,
  onUpdateAvatar,
  onChangePassword,
  onSignOut,
}) => {
  const friend = FRIEND_MAP[friendId];
  const summary = ledger.summaries[friendId];
  const otherFriends = FRIENDS.filter((f) => f.id !== friendId);
  const net = summary.netBalanceCentimes;
  const isOwnProfile = friendId === activeActor;

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [avatarBusy, setAvatarBusy] = useState(false);

  const [showPwForm, setShowPwForm] = useState(false);
  const [currentPw, setCurrentPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  const [pwError, setPwError] = useState<string | null>(null);
  const [pwSaving, setPwSaving] = useState(false);

  const allInvolvedTransactions = [...transactions]
    .filter(
      (tx) =>
        tx.payerId === friendId ||
        tx.splits.some((s) => s.participantId === friendId)
    )
    .sort((a, b) => new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime());

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setAvatarBusy(true);
    try {
      const dataUrl = await resizeImageToDataUrl(file);
      await onUpdateAvatar(dataUrl);
    } finally {
      setAvatarBusy(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwError(null);
    if (!currentPw || newPw.length < 6) {
      setPwError('كلمة السر الجديدة خاصها تكون 6 أحرف على الأقل.');
      return;
    }
    if (newPw !== confirmPw) {
      setPwError('كلمات السر ما متطابقينش.');
      return;
    }
    setPwSaving(true);
    try {
      await onChangePassword(currentPw, newPw);
      setCurrentPw('');
      setNewPw('');
      setConfirmPw('');
      setShowPwForm(false);
    } catch (err) {
      setPwError(err instanceof Error ? err.message : 'تعذر تغيير كلمة السر');
    } finally {
      setPwSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#131A22] px-3.5 py-2 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/5 transition-colors"
        >
          <ArrowRight className="h-4 w-4" />
          <span>رجوع للرئيسية</span>
        </button>

        {isOwnProfile && (
          <button
            type="button"
            onClick={() => void onSignOut()}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-2xl bg-rose-500/12 hover:bg-rose-500/20 px-3.5 py-2 text-xs font-bold text-rose-600 dark:text-rose-400 transition-colors"
          >
            <LogOut className="h-4 w-4" />
            <span>تسجيل الخروج</span>
          </button>
        )}
      </div>

      {/* Friend Header Summary Card */}
      <section className="rounded-3xl bg-white dark:bg-[#131A22] border border-slate-200 dark:border-white/8 p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <FriendAvatar
              friendId={friendId}
              size="lg"
              avatarUrl={avatars[friendId]}
            />
            <div>
              <h2 className="text-xl font-extrabold text-slate-900 dark:text-white">
                {friend.nameAr}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {net > 0
                  ? 'كيتسال فلوس عند الأصدقاء'
                  : net < 0
                    ? 'عليه ديون للأصدقاء'
                    : 'الحساب صافي بيناتنا ✅'}
              </p>
            </div>
          </div>

          <div className="text-left">
            <span className="block text-xs text-slate-500 dark:text-slate-400">
              الرصيد الصافي
            </span>
            <span
              dir="ltr"
              className={`text-2xl font-extrabold tabular-nums ${
                net > 0
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : net < 0
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-slate-700 dark:text-slate-200'
              }`}
            >
              {formatDh(net, { showSign: true })}
            </span>
          </div>
        </div>

        {/* Own Profile Controls: Change Profile Picture & Change Password */}
        {isOwnProfile && (
          <div className="mt-4 pt-4 border-t border-slate-100 dark:border-white/8 flex flex-wrap items-center gap-2.5">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={(e) => void handleFileChange(e)}
              className="hidden"
            />
            <button
              type="button"
              disabled={avatarBusy}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0B0F14] px-3.5 py-2 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/5"
            >
              <Camera className="h-4 w-4 text-emerald-500" />
              <span>{avatarBusy ? 'جاري التحميل...' : 'تغيير الصورة الشخصية'}</span>
            </button>

            {avatars[friendId] && (
              <button
                type="button"
                disabled={avatarBusy}
                onClick={() => void onUpdateAvatar(null)}
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-rose-500/25 px-3 py-2 text-xs font-bold text-rose-600 dark:text-rose-400 hover:bg-rose-500/10"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>حذف الصورة</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setShowPwForm((v) => !v)}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0B0F14] px-3.5 py-2 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/5"
            >
              <KeyRound className="h-4 w-4 text-emerald-500" />
              <span>تغيير كلمة السر</span>
            </button>
          </div>
        )}

        {isOwnProfile && showPwForm && (
          <form
            onSubmit={handlePasswordSubmit}
            className="mt-4 pt-4 border-t border-slate-100 dark:border-white/8 grid grid-cols-1 sm:grid-cols-3 gap-2.5"
          >
            <input
              type="password"
              dir="ltr"
              value={currentPw}
              onChange={(e) => setCurrentPw(e.target.value)}
              placeholder="كلمة السر الحالية"
              className="min-h-[44px] rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0B0F14] px-3 text-xs text-slate-900 dark:text-white"
            />
            <input
              type="password"
              dir="ltr"
              value={newPw}
              onChange={(e) => setNewPw(e.target.value)}
              placeholder="كلمة السر الجديدة (6+)"
              className="min-h-[44px] rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0B0F14] px-3 text-xs text-slate-900 dark:text-white"
            />
            <input
              type="password"
              dir="ltr"
              value={confirmPw}
              onChange={(e) => setConfirmPw(e.target.value)}
              placeholder="تأكيد كلمة السر"
              className="min-h-[44px] rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0B0F14] px-3 text-xs text-slate-900 dark:text-white"
            />
            {pwError && (
              <p className="sm:col-span-3 text-xs font-semibold text-rose-500">
                {pwError}
              </p>
            )}
            <div className="sm:col-span-3 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowPwForm(false)}
                className="min-h-[40px] rounded-xl border border-slate-200 dark:border-white/10 px-4 text-xs font-bold text-slate-600 dark:text-slate-300"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={pwSaving}
                className="min-h-[40px] rounded-xl bg-emerald-600 hover:bg-emerald-500 px-4 text-xs font-bold text-white"
              >
                {pwSaving ? 'جاري الحفظ...' : 'حفظ كلمة السر'}
              </button>
            </div>
          </form>
        )}

        <div className="mt-5 pt-5 border-t border-slate-100 dark:border-white/8 grid grid-cols-2 sm:grid-cols-4 gap-4">
          <div>
            <span className="block text-xs text-slate-500 dark:text-slate-400">
              المجموع اللي خلص
            </span>
            <span
              dir="ltr"
              className="mt-1 block text-base font-bold tabular-nums text-slate-900 dark:text-white"
            >
              {formatDh(summary.totalPaidCentimes)}
            </span>
          </div>
          <div>
            <span className="block text-xs text-slate-500 dark:text-slate-400">
              مصاريفه الشخصية
            </span>
            <span
              dir="ltr"
              className="mt-1 block text-base font-bold tabular-nums text-slate-900 dark:text-white"
            >
              {formatDh(summary.totalPersonalExpenseCentimes)}
            </span>
          </div>
          <div>
            <span className="block text-xs text-slate-500 dark:text-slate-400">
              الديون اللي عليه
            </span>
            <span
              dir="ltr"
              className="mt-1 block text-base font-bold tabular-nums text-rose-600 dark:text-rose-400"
            >
              {formatDh(summary.owedToOthersCentimes)}
            </span>
          </div>
          <div>
            <span className="block text-xs text-slate-500 dark:text-slate-400">
              الفلوس اللي كيتسال
            </span>
            <span
              dir="ltr"
              className="mt-1 block text-base font-bold tabular-nums text-emerald-600 dark:text-emerald-400"
            >
              {formatDh(summary.owedByOthersCentimes)}
            </span>
          </div>
        </div>
      </section>

      {/* Detailed Pairwise History with Each Friend */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {otherFriends.map((other) => {
          const balanceVal = ledger.pairwiseNetMatrix[friendId][other.id];
          const friendOwesOther = balanceVal > 0;
          const otherOwesFriend = balanceVal < 0;
          const absBalance = Math.abs(balanceVal);
          const history = computePairwiseHistory(transactions, friendId, other.id);

          return (
            <section
              key={other.id}
              className="rounded-3xl bg-white dark:bg-[#131A22] border border-slate-200 dark:border-white/8 p-4 sm:p-5"
            >
              <div className="flex items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-white/8">
                <div className="flex items-center gap-3">
                  <FriendAvatar
                    friendId={other.id}
                    size="sm"
                    avatarUrl={avatars[other.id]}
                  />
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      الحساب مع {other.nameAr}
                    </h3>
                    <p
                      className={`text-xs font-semibold mt-0.5 ${
                        friendOwesOther
                          ? 'text-rose-600 dark:text-rose-400'
                          : otherOwesFriend
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {friendOwesOther
                        ? `${friend.nameAr} خاصو يرجع ل${other.nameAr} ${formatDh(absBalance)}`
                        : otherOwesFriend
                          ? `${other.nameAr} خاصو يرجع ل${friend.nameAr} ${formatDh(absBalance)}`
                          : 'الحساب صافي بيناتهم (0 DH)'}
                    </p>
                  </div>
                </div>

                {absBalance > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      onQuickRepay({
                        from: friendOwesOther ? friendId : other.id,
                        to: friendOwesOther ? other.id : friendId,
                        amountCentimes: absBalance,
                      })
                    }
                    className="inline-flex min-h-[44px] items-center gap-1 rounded-xl bg-emerald-500/12 hover:bg-emerald-500/20 px-3 py-2 text-xs font-bold text-emerald-700 dark:text-emerald-300 transition-colors whitespace-nowrap shrink-0"
                  >
                    <span>رجعت الفلوس</span>
                    <ArrowUpLeft className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              {history.length === 0 ? (
                <p className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                  ما كايناش عمليات مباشرة بين {friend.nameAr} و{other.nameAr} دابا.
                </p>
              ) : (
                <ul className="divide-y divide-slate-100 dark:divide-white/8 mt-2">
                  {history.map(({ transaction: tx, signedImpactCentimes }) => {
                    const cat = CATEGORY_MAP[tx.category];
                    const dateStr = new Date(tx.occurredAt).toLocaleDateString('ar-MA', {
                      month: 'short',
                      day: 'numeric',
                    });

                    return (
                      <li key={tx.id}>
                        <button
                          type="button"
                          onClick={() => onEditTransaction(tx)}
                          className="w-full min-h-[56px] py-2.5 flex items-center justify-between gap-3 text-right hover:bg-slate-50 dark:hover:bg-white/[0.03] rounded-xl px-1 transition-colors"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span className="text-base shrink-0">{cat.emoji}</span>
                            <div className="min-w-0">
                              <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                                {tx.description}
                              </p>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                                {TRANSACTION_TYPE_LABELS[tx.type]} · {dateStr}
                              </p>
                            </div>
                          </div>

                          <span
                            dir="ltr"
                            className={`text-xs sm:text-sm font-extrabold tabular-nums shrink-0 ${
                              signedImpactCentimes > 0
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-rose-600 dark:text-rose-400'
                            }`}
                          >
                            {formatDh(signedImpactCentimes, { showSign: true })}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          );
        })}
      </div>

      {/* Individual Complete History */}
      <section className="rounded-3xl bg-white dark:bg-[#131A22] border border-slate-200 dark:border-white/8 p-4 sm:p-5">
        <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white mb-3">
          جميع عمليات {friend.nameAr} ({allInvolvedTransactions.length})
        </h3>
        {allInvolvedTransactions.length === 0 ? (
          <p className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
            ما كاينة حتى عملية مسجلة ل{friend.nameAr} دابا.
          </p>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-white/8">
            {allInvolvedTransactions.map((tx) => {
              const cat = CATEGORY_MAP[tx.category];
              const dateStr = new Date(tx.occurredAt).toLocaleDateString('ar-MA', {
                month: 'short',
                day: 'numeric',
              });
              return (
                <li key={tx.id}>
                  <button
                    type="button"
                    onClick={() => onEditTransaction(tx)}
                    className="w-full min-h-[56px] py-2.5 flex items-center justify-between gap-3 text-right hover:bg-slate-50 dark:hover:bg-white/[0.03] rounded-xl px-1 transition-colors"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="text-base shrink-0">{cat.emoji}</span>
                      <div className="min-w-0">
                        <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                          {tx.description}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {TRANSACTION_TYPE_LABELS[tx.type]} · خلص {FRIEND_MAP[tx.payerId].nameAr} · {dateStr}
                        </p>
                      </div>
                    </div>
                    <span
                      dir="ltr"
                      className="text-xs sm:text-sm font-extrabold tabular-nums text-slate-900 dark:text-white shrink-0"
                    >
                      {formatDh(tx.amountCentimes)}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
};
