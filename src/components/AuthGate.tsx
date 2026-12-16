import { Eye, EyeOff, KeyRound, Lock, ShieldCheck, Wallet } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { authActivateAccount, authLoginWithPassword } from '../lib/supabase';
import { FRIENDS, FRIEND_MAP, type FriendId } from '../types/finance';
import { FriendAvatar } from './FriendAvatar';

interface AuthGateProps {
  onSuccess: (sessionToken: string, friendId: FriendId) => void;
  authError?: string | null;
  avatars?: Partial<Record<FriendId, string>>;
}

export const AuthGate: React.FC<AuthGateProps> = ({
  onSuccess,
  authError,
  avatars = {},
}) => {
  const [selectedFriend, setSelectedFriend] = useState<FriendId>('oussama');
  const [mode, setMode] = useState<'login' | 'activate'>('login');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [activationCode, setActivationCode] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(authError ?? null);

  useEffect(() => {
    if (authError !== undefined) {
      setError(authError);
    }
  }, [authError]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!password) {
      setError('عافاك دخل كلمة السر.');
      return;
    }

    if (mode === 'activate') {
      if (!activationCode.trim()) {
        setError('عافاك دخل كود التفعيل الخاص بك.');
        return;
      }
      if (password.length < 6) {
        setError('كلمة السر خاصها تكون 6 أحرف أو أرقام على الأقل.');
        return;
      }
      if (password !== confirmPassword) {
        setError('كلمات السر ما متطابقينش.');
        return;
      }
    }

    setLoading(true);
    try {
      const result =
        mode === 'activate'
          ? await authActivateAccount(selectedFriend, activationCode.trim(), password)
          : await authLoginWithPassword(selectedFriend, password);

      onSuccess(result.sessionToken, result.friendId);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'وقع مشكل فالاتصال بالخادم، عاود المحاولة.'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-dvh bg-[#F6F8FA] dark:bg-[#0B0F14] flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-md rounded-3xl bg-white dark:bg-[#131A22] border border-slate-200 dark:border-white/10 p-6 sm:p-8 shadow-xl shadow-black/5 dark:shadow-black/40">
        <div className="flex flex-col items-center text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 ring-1 ring-emerald-500/30">
            <Wallet className="h-7 w-7" />
          </div>
          <h1 className="mt-4 text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
            حسابنا — Hsabna
          </h1>
          <p className="mt-1.5 text-xs sm:text-sm text-slate-600 dark:text-slate-400">
            اختار سميتك ودخل كلمة السر الخاصة بك
          </p>
        </div>

        {/* Mode Switcher */}
        <div className="mt-5 grid grid-cols-2 gap-1 rounded-2xl bg-slate-100 dark:bg-[#0B0F14] p-1">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError(null);
            }}
            className={`min-h-[40px] rounded-xl px-3 py-1.5 text-xs font-bold transition-colors ${
              mode === 'login'
                ? 'bg-white dark:bg-[#1B2430] text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            دخول
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('activate');
              setError(null);
            }}
            className={`min-h-[40px] rounded-xl px-3 py-1.5 text-xs font-bold transition-colors ${
              mode === 'activate'
                ? 'bg-white dark:bg-[#1B2430] text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            تفعيل لأول مرة
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          {/* 3 Selectable Profile Avatars */}
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-2">
              1. شكون نتا؟
            </label>
            <div className="grid grid-cols-3 gap-2.5">
              {FRIENDS.map((f) => {
                const selected = selectedFriend === f.id;
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => {
                      setSelectedFriend(f.id);
                      setError(null);
                    }}
                    className={`min-h-[88px] rounded-2xl border p-3 flex flex-col items-center justify-center gap-2 transition-all ${
                      selected
                        ? 'border-emerald-500 bg-emerald-500/12 ring-2 ring-emerald-500/25'
                        : 'border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0B0F14] hover:border-slate-300 dark:hover:border-white/20'
                    }`}
                  >
                    <FriendAvatar
                      friendId={f.id}
                      size="md"
                      avatarUrl={avatars[f.id]}
                    />
                    <span
                      className={`text-xs font-bold ${
                        selected
                          ? 'text-emerald-700 dark:text-emerald-300'
                          : 'text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {f.nameAr}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {mode === 'activate' && (
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                كود التفعيل السري ({FRIEND_MAP[selectedFriend].nameAr})
              </label>
              <div className="relative">
                <KeyRound className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  dir="ltr"
                  autoComplete="one-time-code"
                  value={activationCode}
                  onChange={(e) => setActivationCode(e.target.value)}
                  placeholder="كود التفعيل الخاص بك"
                  className="w-full min-h-[48px] rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0B0F14] pr-10 pl-4 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                />
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
              {mode === 'activate'
                ? '2. اختار كلمة السر الخاصة بك (6 أحرف أو أرقام على الأقل)'
                : `2. كلمة السر ديال ${FRIEND_MAP[selectedFriend].nameAr}`}
            </label>
            <div className="relative">
              <Lock className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
              <input
                type={showPass ? 'text' : 'password'}
                dir="ltr"
                autoComplete={mode === 'activate' ? 'new-password' : 'current-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full min-h-[48px] rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0B0F14] pr-10 pl-11 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
              />
              <button
                type="button"
                onClick={() => setShowPass((v) => !v)}
                aria-label={showPass ? 'إخفاء كلمة السر' : 'إظهار كلمة السر'}
                className="absolute left-1.5 top-1/2 -translate-y-1/2 flex h-10 w-10 items-center justify-center rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {mode === 'activate' && (
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                تأكيد كلمة السر
              </label>
              <div className="relative">
                <ShieldCheck className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                <input
                  type={showPass ? 'text' : 'password'}
                  dir="ltr"
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full min-h-[48px] rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0B0F14] pr-10 pl-4 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                />
              </div>
            </div>
          )}

          {error && (
            <div className="rounded-2xl border border-rose-500/25 bg-rose-500/10 px-4 py-3 text-xs font-semibold text-rose-600 dark:text-rose-300">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full min-h-[50px] rounded-2xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white font-bold text-sm transition-colors shadow-lg shadow-emerald-600/20"
          >
            {loading
              ? 'جاري التحقق...'
              : mode === 'activate'
                ? 'تفعيل الحساب ودخول'
                : 'دخول'}
          </button>
        </form>
      </div>
    </div>
  );
};
