import { Check, Lock, Trash2, X } from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import {
  buildValidatedSplits,
  centimesToDh,
  dhToCentimes,
  formatDh,
  splitEquallyCentimes,
  validateRepaymentAmount,
  type LedgerResult,
} from '../lib/finance';
import { generateClientTxId } from '../lib/storage';
import {
  CATEGORIES,
  FRIENDS,
  FRIEND_MAP,
  TRANSACTION_TYPE_LABELS,
  type CategoryId,
  type FriendId,
  type SettlementTransfer,
  type Transaction,
  type TransactionType,
} from '../types/finance';
import { FriendAvatar } from './FriendAvatar';

interface TransactionSheetProps {
  open: boolean;
  editingTransaction: Transaction | null;
  prefillRepayment: SettlementTransfer | null;
  activeActor: FriendId;
  avatars: Partial<Record<FriendId, string>>;
  transactions: Transaction[];
  ledger: LedgerResult;
  onClose: () => void;
  onSave: (tx: Transaction) => Promise<void>;
  onRequestDelete?: (tx: Transaction) => void;
}

function toLocalDateTimeInput(isoString?: string): string {
  const d = isoString ? new Date(isoString) : new Date();
  const offset = d.getTimezoneOffset() * 60000;
  return new Date(d.getTime() - offset).toISOString().slice(0, 16);
}

export const TransactionSheet: React.FC<TransactionSheetProps> = ({
  open,
  editingTransaction,
  prefillRepayment,
  activeActor,
  avatars,
  transactions,
  ledger,
  onClose,
  onSave,
  onRequestDelete,
}) => {
  const [type, setType] = useState<TransactionType>('shared');
  const [amountInput, setAmountInput] = useState('');
  const [payerId, setPayerId] = useState<FriendId>(activeActor);
  const [beneficiaryId, setBeneficiaryId] = useState<FriendId>('houssam');
  const [participants, setParticipants] = useState<FriendId[]>(['oussama', 'houssam', 'hamza']);
  const [splitMode, setSplitMode] = useState<'equal' | 'custom'>('equal');
  const [customInputs, setCustomInputs] = useState<Record<FriendId, string>>({
    oussama: '',
    houssam: '',
    hamza: '',
  });
  const [category, setCategory] = useState<CategoryId>('coffee');
  const [description, setDescription] = useState('');
  const [notes, setNotes] = useState('');
  const [occurredAtInput, setOccurredAtInput] = useState(toLocalDateTimeInput());
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setFormError(null);

    if (editingTransaction) {
      setType(editingTransaction.type);
      setAmountInput(centimesToDh(editingTransaction.amountCentimes).toString());
      setPayerId(editingTransaction.payerId);
      setCategory(editingTransaction.category);
      setDescription(editingTransaction.description);
      setNotes(editingTransaction.notes ?? '');
      setOccurredAtInput(toLocalDateTimeInput(editingTransaction.occurredAt));

      if (editingTransaction.type === 'shared') {
        const partIds = editingTransaction.splits.map((s) => s.participantId);
        setParticipants(partIds);
        const equalCheck = splitEquallyCentimes(
          editingTransaction.amountCentimes,
          partIds,
          editingTransaction.payerId
        );
        const isEqual = editingTransaction.splits.every((s) => {
          const match = equalCheck.find((e) => e.participantId === s.participantId);
          return match && match.shareCentimes === s.shareCentimes;
        });
        setSplitMode(isEqual ? 'equal' : 'custom');
        const nextCustom: Record<FriendId, string> = { oussama: '', houssam: '', hamza: '' };
        for (const s of editingTransaction.splits) {
          nextCustom[s.participantId] = centimesToDh(s.shareCentimes).toString();
        }
        setCustomInputs(nextCustom);
      } else {
        const other = editingTransaction.splits[0]?.participantId;
        setBeneficiaryId(
          other ??
            (editingTransaction.payerId === 'oussama' ? 'houssam' : 'oussama')
        );
      }
      return;
    }

    if (prefillRepayment) {
      setType('repayment');
      setPayerId(prefillRepayment.from);
      setBeneficiaryId(prefillRepayment.to);
      setAmountInput(centimesToDh(prefillRepayment.amountCentimes).toString());
      setCategory('loan');
      setDescription(
        `تصفية الحساب مع ${FRIEND_MAP[prefillRepayment.to].nameAr}`
      );
      setNotes('');
      setOccurredAtInput(toLocalDateTimeInput());
      return;
    }

    // Fresh transaction state
    setType('shared');
    setAmountInput('');
    setPayerId(activeActor);
    setBeneficiaryId(activeActor === 'oussama' ? 'houssam' : 'oussama');
    setParticipants(['oussama', 'houssam', 'hamza']);
    setSplitMode('equal');
    setCustomInputs({ oussama: '', houssam: '', hamza: '' });
    setCategory('coffee');
    setDescription('');
    setNotes('');
    setOccurredAtInput(toLocalDateTimeInput());
  }, [open, editingTransaction, prefillRepayment, activeActor]);

  // Keep beneficiary distinct from payer automatically
  useEffect(() => {
    if (type !== 'shared' && beneficiaryId === payerId) {
      const next = FRIENDS.find((f) => f.id !== payerId)?.id ?? 'houssam';
      setBeneficiaryId(next);
    }
  }, [payerId, beneficiaryId, type]);

  const amountCentimes = useMemo(() => dhToCentimes(amountInput), [amountInput]);

  const equalPreviewSplits = useMemo(() => {
    if (type !== 'shared' || participants.length === 0 || amountCentimes <= 0) return [];
    return splitEquallyCentimes(amountCentimes, participants, payerId);
  }, [type, participants, amountCentimes, payerId]);

  const isReadOnly = Boolean(
    editingTransaction && editingTransaction.createdBy !== activeActor
  );

  const repaymentCheck = useMemo(() => {
    if (type !== 'repayment' || payerId === beneficiaryId) return null;
    return validateRepaymentAmount(
      transactions,
      payerId,
      beneficiaryId,
      amountCentimes,
      editingTransaction?.id
    );
  }, [type, transactions, payerId, beneficiaryId, amountCentimes, editingTransaction]);

  const suggestedDebtCentimes = repaymentCheck?.maxAllowedCentimes ?? 0;

  if (!open) return null;

  const handleTypeChange = (nextType: TransactionType) => {
    if (isReadOnly) return;
    setType(nextType);
    setFormError(null);
    if (nextType === 'loan' || nextType === 'repayment') {
      setCategory('loan');
    } else if (category === 'loan') {
      setCategory('coffee');
    }
  };

  const toggleParticipant = (id: FriendId) => {
    if (isReadOnly) return;
    setParticipants((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isReadOnly) return;
    setFormError(null);

    if (amountCentimes <= 0) {
      setFormError('عافاك دخل مبلغ صحيح أكبر من 0 DH.');
      return;
    }

    if (type === 'repayment' && repaymentCheck && !repaymentCheck.valid) {
      setFormError(repaymentCheck.error ?? 'المبلغ أكبر من الدين الحالي.');
      return;
    }

    const customSharesCentimes =
      type === 'shared' && splitMode === 'custom'
        ? Object.fromEntries(
            participants.map((id) => [id, dhToCentimes(customInputs[id] ?? '0')])
          )
        : undefined;

    const { splits, error } = buildValidatedSplits({
      type,
      amountCentimes,
      payerId,
      participantIds: participants,
      customShares: customSharesCentimes,
      beneficiaryId,
    });

    if (error) {
      setFormError(error);
      return;
    }

    const defaultDesc =
      type === 'repayment'
        ? `رجع الفلوس لـ ${FRIEND_MAP[beneficiaryId].nameAr}`
        : type === 'loan'
          ? `سلف لـ ${FRIEND_MAP[beneficiaryId].nameAr}`
          : CATEGORIES.find((c) => c.id === category)?.labelAr ?? 'عملية جديدة';

    const finalDesc = description.trim() || defaultDesc;
    const occurredIso = occurredAtInput
      ? new Date(occurredAtInput).toISOString()
      : new Date().toISOString();

    const tx: Transaction = {
      id: editingTransaction?.id ?? generateClientTxId(),
      clientTxId: editingTransaction?.clientTxId ?? generateClientTxId(),
      type,
      amountCentimes,
      payerId,
      category,
      description: finalDesc,
      notes: notes.trim() || undefined,
      occurredAt: occurredIso,
      createdBy: editingTransaction?.createdBy ?? activeActor,
      createdAt: editingTransaction?.createdAt ?? new Date().toISOString(),
      updatedAt: editingTransaction ? new Date().toISOString() : undefined,
      splits,
    };

    setSubmitting(true);
    try {
      await onSave(tx);
      onClose();
    } catch (err) {
      setFormError(
        err instanceof Error
          ? err.message
          : 'ما قدرناش نحفظو العملية، عاود المحاولة.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const customSumCentimes = participants.reduce(
    (sum, id) => sum + dhToCentimes(customInputs[id] ?? '0'),
    0
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/65 backdrop-blur-sm p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={editingTransaction ? 'تعديل العملية' : 'إضافة عملية جديدة'}
        className="w-full sm:max-w-lg max-h-[92dvh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-white dark:bg-[#131A22] border border-slate-200 dark:border-white/10 shadow-2xl animate-sheet-up overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Sheet Header */}
        <div className="px-5 pt-3 pb-3 border-b border-slate-100 dark:border-white/8 shrink-0">
          <div className="mx-auto mb-2.5 h-1.5 w-10 rounded-full bg-slate-300 dark:bg-slate-700 sm:hidden" />
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white">
              {isReadOnly
                ? 'تفاصيل العملية'
                : editingTransaction
                  ? 'تعديل العملية'
                  : 'إضافة عملية جديدة'}
            </h2>
            <div className="flex items-center gap-1">
              {editingTransaction && !isReadOnly && onRequestDelete && (
                <button
                  type="button"
                  onClick={() => onRequestDelete(editingTransaction)}
                  aria-label="مسح العملية"
                  className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-rose-500 hover:bg-rose-500/10 transition-colors"
                >
                  <Trash2 className="h-5 w-5" />
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                aria-label="إغلاق"
                className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-white/5 transition-colors"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
          </div>

          {/* 4 Transaction Type Tabs */}
          <div className="mt-3 grid grid-cols-2 sm:grid-cols-4 gap-1.5">
            {(['shared', 'paid_for', 'loan', 'repayment'] as TransactionType[]).map(
              (txType) => (
                <button
                  key={txType}
                  type="button"
                  onClick={() => handleTypeChange(txType)}
                  className={`min-h-[42px] rounded-xl px-2.5 py-2 text-xs font-bold transition-colors whitespace-nowrap ${
                    type === txType
                      ? 'bg-emerald-600 text-white shadow-sm'
                      : 'bg-slate-100 dark:bg-[#0B0F14] text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-white/10'
                  }`}
                >
                  {TRANSACTION_TYPE_LABELS[txType]}
                </button>
              )
            )}
          </div>
        </div>

        {/* Scrollable Form Body */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
          {isReadOnly && editingTransaction && (
            <div className="flex items-center gap-2.5 rounded-2xl border border-amber-500/25 bg-amber-500/10 px-4 py-3 text-xs font-semibold text-amber-700 dark:text-amber-300">
              <Lock className="h-4 w-4 shrink-0" />
              <span>
                هاد العملية سجلها {FRIEND_MAP[editingTransaction.createdBy].nameAr} — التعديل أو المسح مسموح فقط للي سجلها.
              </span>
            </div>
          )}

          {/* Amount Input */}
          <div>
            <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1.5">
              المبلغ (DH)
            </label>
            <div className="relative">
              <input
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0.01"
                dir="ltr"
                disabled={isReadOnly}
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
                placeholder="0.00"
                className="w-full min-h-[56px] rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0B0F14] px-4 pl-14 text-2xl font-extrabold tabular-nums text-slate-900 dark:text-white focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 disabled:opacity-70"
              />
              <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-sm font-bold text-slate-400">
                DH
              </span>
            </div>

            {type === 'repayment' && !isReadOnly && (
              suggestedDebtCentimes > 0 ? (
                <button
                  type="button"
                  onClick={() =>
                    setAmountInput(centimesToDh(suggestedDebtCentimes).toString())
                  }
                  className="mt-2 inline-flex min-h-[36px] items-center gap-1.5 text-xs font-bold text-emerald-600 dark:text-emerald-400 hover:underline"
                >
                  <span>
                    الدين الحالي: {formatDh(suggestedDebtCentimes)} — ضغط باش تعمر المبلغ كامل
                  </span>
                </button>
              ) : (
                <p className="mt-2 text-xs font-semibold text-amber-600 dark:text-amber-400">
                  {FRIEND_MAP[payerId].nameAr} ما عليه حتى دين لـ {FRIEND_MAP[beneficiaryId].nameAr} حالياً.
                </p>
              )
            )}
          </div>

          {/* Payer / Lender / Debtor Selection */}
          <div>
            <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-2">
              {type === 'loan'
                ? 'شكون اللي سلف الفلوس؟'
                : type === 'repayment'
                  ? 'شكون اللي رجع الفلوس؟'
                  : 'شكون اللي خلص؟'}
            </label>
            <div className="grid grid-cols-3 gap-2">
              {FRIENDS.map((f) => {
                const selected = payerId === f.id;
                return (
                  <button
                    key={f.id}
                    type="button"
                    disabled={isReadOnly}
                    onClick={() => setPayerId(f.id)}
                    className={`min-h-[52px] rounded-2xl border p-2.5 flex items-center justify-center gap-2 transition-colors ${
                      selected
                        ? 'border-emerald-500 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                        : 'border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0B0F14] text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <FriendAvatar
                      friendId={f.id}
                      size="sm"
                      avatarUrl={avatars[f.id]}
                    />
                    <span className="text-xs font-bold">{f.nameAr}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Participants (Shared) OR Single Counterparty (Paid For / Loan / Repayment) */}
          {type === 'shared' ? (
            <div>
              <div className="flex items-center justify-between gap-2 mb-2">
                <label className="text-xs font-bold text-slate-600 dark:text-slate-300">
                  شكون مشارك فهاد المصروف؟ (1، 2 أو 3)
                </label>
                <div className="flex items-center gap-1 rounded-xl bg-slate-100 dark:bg-[#0B0F14] p-0.5">
                  <button
                    type="button"
                    onClick={() => setSplitMode('equal')}
                    className={`min-h-[34px] rounded-lg px-2.5 text-[11px] font-bold transition-colors ${
                      splitMode === 'equal'
                        ? 'bg-white dark:bg-[#1B2430] text-slate-900 dark:text-white shadow-sm'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    بالتساوي
                  </button>
                  <button
                    type="button"
                    onClick={() => setSplitMode('custom')}
                    className={`min-h-[34px] rounded-lg px-2.5 text-[11px] font-bold transition-colors ${
                      splitMode === 'custom'
                        ? 'bg-white dark:bg-[#1B2430] text-slate-900 dark:text-white shadow-sm'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    مبالغ مخصصة
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                {FRIENDS.map((f) => {
                  const checked = participants.includes(f.id);
                  const previewSplit = equalPreviewSplits.find(
                    (s) => s.participantId === f.id
                  );

                  return (
                    <div
                      key={f.id}
                      className={`rounded-2xl border p-3 flex items-center justify-between gap-3 transition-colors ${
                        checked
                          ? 'border-emerald-500/40 bg-emerald-500/5'
                          : 'border-slate-200 dark:border-white/10 bg-slate-50/50 dark:bg-[#0B0F14]/50'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => toggleParticipant(f.id)}
                        className="flex min-h-[44px] flex-1 items-center gap-3 text-right"
                      >
                        <div
                          className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border transition-colors ${
                            checked
                              ? 'border-emerald-500 bg-emerald-500 text-white'
                              : 'border-slate-300 dark:border-slate-600'
                          }`}
                        >
                          {checked && <Check className="h-4 w-4" />}
                        </div>
                        <FriendAvatar
                          friendId={f.id}
                          size="sm"
                          avatarUrl={avatars[f.id]}
                        />
                        <span className="text-sm font-bold text-slate-900 dark:text-white">
                          {f.nameAr}
                        </span>
                      </button>

                      {checked && splitMode === 'equal' && previewSplit && (
                        <span
                          dir="ltr"
                          className="text-xs font-extrabold tabular-nums text-emerald-600 dark:text-emerald-400 shrink-0"
                        >
                          {formatDh(previewSplit.shareCentimes)}
                        </span>
                      )}

                      {checked && splitMode === 'custom' && (
                        <input
                          type="number"
                          inputMode="decimal"
                          step="0.01"
                          min="0"
                          dir="ltr"
                          value={customInputs[f.id]}
                          onChange={(e) =>
                            setCustomInputs((prev) => ({
                              ...prev,
                              [f.id]: e.target.value,
                            }))
                          }
                          placeholder="0.00"
                          className="w-24 min-h-[40px] rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#131A22] px-2.5 text-sm font-bold tabular-nums text-slate-900 dark:text-white text-center focus:border-emerald-500 focus:outline-none"
                        />
                      )}
                    </div>
                  );
                })}
              </div>

              {splitMode === 'custom' && amountCentimes > 0 && (
                <p
                  className={`mt-2 text-xs font-semibold ${
                    customSumCentimes === amountCentimes
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-rose-600 dark:text-rose-400'
                  }`}
                >
                  مجموع الحصص: <span dir="ltr">{formatDh(customSumCentimes)}</span> /{' '}
                  <span dir="ltr">{formatDh(amountCentimes)}</span>
                </p>
              )}
            </div>
          ) : (
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-2">
                {type === 'loan'
                  ? 'شكون اللي تسلف الفلوس؟'
                  : type === 'repayment'
                    ? 'شكون اللي استلم الفلوس؟'
                    : 'على من خلصتي؟'}
              </label>
              <div className="grid grid-cols-2 gap-2.5">
                {FRIENDS.filter((f) => f.id !== payerId).map((f) => {
                  const selected = beneficiaryId === f.id;
                  return (
                    <button
                      key={f.id}
                      type="button"
                      disabled={isReadOnly}
                      onClick={() => setBeneficiaryId(f.id)}
                      className={`min-h-[52px] rounded-2xl border p-3 flex items-center justify-center gap-2.5 transition-colors ${
                        selected
                          ? 'border-emerald-500 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                          : 'border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0B0F14] text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      <FriendAvatar
                        friendId={f.id}
                        size="sm"
                        avatarUrl={avatars[f.id]}
                      />
                      <span className="text-sm font-bold">{f.nameAr}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Description */}
          <div>
            <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1.5">
              الوصف
            </label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="مثال: قهوة فالمعهد، طاكسي للمحطة، تقضية..."
              className="w-full min-h-[46px] rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0B0F14] px-4 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
            />
          </div>

          {/* Categories */}
          <div>
            <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-2">
              الفئة
            </label>
            <div className="flex flex-wrap gap-2">
              {CATEGORIES.map((cat) => {
                const active = category === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setCategory(cat.id)}
                    className={`min-h-[42px] inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition-colors ${
                      active
                        ? 'border-emerald-500 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                        : 'border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0B0F14] text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5'
                    }`}
                  >
                    <span>{cat.emoji}</span>
                    <span>{cat.labelAr}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Date & Time + Notes */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1.5">
                التاريخ والوقت
              </label>
              <input
                type="datetime-local"
                dir="ltr"
                value={occurredAtInput}
                onChange={(e) => setOccurredAtInput(e.target.value)}
                className="w-full min-h-[46px] rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0B0F14] px-3 text-xs sm:text-sm text-slate-900 dark:text-white focus:border-emerald-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1.5">
                ملاحظات (اختياري)
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="أي تفصيل إضافي..."
                className="w-full min-h-[46px] rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0B0F14] px-3.5 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none"
              />
            </div>
          </div>

          {formError && (
            <div className="rounded-2xl border border-rose-500/25 bg-rose-500/10 px-4 py-3 text-xs font-semibold text-rose-600 dark:text-rose-300">
              {formError}
            </div>
          )}

          {/* Submit Bar */}
          {!isReadOnly && (
            <div className="pt-2 pb-safe">
              <button
                type="submit"
                disabled={submitting}
                className="w-full min-h-[50px] rounded-2xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white font-bold text-sm transition-colors shadow-lg shadow-emerald-600/20"
              >
                {submitting
                  ? 'جاري الحفظ...'
                  : editingTransaction
                    ? 'حفظ التعديلات'
                    : 'تأكيد وحفظ العملية'}
              </button>
            </div>
          )}
        </form>
      </div>
    </div>
  );
};
