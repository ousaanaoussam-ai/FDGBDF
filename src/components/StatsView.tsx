import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { computeStatistics, formatDh } from '../lib/finance';
import type { Transaction } from '../types/finance';

interface StatsViewProps {
  transactions: Transaction[];
  isDark: boolean;
}

type PresetRange = 'week' | 'month' | 'all' | 'custom';

function toIsoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export const StatsView: React.FC<StatsViewProps> = ({ transactions, isDark }) => {
  const [preset, setPreset] = useState<PresetRange>('all');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [trendMode, setTrendMode] = useState<'weekly' | 'monthly'>('weekly');

  const { startDate, endDate } = useMemo(() => {
    const now = new Date();
    if (preset === 'week') {
      const d = new Date(now);
      d.setDate(d.getDate() - 7);
      return { startDate: toIsoDate(d), endDate: toIsoDate(now) };
    }
    if (preset === 'month') {
      const d = new Date(now.getFullYear(), now.getMonth(), 1);
      return { startDate: toIsoDate(d), endDate: toIsoDate(now) };
    }
    if (preset === 'custom') {
      return {
        startDate: customFrom || undefined,
        endDate: customTo || undefined,
      };
    }
    return { startDate: undefined, endDate: undefined };
  }, [preset, customFrom, customTo]);

  const stats = useMemo(
    () => computeStatistics(transactions, startDate, endDate),
    [transactions, startDate, endDate]
  );

  const trendData =
    trendMode === 'weekly' ? stats.weeklyTrend : stats.monthlyTrend;

  const avgCentimes =
    stats.expenseCount > 0
      ? Math.round(stats.totalExpenseCentimes / stats.expenseCount)
      : 0;

  const axisColor = isDark ? '#94A3B8' : '#64748B';
  const gridColor = isDark ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.06)';
  const tooltipStyle = {
    backgroundColor: isDark ? '#131A22' : '#FFFFFF',
    borderColor: isDark ? 'rgba(255,255,255,0.12)' : '#E2E8F0',
    borderRadius: '14px',
    color: isDark ? '#F8FAFC' : '#0F172A',
    fontSize: '12px',
  };

  return (
    <div className="space-y-5">
      {/* Range Filters */}
      <section className="rounded-3xl bg-white dark:bg-[#131A22] border border-slate-200 dark:border-white/8 p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white">
              الإحصائيات والمصاريف
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              تحليل المصاريف الحقيقية (بلا سلف وبلا ترجاع)
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'week', label: 'آخر 7 أيام' },
                { id: 'month', label: 'هاد الشهر' },
                { id: 'all', label: 'كلشي' },
                { id: 'custom', label: 'فترة مخصصة' },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setPreset(item.id)}
                className={`min-h-[40px] rounded-xl px-3 py-1.5 text-xs font-bold transition-colors whitespace-nowrap ${
                  preset === item.id
                    ? 'bg-emerald-600 text-white'
                    : 'bg-slate-100 dark:bg-[#0B0F14] text-slate-600 dark:text-slate-300'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        {preset === 'custom' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
            <input
              type="date"
              dir="ltr"
              value={customFrom}
              onChange={(e) => setCustomFrom(e.target.value)}
              aria-label="من تاريخ"
              className="min-h-[44px] rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0B0F14] px-3 text-xs font-semibold text-slate-900 dark:text-white"
            />
            <input
              type="date"
              dir="ltr"
              value={customTo}
              onChange={(e) => setCustomTo(e.target.value)}
              aria-label="إلى تاريخ"
              className="min-h-[44px] rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0B0F14] px-3 text-xs font-semibold text-slate-900 dark:text-white"
            />
          </div>
        )}
      </section>

      {/* Top KPI Strip */}
      <section className="grid grid-cols-3 gap-2 sm:gap-3">
        <div className="rounded-3xl bg-white dark:bg-[#131A22] border border-slate-200 dark:border-white/8 p-3 sm:p-4 min-w-0">
          <span className="block text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 truncate">
            مجموع المصاريف
          </span>
          <span
            dir="ltr"
            className="mt-1 block text-xs sm:text-xl font-extrabold tabular-nums text-emerald-600 dark:text-emerald-400 truncate"
          >
            {formatDh(stats.totalExpenseCentimes)}
          </span>
        </div>
        <div className="rounded-3xl bg-white dark:bg-[#131A22] border border-slate-200 dark:border-white/8 p-3 sm:p-4 min-w-0">
          <span className="block text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 truncate">
            عدد المصاريف
          </span>
          <span className="mt-1 block text-xs sm:text-xl font-extrabold tabular-nums text-slate-900 dark:text-white">
            {stats.expenseCount}
          </span>
        </div>
        <div className="rounded-3xl bg-white dark:bg-[#131A22] border border-slate-200 dark:border-white/8 p-3 sm:p-4 min-w-0">
          <span className="block text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 truncate">
            المعدل
          </span>
          <span
            dir="ltr"
            className="mt-1 block text-xs sm:text-xl font-extrabold tabular-nums text-slate-900 dark:text-white truncate"
          >
            {formatDh(avgCentimes)}
          </span>
        </div>
      </section>

      {stats.expenseCount === 0 ? (
        <section className="rounded-3xl bg-white dark:bg-[#131A22] border border-slate-200 dark:border-white/8 p-10 text-center">
          <p className="text-sm font-bold text-slate-800 dark:text-slate-100">
            ما كايناش مصاريف فهاد الفترة
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            منين تسجلو مصاريف مشتركة أو فردية غتبان هنا الرسوم البيانية بالتفصيل.
          </p>
        </section>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Weekly / Monthly Spending Chart */}
          <section className="rounded-3xl bg-white dark:bg-[#131A22] border border-slate-200 dark:border-white/8 p-4 sm:p-5">
            <div className="flex items-center justify-between gap-3 mb-4">
              <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                تطور المصاريف
              </h3>
              <div className="flex items-center gap-1 rounded-xl bg-slate-100 dark:bg-[#0B0F14] p-1">
                <button
                  type="button"
                  onClick={() => setTrendMode('weekly')}
                  className={`min-h-[34px] rounded-lg px-2.5 text-xs font-bold ${
                    trendMode === 'weekly'
                      ? 'bg-white dark:bg-[#1B2430] text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  أسبوعي
                </button>
                <button
                  type="button"
                  onClick={() => setTrendMode('monthly')}
                  className={`min-h-[34px] rounded-lg px-2.5 text-xs font-bold ${
                    trendMode === 'monthly'
                      ? 'bg-white dark:bg-[#1B2430] text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  شهري
                </button>
              </div>
            </div>

            <div className="h-60 w-full" dir="ltr">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={trendData} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                  <CartesianGrid stroke={gridColor} vertical={false} />
                  <XAxis dataKey="label" tick={{ fill: axisColor, fontSize: 11 }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fill: axisColor, fontSize: 11 }} axisLine={false} tickLine={false} />
                  <Tooltip
                    contentStyle={tooltipStyle}
                    formatter={(value) => [`${Number(value ?? 0).toFixed(2)} DH`, 'المصاريف']}
                  />
                  <Bar dataKey="totalDh" fill="#10B981" radius={[8, 8, 0, 0]} maxBarSize={44} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>

          {/* Spending Per Person Chart */}
          <section className="rounded-3xl bg-white dark:bg-[#131A22] border border-slate-200 dark:border-white/8 p-4 sm:p-5">
            <div className="mb-4">
              <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                المصاريف حسب كل شخص
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                مقارنة بين شحال خلص وشحال استهلك شخصياً
              </p>
            </div>

            <div className="h-60 w-full" dir="ltr">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={stats.byPerson} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                  <CartesianGrid stroke={gridColor} vertical={false} />
                  <XAxis dataKey="nameAr" tick={{ fill: axisColor, fontSize: 12 }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fill: axisColor, fontSize: 11 }} axisLine={false} tickLine={false} />
                  <Tooltip
                    contentStyle={tooltipStyle}
                    formatter={(value, name) => [
                      `${Number(value ?? 0).toFixed(2)} DH`,
                      name === 'paidDh' ? 'اللي خلص' : 'حصته الشخصية',
                    ]}
                  />
                  <Bar dataKey="paidDh" name="paidDh" fill="#10B981" radius={[8, 8, 0, 0]} maxBarSize={32} />
                  <Bar dataKey="personalDh" name="personalDh" fill="#38BDF8" radius={[8, 8, 0, 0]} maxBarSize={32} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>

          {/* Spending by Category */}
          <section className="lg:col-span-2 rounded-3xl bg-white dark:bg-[#131A22] border border-slate-200 dark:border-white/8 p-4 sm:p-5">
            <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white mb-4">
              المصاريف حسب الفئة
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
              <div className="md:col-span-5 h-56 w-full" dir="ltr">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={stats.byCategory}
                      dataKey="amountDh"
                      nameKey="labelAr"
                      innerRadius={52}
                      outerRadius={84}
                      paddingAngle={3}
                    >
                      {stats.byCategory.map((entry) => (
                        <Cell key={entry.category} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={tooltipStyle}
                      formatter={(value) => [`${Number(value ?? 0).toFixed(2)} DH`, 'المبلغ']}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>

              <div className="md:col-span-7 space-y-3">
                {stats.byCategory.map((cat) => (
                  <div key={cat.category} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs sm:text-sm">
                      <span className="font-bold text-slate-800 dark:text-slate-100">
                        {cat.emoji} {cat.labelAr}
                      </span>
                      <span className="font-extrabold tabular-nums text-slate-900 dark:text-white" dir="ltr">
                        {formatDh(cat.amountCentimes)} · {cat.percentage}%
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-[#0B0F14]">
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${Math.max(4, cat.percentage)}%`,
                          backgroundColor: cat.color,
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </section>
        </div>
      )}
    </div>
  );
};
