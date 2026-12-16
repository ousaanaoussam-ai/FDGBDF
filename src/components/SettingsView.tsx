import {
  BellRing,
  ChevronDown,
  Database,
  Download,
  KeyRound,
  LogOut,
  MessageCircle,
  Moon,
  RefreshCw,
  Sun,
} from 'lucide-react';
import React, { useState } from 'react';
import {
  exportTransactionsToCsv,
  formatWhatsAppSettlement,
  type LedgerResult,
} from '../lib/finance';
import { FRIEND_MAP, type FriendId, type Transaction } from '../types/finance';
import { FriendAvatar } from './FriendAvatar';
import { PWAInstallButton } from './PWAInstallButton';

interface SettingsViewProps {
  activeActor: FriendId;
  avatars: Partial<Record<FriendId, string>>;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  settlementMode: 'direct' | 'simplified';
  onChangeSettlementMode: (mode: 'direct' | 'simplified') => void;
  transactions: Transaction[];
  ledger: LedgerResult;
  pendingCount: number;
  isOnline: boolean;
  realtimeConnected: boolean;
  pushEnabled: boolean;
  onTogglePush: () => Promise<void>;
  onSyncNow: () => Promise<void>;
  onChangePassword: (currentPassword: string, newPassword: string) => Promise<void>;
  onSignOut: () => Promise<void>;
  onToast: (msg: string) => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  activeActor,
  avatars,
  theme,
  onToggleTheme,
  settlementMode,
  onChangeSettlementMode,
  transactions,
  ledger,
  pendingCount,
  isOnline,
  realtimeConnected,
  pushEnabled,
  onTogglePush,
  onSyncNow,
  onChangePassword,
  onSignOut,
  onToast,
}) => {
  const [showSetupGuide, setShowSetupGuide] = useState(false);
  const [showPwForm, setShowPwForm] = useState(false);
  const [currentPw, setCurrentPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  const [pwError, setPwError] = useState<string | null>(null);
  const [pwSaving, setPwSaving] = useState(false);
  const [syncing, setSyncing] = useState(false);

  const handleExportCsv = () => {
    const csv = exportTransactionsToCsv(transactions);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `hsabna-transactions-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    onToast('تم تحميل ملف CSV بنجاح');
  };

  const handleWhatsAppShare = () => {
    const activeSettlements =
      settlementMode === 'simplified'
        ? ledger.simplifiedSettlements
        : ledger.directSettlements;
    const text = formatWhatsAppSettlement(
      activeSettlements,
      settlementMode === 'simplified'
    );
    window.location.href = `https://wa.me/?text=${encodeURIComponent(text)}`;
  };

  const handleSync = async () => {
    setSyncing(true);
    try {
      await onSyncNow();
    } finally {
      setSyncing(false);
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

  const pushSupported = typeof window !== 'undefined' && 'Notification' in window;

  return (
    <div className="space-y-5">
      {/* Account & Connection Status Section */}
      <section className="rounded-3xl bg-white dark:bg-[#131A22] border border-slate-200 dark:border-white/8 p-5 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <FriendAvatar
              friendId={activeActor}
              size="md"
              avatarUrl={avatars[activeActor]}
            />
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                {FRIEND_MAP[activeActor].nameAr}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {!isOnline
                  ? 'بدون أنترنت — العمليات غتتحفظ وتتزامن منين يرجع الاتصال'
                  : realtimeConnected
                    ? 'متصل بـ Supabase · المزامنة الحية مفعلة'
                    : 'متصل بـ Supabase · جاري إعادة ربط القناة الحية'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void handleSync()}
            disabled={!isOnline || syncing}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-200 dark:border-white/10 px-3 py-2 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/5 disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${syncing ? 'animate-spin' : ''}`} />
            <span>مزامنة{pendingCount > 0 ? ` (${pendingCount})` : ''}</span>
          </button>
        </div>

        <div className="pt-3 border-t border-slate-100 dark:border-white/8">
          <button
            type="button"
            onClick={() => setShowPwForm((v) => !v)}
            className="inline-flex min-h-[44px] items-center gap-2 text-xs font-bold text-emerald-600 dark:text-emerald-400 hover:underline"
          >
            <KeyRound className="h-4 w-4" />
            <span>تغيير كلمة السر ديال {FRIEND_MAP[activeActor].nameAr}</span>
          </button>

          {showPwForm && (
            <form onSubmit={handlePasswordSubmit} className="mt-3 space-y-2.5">
              <input
                type="password"
                dir="ltr"
                value={currentPw}
                onChange={(e) => setCurrentPw(e.target.value)}
                placeholder="كلمة السر الحالية"
                className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0B0F14] px-3.5 text-xs text-slate-900 dark:text-white"
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="password"
                  dir="ltr"
                  value={newPw}
                  onChange={(e) => setNewPw(e.target.value)}
                  placeholder="كلمة السر الجديدة (6+)"
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0B0F14] px-3.5 text-xs text-slate-900 dark:text-white"
                />
                <input
                  type="password"
                  dir="ltr"
                  value={confirmPw}
                  onChange={(e) => setConfirmPw(e.target.value)}
                  placeholder="تأكيد كلمة السر"
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0B0F14] px-3.5 text-xs text-slate-900 dark:text-white"
                />
              </div>
              {pwError && (
                <p className="text-xs font-semibold text-rose-500">{pwError}</p>
              )}
              <div className="flex justify-end gap-2">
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
                  {pwSaving ? 'جاري التحديث...' : 'تحديث كلمة السر'}
                </button>
              </div>
            </form>
          )}
        </div>
      </section>

      {/* Preferences Section */}
      <section className="rounded-3xl bg-white dark:bg-[#131A22] border border-slate-200 dark:border-white/8 p-5 space-y-4">
        <h3 className="text-sm font-bold text-slate-900 dark:text-white">
          تفضيلات التطبيق
        </h3>

        <div className="flex items-center justify-between gap-3 py-1">
          <div>
            <p className="text-sm font-bold text-slate-800 dark:text-slate-100">
              المظهر (نهاري / ليلي)
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {theme === 'dark' ? 'الوضع الليلي مفعل' : 'الوضع النهاري مفعل'}
            </p>
          </div>
          <button
            type="button"
            onClick={onToggleTheme}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0B0F14] px-4 py-2 text-xs font-bold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-white/5"
          >
            {theme === 'dark' ? (
              <>
                <Sun className="h-4 w-4 text-amber-400" />
                <span>الوضع النهاري</span>
              </>
            ) : (
              <>
                <Moon className="h-4 w-4 text-slate-700" />
                <span>الوضع الليلي</span>
              </>
            )}
          </button>
        </div>

        <div className="pt-3 border-t border-slate-100 dark:border-white/8 flex items-center justify-between gap-3">
          <div>
            <p className="text-sm font-bold text-slate-800 dark:text-slate-100">
              طريقة حساب التسوية
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {settlementMode === 'direct'
                ? 'الديون المباشرة (الافتراضي)'
                : 'تسوية مبسطة بأقل تحويلات'}
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              onChangeSettlementMode(
                settlementMode === 'direct' ? 'simplified' : 'direct'
              )
            }
            className="min-h-[44px] rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0B0F14] px-4 py-2 text-xs font-bold text-emerald-600 dark:text-emerald-400"
          >
            تبديل
          </button>
        </div>

        {pushSupported && (
          <div className="pt-3 border-t border-slate-100 dark:border-white/8 flex items-center justify-between gap-3">
            <div>
              <p className="text-sm font-bold text-slate-800 dark:text-slate-100">
                إشعارات المتصفح والهاتف
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                تنبيهات فورية عند تسجيل أو تعديل العمليات
              </p>
            </div>
            <button
              type="button"
              onClick={() => void onTogglePush()}
              className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-2xl border px-4 py-2 text-xs font-bold transition-colors ${
                pushEnabled
                  ? 'border-emerald-500/30 bg-emerald-500/12 text-emerald-600 dark:text-emerald-400'
                  : 'border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0B0F14] text-slate-700 dark:text-slate-200'
              }`}
            >
              <BellRing className="h-4 w-4" />
              <span>{pushEnabled ? 'مفعلة' : 'تفعيل'}</span>
            </button>
          </div>
        )}
      </section>

      {/* Export, Share & Install PWA */}
      <section className="rounded-3xl bg-white dark:bg-[#131A22] border border-slate-200 dark:border-white/8 p-5 space-y-3">
        <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-1">
          التصدير والمشاركة والتثبيت
        </h3>

        <PWAInstallButton />

        <button
          type="button"
          onClick={handleWhatsAppShare}
          className="flex w-full min-h-[48px] items-center justify-center gap-2 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 hover:bg-emerald-500/20 px-4 py-3 text-sm font-bold text-emerald-700 dark:text-emerald-300 transition-colors"
        >
          <MessageCircle className="h-4 w-4" />
          <span>مشاركة ملخص الحساب فواتساب</span>
        </button>

        <button
          type="button"
          onClick={handleExportCsv}
          className="flex w-full min-h-[48px] items-center justify-center gap-2 rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0B0F14] hover:bg-slate-100 dark:hover:bg-white/5 px-4 py-3 text-sm font-bold text-slate-800 dark:text-slate-100 transition-colors"
        >
          <Download className="h-4 w-4" />
          <span>تصدير سجل العمليات (CSV)</span>
        </button>
      </section>

      {/* Supabase Info */}
      <section className="rounded-3xl bg-white dark:bg-[#131A22] border border-slate-200 dark:border-white/8 p-5">
        <button
          type="button"
          onClick={() => setShowSetupGuide((v) => !v)}
          className="w-full min-h-[44px] flex items-center justify-between gap-3 text-right"
        >
          <div className="flex items-center gap-2.5">
            <Database className="h-4 w-4 text-emerald-500 shrink-0" />
            <span className="text-sm font-bold text-slate-900 dark:text-white">
              معلومات الربط والمزامنة الحية
            </span>
          </div>
          <ChevronDown
            className={`h-4 w-4 text-slate-400 transition-transform ${
              showSetupGuide ? 'rotate-180' : ''
            }`}
          />
        </button>

        {showSetupGuide && (
          <div className="mt-4 pt-4 border-t border-slate-100 dark:border-white/8 space-y-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            <p>1. المصادقة تشتغل عبر Edge Function <code dir="ltr">hsabna-auth</code> بتشفير كلمات السر وبدون بريد إلكتروني.</p>
            <p>2. قاعدة البيانات محمية بـ Row Level Security وبجلسات موثقة في <code dir="ltr">app_sessions</code>.</p>
            <p>3. التغييرات تتزامن لحظياً بين الهواتف الثلاثة مع طابور حفظ تلقائي عند انقطاع الأنترنت.</p>
          </div>
        )}
      </section>

      {/* Sign Out Action */}
      <section className="rounded-3xl bg-white dark:bg-[#131A22] border border-slate-200 dark:border-white/8 p-5">
        <button
          type="button"
          onClick={() => void onSignOut()}
          className="flex w-full min-h-[48px] items-center justify-center gap-2 rounded-2xl bg-rose-500/12 hover:bg-rose-500/20 px-4 py-3 text-sm font-bold text-rose-600 dark:text-rose-400 transition-colors"
        >
          <LogOut className="h-4 w-4" />
          <span>تسجيل الخروج</span>
        </button>
      </section>
    </div>
  );
};
