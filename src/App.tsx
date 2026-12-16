import {
  AlertCircle,
  BarChart3,
  Bell,
  Home,
  Moon,
  Plus,
  ReceiptText,
  RefreshCw,
  Settings,
  Sun,
  WifiOff,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AuthGate } from './components/AuthGate';
import { ConfirmDialog } from './components/ConfirmDialog';
import { FriendProfileView } from './components/FriendProfileView';
import { HistoryView } from './components/HistoryView';
import { HomeView } from './components/HomeView';
import { NotificationsSheet } from './components/NotificationsSheet';
import { SettingsView } from './components/SettingsView';
import { StatsView } from './components/StatsView';
import { TransactionSheet } from './components/TransactionSheet';
import { useOnlineStatus } from './hooks/usePWA';
import { computeLedger } from './lib/finance';
import {
  clearStoredSession,
  loadCachedRemoteTransactions,
  loadPendingOutbox,
  loadPushPreference,
  loadSettlementMode,
  loadStoredSession,
  loadThemePreference,
  saveCachedRemoteTransactions,
  savePendingOutbox,
  savePushPreference,
  saveSettlementMode,
  saveStoredSession,
  saveThemePreference,
  type PendingMutation,
} from './lib/storage';
import {
  authChangePassword,
  authLogout,
  authVerifySession,
  createHsabnaClient,
  deleteTransactionRemote,
  fetchAllTransactions,
  fetchAuditLogs,
  fetchMemberAvatars,
  fetchNotifications,
  isSupabaseConfigured,
  markAllNotificationsReadRemote,
  markNotificationReadRemote,
  updateMyAvatarRemote,
  upsertTransactionRemote,
} from './lib/supabase';
import type {
  AppNotification,
  AuditLogEntry,
  FriendId,
  SettlementTransfer,
  Transaction,
} from './types/finance';

type TabId = 'home' | 'history' | 'stats' | 'settings';

export default function App() {
  const isOnline = useOnlineStatus();

  const [theme, setTheme] = useState<'dark' | 'light'>(() => loadThemePreference());
  const [settlementMode, setSettlementMode] = useState<'direct' | 'simplified'>(() =>
    loadSettlementMode()
  );
  const [pushEnabled, setPushEnabled] = useState<boolean>(() => loadPushPreference());
  const [activeTab, setActiveTab] = useState<TabId>('home');
  const [selectedFriendId, setSelectedFriendId] = useState<FriendId | null>(null);

  // Session & Edge Auth state (no email, local-only demo mode disabled)
  const initialStored = useMemo(() => loadStoredSession(), []);
  const [sessionToken, setSessionToken] = useState<string | null>(
    initialStored?.token ?? null
  );
  const [activeActor, setActiveActor] = useState<FriendId>(
    initialStored?.friendId ?? 'oussama'
  );
  const [authLoading, setAuthLoading] = useState<boolean>(
    Boolean(isSupabaseConfigured && initialStored?.token)
  );
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // Authenticated Supabase client carrying x-hsabna-token
  const client = useMemo(
    () => (isAuthenticated && sessionToken ? createHsabnaClient(sessionToken) : null),
    [isAuthenticated, sessionToken]
  );

  // Remote synced state
  const [transactions, setTransactions] = useState<Transaction[]>(() =>
    loadCachedRemoteTransactions()
  );
  const [avatars, setAvatars] = useState<Partial<Record<FriendId, string>>>({});
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [dataLoading, setDataLoading] = useState<boolean>(false);
  const [connectionError, setConnectionError] = useState<string | null>(null);
  const [realtimeConnected, setRealtimeConnected] = useState<boolean>(false);
  const [reconnectAttempt, setReconnectAttempt] = useState<number>(0);

  const [pendingOutbox, setPendingOutbox] = useState<PendingMutation[]>(() =>
    loadPendingOutbox()
  );

  // Sheet & Dialog state
  const [sheetOpen, setSheetOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [prefillRepayment, setPrefillRepayment] = useState<SettlementTransfer | null>(null);
  const [txToDelete, setTxToDelete] = useState<Transaction | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const toastTimerRef = useRef<number | null>(null);
  const realtimeDebounceRef = useRef<number | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const channelRef = useRef<ReturnType<NonNullable<typeof client>['channel']> | null>(
    null
  );
  const seenNotificationIdsRef = useRef<Set<string>>(new Set());
  const initialNotifsLoadedRef = useRef<boolean>(false);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage(null);
    }, 3000);
  }, []);

  // Sync theme class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', theme === 'dark' ? '#0B0F14' : '#F6F8FA');
    }
    saveThemePreference(theme);
  }, [theme]);

  const toggleTheme = () => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  };

  const handleSettlementModeChange = (mode: 'direct' | 'simplified') => {
    setSettlementMode(mode);
    saveSettlementMode(mode);
  };

  // Verify stored session on startup
  useEffect(() => {
    if (!isSupabaseConfigured || !initialStored?.token) {
      setAuthLoading(false);
      return;
    }

    let mounted = true;
    const verify = async () => {
      try {
        const verified = await authVerifySession(initialStored.token);
        if (!mounted) return;
        if (!verified) {
          clearStoredSession();
          setSessionToken(null);
          setIsAuthenticated(false);
          setAuthError('انتهت صلاحية الجلسة، عافاك عاود سجل الدخول.');
        } else {
          setActiveActor(verified.friendId);
          saveStoredSession(initialStored.token, verified.friendId);
          setIsAuthenticated(true);
          setDataLoading(true);
        }
      } catch {
        if (!mounted) return;
        // If offline with cached data, allow viewing cached state until network resumes
        if (!navigator.onLine) {
          setActiveActor(initialStored.friendId);
          setIsAuthenticated(true);
          setDataLoading(false);
        } else {
          setAuthError('تعذر الاتصال بخادم المصادقة، تأكد من الأنترنت وحاول مرة أخرى.');
          setIsAuthenticated(false);
        }
      } finally {
        if (mounted) setAuthLoading(false);
      }
    };

    void verify();
    return () => {
      mounted = false;
    };
  }, [initialStored]);

  // Fetch all synced data from Supabase
  const refreshAllRemoteData = useCallback(async () => {
    if (!client || !isAuthenticated) return;
    try {
      const [freshTxs, freshAvatars, freshAudits, freshNotifs] = await Promise.all([
        fetchAllTransactions(client),
        fetchMemberAvatars(client),
        fetchAuditLogs(client),
        fetchNotifications(client),
      ]);

      setTransactions(freshTxs);
      saveCachedRemoteTransactions(freshTxs);
      setAvatars(freshAvatars);
      setAuditLogs(freshAudits);

      // Browser Web Notification for newly arrived unread alerts directed to activeActor
      const myNotifs = freshNotifs.filter((n) => n.recipientId === activeActor);
      if (initialNotifsLoadedRef.current) {
        const newAlerts = myNotifs.filter(
          (n) => !n.isRead && !seenNotificationIdsRef.current.has(n.id)
        );
        if (
          newAlerts.length > 0 &&
          pushEnabled &&
          typeof window !== 'undefined' &&
          'Notification' in window &&
          Notification.permission === 'granted'
        ) {
          for (const alert of newAlerts.slice(0, 2)) {
            new Notification('حسابنا — تنبيه جديد', {
              body: alert.messageAr,
              icon: '/pwa-192x192.png',
            });
          }
        }
      }
      for (const n of myNotifs) {
        seenNotificationIdsRef.current.add(n.id);
      }
      initialNotifsLoadedRef.current = true;
      setNotifications(myNotifs);
      setConnectionError(null);
    } catch (err) {
      if (isOnline) {
        setConnectionError(
          err instanceof Error
            ? err.message
            : 'تعذر تحميل البيانات من Supabase. تأكد من الاتصال وإعدادات الجدول.'
        );
      }
    } finally {
      setDataLoading(false);
    }
  }, [client, isAuthenticated, activeActor, pushEnabled, isOnline]);

  // Broadcast live-sync signal to other phones
  const broadcastSync = useCallback(async () => {
    if (!channelRef.current) return;
    try {
      await channelRef.current.send({
        type: 'broadcast',
        event: 'sync',
        payload: { actor: activeActor, at: Date.now() },
      });
    } catch {
      // Best-effort broadcast
    }
  }, [activeActor]);

  // Flush queued offline mutations safely when back online
  const flushOutbox = useCallback(async () => {
    if (!client || !isAuthenticated || !isOnline) return;
    const queue = loadPendingOutbox();
    if (queue.length === 0) return;

    const remaining: PendingMutation[] = [];
    for (const item of queue) {
      try {
        if (item.kind === 'upsert') {
          await upsertTransactionRemote(client, item.transaction);
        } else {
          await deleteTransactionRemote(client, item.id);
        }
      } catch (err) {
        // Drop unauthorized mutations instead of looping forever
        const msg = err instanceof Error ? err.message : '';
        if (!msg.includes('only modify') && !msg.includes('only delete')) {
          remaining.push(item);
        }
      }
    }

    setPendingOutbox(remaining);
    savePendingOutbox(remaining);
    if (remaining.length < queue.length) {
      await refreshAllRemoteData();
      await broadcastSync();
      showToast('تمت مزامنة العمليات المحفوظة دون اتصال');
    }
  }, [client, isAuthenticated, isOnline, refreshAllRemoteData, broadcastSync, showToast]);

  // Subscribe to Realtime Broadcast + Postgres Changes + Auto-Reconnect
  useEffect(() => {
    if (!client || !isAuthenticated) return;

    void refreshAllRemoteData();

    const scheduleRefresh = () => {
      if (realtimeDebounceRef.current) {
        window.clearTimeout(realtimeDebounceRef.current);
      }
      realtimeDebounceRef.current = window.setTimeout(() => {
        void refreshAllRemoteData();
      }, 120);
    };

    const channel = client
      .channel('hsabna-live-sync', {
        config: { broadcast: { self: false } },
      })
      .on('broadcast', { event: 'sync' }, scheduleRefresh)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'transactions' },
        scheduleRefresh
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'audit_logs' },
        scheduleRefresh
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'notifications' },
        scheduleRefresh
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          setRealtimeConnected(true);
        } else if (
          status === 'CHANNEL_ERROR' ||
          status === 'TIMED_OUT' ||
          status === 'CLOSED'
        ) {
          setRealtimeConnected(false);
          if (isOnline && !reconnectTimerRef.current) {
            reconnectTimerRef.current = window.setTimeout(() => {
              reconnectTimerRef.current = null;
              setReconnectAttempt((n) => n + 1);
            }, 4000);
          }
        }
      });

    channelRef.current = channel;

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible' && navigator.onLine) {
        void refreshAllRemoteData();
      }
    };
    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);

    return () => {
      if (realtimeDebounceRef.current) {
        window.clearTimeout(realtimeDebounceRef.current);
      }
      if (reconnectTimerRef.current) {
        window.clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      channelRef.current = null;
      setRealtimeConnected(false);
      void client.removeChannel(channel);
    };
  }, [client, isAuthenticated, isOnline, reconnectAttempt, refreshAllRemoteData]);

  // Flush offline outbox automatically when online resumes
  useEffect(() => {
    if (isOnline && client && isAuthenticated && pendingOutbox.length > 0) {
      void flushOutbox();
    }
  }, [isOnline, client, isAuthenticated, pendingOutbox.length, flushOutbox]);

  // Core ledger calculation
  const ledger = useMemo(() => computeLedger(transactions), [transactions]);

  const unreadNotificationsCount = useMemo(
    () => notifications.filter((n) => !n.isRead).length,
    [notifications]
  );

  // Save (Create or Edit) Transaction to Supabase
  const handleSaveTransaction = async (tx: Transaction) => {
    if (!client || !isAuthenticated) {
      throw new Error('خاصك تسجل الدخول أولاً');
    }
    const existing = transactions.find((item) => item.id === tx.id);
    if (existing && existing.createdBy !== activeActor) {
      throw new Error('التعديل مسموح فقط لصاحب العملية الأصلي.');
    }

    const isEdit = Boolean(existing);

    // Optimistic local state + offline cache update
    const next = isEdit
      ? transactions.map((item) => (item.id === tx.id ? tx : item))
      : [tx, ...transactions];
    setTransactions(next);
    saveCachedRemoteTransactions(next);

    if (!isOnline) {
      const nextOutbox: PendingMutation[] = [
        ...pendingOutbox.filter(
          (m) => !(m.kind === 'upsert' && m.transaction.clientTxId === tx.clientTxId)
        ),
        { kind: 'upsert', transaction: tx, queuedAt: new Date().toISOString() },
      ];
      setPendingOutbox(nextOutbox);
      savePendingOutbox(nextOutbox);
      showToast('تحفظات العملية مؤقتاً وغتتم المزامنة منين يرجع الأنترنت');
      return;
    }

    try {
      await upsertTransactionRemote(client, tx);
      await refreshAllRemoteData();
      await broadcastSync();
      showToast(isEdit ? 'تم تعديل العملية ومزامنتها' : 'تم حفظ العملية ومزامنتها');
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('only modify')) {
        await refreshAllRemoteData();
        throw new Error('غير مسموح بتعديل عملية لم تسجلها.');
      }
      const nextOutbox: PendingMutation[] = [
        ...pendingOutbox.filter(
          (m) => !(m.kind === 'upsert' && m.transaction.clientTxId === tx.clientTxId)
        ),
        { kind: 'upsert', transaction: tx, queuedAt: new Date().toISOString() },
      ];
      setPendingOutbox(nextOutbox);
      savePendingOutbox(nextOutbox);
      showToast('تعذر الاتصال، تحفظات العملية فطابور المزامنة');
    }
  };

  // Confirmed Delete Transaction from Supabase (creator only)
  const handleConfirmDelete = async () => {
    if (!txToDelete || !client || !isAuthenticated) return;
    const target = txToDelete;
    setTxToDelete(null);

    if (target.createdBy !== activeActor) {
      showToast('المسح مسموح فقط للي سجل العملية.');
      return;
    }

    const next = transactions.filter((item) => item.id !== target.id);
    setTransactions(next);
    saveCachedRemoteTransactions(next);

    if (!isOnline) {
      const nextOutbox: PendingMutation[] = [
        ...pendingOutbox,
        {
          kind: 'delete',
          id: target.id,
          clientTxId: target.clientTxId,
          queuedAt: new Date().toISOString(),
        },
      ];
      setPendingOutbox(nextOutbox);
      savePendingOutbox(nextOutbox);
      showToast('تم المسح مؤقتاً وغيتزامن منين يرجع الأنترنت');
      return;
    }

    try {
      await deleteTransactionRemote(client, target.id);
      await refreshAllRemoteData();
      await broadcastSync();
      showToast('تم مسح العملية وإعادة حساب الرصيد');
    } catch {
      showToast('تعذر مسح العملية من Supabase');
      await refreshAllRemoteData();
    }
  };

  const handleUpdateAvatar = async (avatarDataUrl: string | null) => {
    if (!client) return;
    await updateMyAvatarRemote(client, avatarDataUrl);
    setAvatars((prev) => {
      const copy = { ...prev };
      if (avatarDataUrl) copy[activeActor] = avatarDataUrl;
      else delete copy[activeActor];
      return copy;
    });
    await broadcastSync();
    showToast(avatarDataUrl ? 'تم تحديث الصورة الشخصية' : 'تم حذف الصورة الشخصية');
  };

  const handleChangePassword = async (currentPw: string, newPw: string) => {
    if (!sessionToken) throw new Error('الجلسة غير متوفرة');
    const updated = await authChangePassword(sessionToken, currentPw, newPw);
    saveStoredSession(updated.sessionToken, updated.friendId);
    setSessionToken(updated.sessionToken);
    showToast('تم تغيير كلمة السر بنجاح');
  };

  const handleTogglePush = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    if (pushEnabled) {
      setPushEnabled(false);
      savePushPreference(false);
      showToast('تم إيقاف إشعارات المتصفح');
      return;
    }
    const perm = await Notification.requestPermission();
    if (perm === 'granted') {
      setPushEnabled(true);
      savePushPreference(true);
      showToast('تم تفعيل إشعارات المتصفح بنجاح');
    } else {
      setPushEnabled(false);
      savePushPreference(false);
      showToast('خاصك تسمح بالإشعارات من إعدادات المتصفح');
    }
  };

  const handleMarkNotificationRead = async (id: string) => {
    if (!client) return;
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, isRead: true } : n))
    );
    await markNotificationReadRemote(client, id);
  };

  const handleMarkAllNotificationsRead = async () => {
    if (!client) return;
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    await markAllNotificationsReadRemote(client, activeActor);
  };

  const handleAuthSuccess = (token: string, friendId: FriendId) => {
    saveStoredSession(token, friendId);
    setSessionToken(token);
    setActiveActor(friendId);
    setAuthError(null);
    setIsAuthenticated(true);
    setDataLoading(true);
    initialNotifsLoadedRef.current = false;
    seenNotificationIdsRef.current.clear();
  };

  const handleSignOut = async () => {
    if (sessionToken) {
      await authLogout(sessionToken);
    }
    clearStoredSession();
    setSessionToken(null);
    setIsAuthenticated(false);
    setTransactions([]);
    setAuditLogs([]);
    setNotifications([]);
    saveCachedRemoteTransactions([]);
    setSelectedFriendId(null);
    setActiveTab('home');
    initialNotifsLoadedRef.current = false;
    seenNotificationIdsRef.current.clear();
  };

  const openAddSheet = () => {
    setEditingTx(null);
    setPrefillRepayment(null);
    setSheetOpen(true);
  };

  const openEditSheet = (tx: Transaction) => {
    setPrefillRepayment(null);
    setEditingTx(tx);
    setSheetOpen(true);
  };

  const openQuickRepaySheet = (transfer: SettlementTransfer) => {
    setEditingTx(null);
    setPrefillRepayment(transfer);
    setSheetOpen(true);
  };

  if (!isSupabaseConfigured) {
    return (
      <div className="min-h-dvh bg-[#F6F8FA] dark:bg-[#0B0F14] flex flex-col items-center justify-center p-4">
        <div className="w-full max-w-md rounded-3xl bg-white dark:bg-[#131A22] border border-slate-200 dark:border-white/10 p-6 sm:p-8 shadow-xl text-center space-y-4">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-500/15 text-rose-500">
            <AlertCircle className="h-7 w-7" />
          </div>
          <h1 className="text-xl font-extrabold text-slate-900 dark:text-white">
            إعدادات Supabase غير مكتملة
          </h1>
          <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            الوضع المحلي معطل. خاص التطبيق يلقى متغيرات البيئة{' '}
            <code dir="ltr">VITE_SUPABASE_URL</code> و{' '}
            <code dir="ltr">VITE_SUPABASE_ANON_KEY</code> باش يتصل بالمزامنة الحية بين الهواتف الثلاثة.
          </p>
        </div>
      </div>
    );
  }

  if (authLoading) {
    return (
      <div className="min-h-dvh bg-[#F6F8FA] dark:bg-[#0B0F14] flex flex-col items-center justify-center p-6">
        <div className="h-12 w-12 rounded-2xl border-2 border-emerald-500/30 border-t-emerald-500 animate-spin" />
        <p className="mt-4 text-sm font-bold text-slate-600 dark:text-slate-300">
          جاري التحقق من الجلسة...
        </p>
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <AuthGate
        authError={authError}
        avatars={avatars}
        onSuccess={handleAuthSuccess}
      />
    );
  }

  return (
    <div className="min-h-dvh bg-[#F6F8FA] dark:bg-[#0B0F14] text-slate-900 dark:text-slate-100 flex flex-col">
      {/* Compact Sticky Top Header (48px) */}
      <header className="sticky top-0 z-30 h-12 bg-white/90 dark:bg-[#0B0F14]/90 backdrop-blur-md border-b border-slate-200 dark:border-white/8">
        <div className="mx-auto max-w-6xl h-full px-4 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              setSelectedFriendId(null);
              setActiveTab('home');
            }}
            className="text-lg font-extrabold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0"
          >
            حسابنا
          </button>

          {/* Desktop Navigation Links */}
          <nav className="hidden md:flex items-center gap-6 text-sm font-semibold text-slate-600 dark:text-slate-300">
            {(
              [
                { id: 'home', label: 'الرئيسية' },
                { id: 'history', label: 'العمليات' },
                { id: 'stats', label: 'الإحصائيات' },
                { id: 'settings', label: 'الإعدادات' },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setSelectedFriendId(null);
                  setActiveTab(item.id);
                }}
                className={`whitespace-nowrap shrink-0 transition-colors ${
                  activeTab === item.id && !selectedFriendId
                    ? 'text-emerald-600 dark:text-emerald-400 font-bold'
                    : 'hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          {/* Right Context: Connection, Notifications Bell & Theme Toggle */}
          <div className="flex items-center gap-1 shrink-0">
            {!isOnline && (
              <span className="inline-flex items-center gap-1 text-xs font-bold text-amber-500 whitespace-nowrap ml-1">
                <WifiOff className="h-3.5 w-3.5" />
                <span>بدون أنترنت</span>
              </span>
            )}

            <button
              type="button"
              onClick={() => setNotificationsOpen(true)}
              aria-label="الإشعارات"
              className="relative flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5 transition-colors"
            >
              <Bell className="h-4 w-4" />
              {unreadNotificationsCount > 0 && (
                <span className="absolute top-2 right-2 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-emerald-500 px-1 text-[10px] font-extrabold text-slate-950">
                  {unreadNotificationsCount > 9 ? '9+' : unreadNotificationsCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'تفعيل الوضع النهاري' : 'تفعيل الوضع الليلي'}
              className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5 transition-colors"
            >
              {theme === 'dark' ? (
                <Sun className="h-4 w-4 text-amber-400" />
              ) : (
                <Moon className="h-4 w-4" />
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Connection / Sync Failure Banner (never falls back to demo mode) */}
      {connectionError && (
        <div className="mx-auto w-full max-w-6xl px-4 pt-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-500/25 bg-rose-500/10 px-4 py-3 text-xs font-semibold text-rose-600 dark:text-rose-300">
            <div className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{connectionError}</span>
            </div>
            <button
              type="button"
              onClick={() => void refreshAllRemoteData()}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-rose-500 text-white px-3 py-1.5 text-xs font-bold hover:bg-rose-600"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>إعادة المحاولة</span>
            </button>
          </div>
        </div>
      )}

      {/* Main Scrollable Content */}
      <main className="flex-1 mx-auto w-full max-w-6xl px-4 pt-5 pb-24 md:pb-10">
        {dataLoading ? (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
            {[0, 1, 2].map((idx) => (
              <div
                key={idx}
                className="h-44 rounded-3xl bg-white dark:bg-[#131A22] border border-slate-200 dark:border-white/8 animate-pulse"
              />
            ))}
          </div>
        ) : selectedFriendId ? (
          <FriendProfileView
            friendId={selectedFriendId}
            activeActor={activeActor}
            avatars={avatars}
            ledger={ledger}
            transactions={transactions}
            onBack={() => setSelectedFriendId(null)}
            onQuickRepay={openQuickRepaySheet}
            onEditTransaction={openEditSheet}
            onUpdateAvatar={handleUpdateAvatar}
            onChangePassword={handleChangePassword}
            onSignOut={handleSignOut}
          />
        ) : activeTab === 'home' ? (
          <HomeView
            ledger={ledger}
            transactions={transactions}
            avatars={avatars}
            settlementMode={settlementMode}
            onChangeSettlementMode={handleSettlementModeChange}
            onSelectFriend={(id) => setSelectedFriendId(id)}
            onOpenAdd={openAddSheet}
            onQuickSettle={openQuickRepaySheet}
            onViewAllHistory={() => setActiveTab('history')}
            onEditTransaction={openEditSheet}
          />
        ) : activeTab === 'history' ? (
          <HistoryView
            activeActor={activeActor}
            avatars={avatars}
            transactions={transactions}
            auditLogs={auditLogs}
            onEditTransaction={openEditSheet}
            onRequestDelete={(tx) => setTxToDelete(tx)}
            onOpenAdd={openAddSheet}
          />
        ) : activeTab === 'stats' ? (
          <StatsView transactions={transactions} isDark={theme === 'dark'} />
        ) : (
          <SettingsView
            activeActor={activeActor}
            avatars={avatars}
            theme={theme}
            onToggleTheme={toggleTheme}
            settlementMode={settlementMode}
            onChangeSettlementMode={handleSettlementModeChange}
            transactions={transactions}
            ledger={ledger}
            pendingCount={pendingOutbox.length}
            isOnline={isOnline}
            realtimeConnected={realtimeConnected}
            pushEnabled={pushEnabled}
            onTogglePush={handleTogglePush}
            onSyncNow={async () => {
              await flushOutbox();
              await refreshAllRemoteData();
              showToast('تم التحديث من Supabase');
            }}
            onChangePassword={handleChangePassword}
            onSignOut={handleSignOut}
            onToast={showToast}
          />
        )}
      </main>

      {/* Fixed Bottom Navigation (Mobile & Tablet, 64px height) */}
      <nav
        aria-label="التنقل الرئيسي"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-[#111720]/95 backdrop-blur-md border-t border-slate-200 dark:border-white/10 pb-safe"
      >
        <div className="grid grid-cols-5 items-center h-16 px-1">
          <button
            type="button"
            onClick={() => {
              setSelectedFriendId(null);
              setActiveTab('home');
            }}
            className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 text-[11px] font-bold transition-colors ${
              activeTab === 'home' && !selectedFriendId
                ? 'text-emerald-600 dark:text-emerald-400'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            <Home className="h-5 w-5" />
            <span className="whitespace-nowrap">الرئيسية</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setSelectedFriendId(null);
              setActiveTab('history');
            }}
            className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 text-[11px] font-bold transition-colors ${
              activeTab === 'history'
                ? 'text-emerald-600 dark:text-emerald-400'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            <ReceiptText className="h-5 w-5" />
            <span className="whitespace-nowrap">العمليات</span>
          </button>

          {/* Center Floating Add Button */}
          <div className="flex flex-col items-center justify-center">
            <button
              type="button"
              onClick={openAddSheet}
              aria-label="إضافة عملية جديدة"
              className="-mt-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-500 hover:bg-emerald-400 active:scale-95 text-slate-950 shadow-lg shadow-emerald-500/30 transition-transform"
            >
              <Plus className="h-6 w-6 stroke-[2.5]" />
            </button>
            <span className="mt-0.5 text-[10px] font-bold text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
              إضافة +
            </span>
          </div>

          <button
            type="button"
            onClick={() => {
              setSelectedFriendId(null);
              setActiveTab('stats');
            }}
            className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 text-[11px] font-bold transition-colors ${
              activeTab === 'stats'
                ? 'text-emerald-600 dark:text-emerald-400'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            <BarChart3 className="h-5 w-5" />
            <span className="whitespace-nowrap">الإحصائيات</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setSelectedFriendId(null);
              setActiveTab('settings');
            }}
            className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 text-[11px] font-bold transition-colors ${
              activeTab === 'settings'
                ? 'text-emerald-600 dark:text-emerald-400'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            <Settings className="h-5 w-5" />
            <span className="whitespace-nowrap">الإعدادات</span>
          </button>
        </div>
      </nav>

      {/* Add / Edit Transaction Bottom Sheet */}
      <TransactionSheet
        open={sheetOpen}
        editingTransaction={editingTx}
        prefillRepayment={prefillRepayment}
        activeActor={activeActor}
        avatars={avatars}
        transactions={transactions}
        ledger={ledger}
        onClose={() => {
          setSheetOpen(false);
          setEditingTx(null);
          setPrefillRepayment(null);
        }}
        onSave={handleSaveTransaction}
        onRequestDelete={(tx) => {
          setSheetOpen(false);
          setTxToDelete(tx);
        }}
      />

      {/* In-App Notifications Sheet */}
      <NotificationsSheet
        open={notificationsOpen}
        notifications={notifications}
        avatars={avatars}
        pushEnabled={pushEnabled}
        onTogglePush={handleTogglePush}
        onMarkRead={handleMarkNotificationRead}
        onMarkAllRead={handleMarkAllNotificationsRead}
        onClose={() => setNotificationsOpen(false)}
      />

      {/* Confirm Delete Transaction */}
      <ConfirmDialog
        open={Boolean(txToDelete)}
        title="تأكيد مسح العملية"
        description={
          txToDelete
            ? `واش متأكد باغي تمسح "${txToDelete.description}"؟ غادي يتعاود الحساب تلقائياً.`
            : ''
        }
        confirmLabel="نعم، امسحها"
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setTxToDelete(null)}
      />

      {/* Toast Notification */}
      {toastMessage && (
        <div
          role="status"
          className="fixed bottom-20 md:bottom-6 left-1/2 -translate-x-1/2 z-50 rounded-2xl bg-slate-900 dark:bg-emerald-500 text-white dark:text-slate-950 px-4 py-2.5 text-xs font-bold shadow-xl whitespace-nowrap"
        >
          {toastMessage}
        </div>
      )}
    </div>
  );
}
