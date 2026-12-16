import { Bell, BellRing, CheckCheck, X } from 'lucide-react';
import React from 'react';
import type { AppNotification, FriendId } from '../types/finance';
import { FriendAvatar } from './FriendAvatar';

interface NotificationsSheetProps {
  open: boolean;
  notifications: AppNotification[];
  avatars: Partial<Record<FriendId, string>>;
  pushEnabled: boolean;
  onTogglePush: () => Promise<void>;
  onMarkRead: (id: string) => Promise<void>;
  onMarkAllRead: () => Promise<void>;
  onClose: () => void;
}

export const NotificationsSheet: React.FC<NotificationsSheetProps> = ({
  open,
  notifications,
  avatars,
  pushEnabled,
  onTogglePush,
  onMarkRead,
  onMarkAllRead,
  onClose,
}) => {
  if (!open) return null;

  const unreadCount = notifications.filter((n) => !n.isRead).length;
  const pushSupported = typeof window !== 'undefined' && 'Notification' in window;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="الإشعارات"
        className="w-full sm:max-w-md max-h-[85dvh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-white dark:bg-[#131A22] border border-slate-200 dark:border-white/10 shadow-2xl animate-sheet-up overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 pt-3 pb-3 border-b border-slate-100 dark:border-white/8 shrink-0">
          <div className="mx-auto mb-2.5 h-1.5 w-10 rounded-full bg-slate-300 dark:bg-slate-700 sm:hidden" />
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Bell className="h-5 w-5 text-emerald-500" />
              <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
                الإشعارات {unreadCount > 0 ? `(${unreadCount})` : ''}
              </h2>
            </div>
            <div className="flex items-center gap-1">
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={() => void onMarkAllRead()}
                  className="inline-flex min-h-[40px] items-center gap-1 rounded-xl px-2.5 text-xs font-bold text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10"
                >
                  <CheckCheck className="h-4 w-4" />
                  <span>قراءة الكل</span>
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                aria-label="إغلاق"
                className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-white/5"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
          </div>

          {pushSupported && (
            <div className="mt-2.5 flex items-center justify-between gap-3 rounded-2xl bg-slate-50 dark:bg-[#0B0F14] px-3.5 py-2.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300">
                <BellRing className="h-4 w-4 text-emerald-500 shrink-0" />
                <span>إشعارات الهاتف / المتصفح</span>
              </div>
              <button
                type="button"
                onClick={() => void onTogglePush()}
                className={`min-h-[34px] rounded-xl px-3 text-xs font-bold transition-colors ${
                  pushEnabled
                    ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                    : 'bg-slate-200 dark:bg-white/10 text-slate-700 dark:text-slate-300'
                }`}
              >
                {pushEnabled ? 'مفعلة' : 'تفعيل'}
              </button>
            </div>
          )}
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-3">
          {notifications.length === 0 ? (
            <div className="py-12 text-center">
              <p className="text-sm font-bold text-slate-800 dark:text-slate-100">
                ما كاين حتى إشعار دابا
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                منين شي واحد يضيف أو يعدل عملية أو يرجع ليك الفلوس غتوصلك هنا مباشرة.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-white/8">
              {notifications.map((item) => {
                const timeStr = new Date(item.createdAt).toLocaleString('ar-MA', {
                  month: 'short',
                  day: 'numeric',
                  hour: '2-digit',
                  minute: '2-digit',
                });
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => {
                        if (!item.isRead) void onMarkRead(item.id);
                      }}
                      className={`w-full py-3.5 px-2 flex items-start justify-between gap-3 text-right rounded-2xl transition-colors ${
                        !item.isRead
                          ? 'bg-emerald-500/[0.06] hover:bg-emerald-500/10'
                          : 'hover:bg-slate-50 dark:hover:bg-white/[0.03]'
                      }`}
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        <FriendAvatar
                          friendId={item.actorId}
                          size="sm"
                          avatarUrl={avatars[item.actorId]}
                        />
                        <div className="min-w-0">
                          <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100 leading-snug">
                            {item.messageAr}
                          </p>
                          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                            {timeStr}
                          </p>
                        </div>
                      </div>
                      {!item.isRead && (
                        <span
                          aria-label="غير مقروء"
                          className="mt-1.5 h-2.5 w-2.5 rounded-full bg-emerald-500 shrink-0"
                        />
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
};
