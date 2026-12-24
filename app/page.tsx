
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Bell,
  Menu,
  TrendingUp,
  Wallet,
  Package,
  CreditCard,
  Receipt,
  AlertTriangle,
  CalendarClock,
  ShoppingCart,
  PackagePlus,
  UserPlus,
  ChevronLeft,
  Crown,
  ArrowUp,
  ArrowDown,
} from "lucide-react";
import { supabase } from "@/lib/supabase/client";
import { brand } from "@/lib/brand";
import { PRODUCT_COLS, SALE_COLS } from "@/lib/cols";
import { fetchProductCosts } from "@/lib/ownerCosts";
import { fetchMonthProfit } from "@/lib/monthProfit";
import { formatEGP, formatDate, Product, Sale } from "@/lib/types";
import { useLanguage } from "@/components/LanguageProvider";
import { useRole } from "@/components/RoleProvider";
import dynamic from "next/dynamic";
import type { DayPoint } from "@/components/SalesChart";
// الرسم البياني (recharts) بيتحمّل بعد ما الداشبورد يظهر: بياخد ~100 كيلو من
// المسار الحرج، ومش محتاجينه قبل أول رسم للصفحة.
const SalesChart = dynamic(() => import("@/components/SalesChart"), {
  ssr: false,
  loading: () => <div className="h-[180px] w-full animate-pulse rounded-xl bg-gray-100 dark:bg-gray-800" />,
});

interface DashboardData {
  todaySales: number;
  todayInvoices: number;
  inventoryValue: number;
  totalDebts: number;
  lowStockProducts: Product[];
  expiringProducts: Product[];
  recentSales: Sale[];
  monthProfit: number;
  monthExpenses: number;
  weekSeries: DayPoint[];
  yesterdaySales: number;
  topProducts: { name: string; qty: number; image: string | null }[];
  topCustomers: { name: string; total: number; invoices: number }[];
}

export default function DashboardPage() {
  const { t, lang } = useLanguage();
  const { isOwner } = useRole();
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [headerImageUrl, setHeaderImageUrl] = useState<string | null>(null);

  useEffect(() => {
    load();
    supabase
      .from("app_settings")
      .select("header_image_url")
      .eq("id", 1)
      .single()
      .then(({ data }) =>
        setHeaderImageUrl((data as any)?.header_image_url ?? null)
      );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lang]);

  async function load() {
    // الربح بيتقري من الـ view بتاعة المالك (للكاشير بترجّع صفر صفوف). في الـ legacy من جدول المبيعات.
    const costSalesTable = brand.mode === "v2" ? "owner_sale_costs" : "sales";
    setLoading(true);

    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);
    const startOfMonth = new Date(
      startOfDay.getFullYear(),
      startOfDay.getMonth(),
      1
    );
    const sevenDaysAgo = new Date(startOfDay);
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 6);
    // نافذة «الأكثر مبيعًا» بقت شهر (٣٠ يوم) مش أسبوع — زي حساب الموقع بالظبط.
    const thirtyDaysAgo = new Date(startOfDay);
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 29);

    // مبيعات النهاردة بتتقرا من نفس استعلام آخر 7 أيام (النهاردة جزء منهم)،
    // فمفيش طلب زيادة على القاعدة عشان رقم واحد.
    const [
      { data: products },
      { data: customers },
      { data: recentSales },
      monthData,
      { data: weekSales },
      { data: weekItems },
      { data: returnsData },
      productCosts,
      { data: weekProfitData },
      { data: returnsProfitData },
      { data: returnItemsData },
      { data: monthCustomerSales },
      { data: monthCustomerReturns },
    ] = await Promise.all([
      (supabase as any).from("products").select(PRODUCT_COLS).eq("is_active", true),
      supabase.from("customers").select("id, name, current_debt"),
      (supabase as any)
        .from("sales")
        .select(`${SALE_COLS}, customers(name)`)
        .order("created_at", { ascending: false })
        .limit(5),
      // ربح الشهر من نفس الدالة المشتركة مع شاشة /reports/profit — رقم واحد للاتنين
      fetchMonthProfit(
        startOfMonth,
        new Date(startOfMonth.getFullYear(), startOfMonth.getMonth() + 1, 1)
      ),
      supabase
        .from("sales")
        .select("total, created_at")
        .eq("status", "completed")
        .gte("created_at", sevenDaysAgo.toISOString()),
      // بنود آخر ٣٠ يوم (الأكثر مبيعًا هذا الشهر)
      supabase
        .from("sale_items")
        .select("product_name_snapshot, product_id, quantity, sales!inner(status, created_at)")
        .eq("sales.status", "completed")
        .gte("sales.created_at", thirtyDaysAgo.toISOString()),
      // المرتجعات (تتخصم من المبيعات والربح في يوم المرتجع)
      supabase
        .from("sale_returns")
        .select("net_value, created_at, sales!inner(status)")
        .eq("sales.status", "completed")
        .gte("created_at", (startOfMonth < sevenDaysAgo ? startOfMonth : sevenDaysAgo).toISOString()),
      fetchProductCosts(),
      // ربح آخر 7 أيام (للمالك فقط: للكاشير الـ view بترجّع صفر صفوف)
      supabase
        .from(costSalesTable)
        .select("profit, created_at")
        .eq("status", "completed")
        .gte("created_at", sevenDaysAgo.toISOString()),
      // الربح اللي اتلغى بسبب المرتجعات (views المالك مش موجودة في الـ legacy،
      // فمش بنبعت طلب بيرجع خطأ على الفاضي)
      brand.mode === "v2"
        ? supabase
            .from("owner_return_costs")
            .select("profit_reversed, created_at")
            .eq("sale_status", "completed")
            .gte("created_at", (startOfMonth < sevenDaysAgo ? startOfMonth : sevenDaysAgo).toISOString())
        : Promise.resolve({ data: [] as any[] }),
      // فواتير آخر ٣٠ يوم لأكثر العملاء شراءً (اسم العميل وصافي فواتيره)
      supabase
        .from("sales")
        .select("customer_id, customer_name_snapshot, total, created_at")
        .eq("status", "completed")
        .gte("created_at", thirtyDaysAgo.toISOString()),
      // مرتجعات آخر ٣٠ يوم مربوطة بالعميل (بتتخصم من صافي شرائه)
      supabase
        .from("sale_returns")
        .select("net_value, created_at, sales!inner(status, customer_id)")
        .eq("sales.status", "completed")
        .gte("created_at", thirtyDaysAgo.toISOString())
        .then((r: any) => (r?.error ? { data: [] as any[] } : r)),
      // الكميات المرتجعة آخر ٣٠ يوم (بتتخصم من الأكثر مبيعًا — نفس حساب الموقع).
      // لو الجدول مش موجود في قاعدة البراند، الطلب بيرجع خطأ والنتيجة فاضية، فالقسم
      // بيفضل يعرض المبيعات بس بدل ما يقع.
      supabase
        .from("sale_return_items")
        .select("product_name_snapshot, product_id, quantity, sale_returns!inner(created_at, sales!inner(status))")
        .eq("sale_returns.sales.status", "completed")
        .gte("sale_returns.created_at", thirtyDaysAgo.toISOString())
        .then((r: any) => (r?.error ? { data: [] as any[] } : r)),
    ]);

    const retRows = (returnsData ?? []) as any[];
    const retProfitRows = (returnsProfitData ?? []) as any[];
    const sumRet = (rows: any[], field: string) => rows.reduce((sum, r) => sum + Number(r[field]), 0);

    const todayRows = (weekSales ?? []).filter((s: any) => new Date(s.created_at) >= startOfDay);
    const todaySales =
      todayRows.reduce((sum: number, s: any) => sum + Number(s.total), 0) -
      sumRet(retRows.filter((r) => new Date(r.created_at) >= startOfDay), "net_value");
    const todayInvoices = todayRows.length;
    const allProducts = (products ?? []) as unknown as Product[];
    const inventoryValue = allProducts.reduce(
      (sum, p) => sum + (productCosts.get(p.id) ?? Number((p as any).purchase_price ?? 0)) * Number(p.current_stock),
      0
    );
    const totalDebts = (customers ?? []).reduce(
      (sum, c: any) => sum + Number(c.current_debt),
      0
    );
    const lowStockProducts = allProducts.filter(
      (p) => p.current_stock <= p.min_stock
    );

    const ninetyDaysFromNow = new Date();
    ninetyDaysFromNow.setDate(ninetyDaysFromNow.getDate() + 90);
    const expiringProducts = allProducts
      .filter(
        (p) =>
          p.expiry_date &&
          Number(p.current_stock) > 0 && // المنتج لازم يكون لسه موجود في المخزون
          new Date(p.expiry_date) <= ninetyDaysFromNow
      )
      .sort(
        (a, b) =>
          new Date(a.expiry_date!).getTime() -
          new Date(b.expiry_date!).getTime()
      );

    // صافي ربح الشهر ومصروفاته من الدالة المشتركة (نفس رقم شاشة التفصيل بالقرش)
    const monthProfit = monthData.netProfit;
    const monthExpenses = monthData.expensesTotal;

    const weekSeries: DayPoint[] = [];
    for (let i = 6; i >= 0; i--) {
      const day = new Date(startOfDay);
      day.setDate(day.getDate() - i);
      const key = day.toDateString();
      const dayRows = (weekSales ?? []).filter(
        (s: any) => new Date(s.created_at).toDateString() === key
      );
      const dayRet = retRows.filter((r) => new Date(r.created_at).toDateString() === key);
      const dayProfitRows = (weekProfitData ?? []).filter((s: any) => new Date(s.created_at).toDateString() === key);
      const dayRetProfit = retProfitRows.filter((r) => new Date(r.created_at).toDateString() === key);
      weekSeries.push({
        label: day.toLocaleDateString(
          lang === "ar" ? "ar-EG" : "en-US",
          { weekday: "short" }
        ),
        sales:
          dayRows.reduce((sum: number, s: any) => sum + Number(s.total), 0) - sumRet(dayRet, "net_value"),
        profit:
          dayProfitRows.reduce((sum: number, s: any) => sum + Number(s.profit), 0) - sumRet(dayRetProfit, "profit_reversed"),
      });
    }

    // أكثر 3 منتجات مبيعًا في آخر ٣٠ يوم، والمرتجع بيتخصم (نفس منطق الموقع).
    // لو الاستعلام فشل نعرض القسم فاضي بدل ما نكسر الداشبورد.
    const qtyByName = new Map<string, { qty: number; productId: string | null }>();
    const addQty = (name: string, qty: number, productId: string | null) => {
      if (!name) return;
      const cur = qtyByName.get(name) ?? { qty: 0, productId };
      cur.qty += qty;
      if (!cur.productId && productId) cur.productId = productId;
      qtyByName.set(name, cur);
    };
    for (const it of (weekItems ?? []) as any[]) {
      addQty(String(it.product_name_snapshot ?? ""), Number(it.quantity), it.product_id ?? null);
    }
    for (const it of (returnItemsData ?? []) as any[]) {
      addQty(String(it.product_name_snapshot ?? ""), -Number(it.quantity), it.product_id ?? null);
    }
    // صورة المنتج: بالـid الأول، ولو مش موجود بالاسم (الكتالوج محمّل أصلاً فوق)
    const imageById = new Map<string, string>();
    const imageByName = new Map<string, string>();
    for (const p of allProducts) {
      if (p.image_url) {
        imageById.set(p.id, p.image_url);
        imageByName.set(p.name, p.image_url);
      }
    }
    const topProducts = Array.from(qtyByName, ([name, v]) => ({
      name,
      qty: v.qty,
      image:
        (v.productId ? imageById.get(v.productId) : undefined) ??
        imageByName.get(name) ??
        null,
    }))
      .filter((p) => p.qty > 0)
      .sort((a, b) => b.qty - a.qty)
      .slice(0, 3);

    // أكثر 3 عملاء شراءً في آخر ٣٠ يوم: صافي المدفوع لكل عميل مسجّل (بعد خصم مرتجعه).
    // العملاء النقديين (بدون حساب) مستثنين لأن مفيش اسم يترتب عليه.
    const custNameById = new Map<string, string>();
    for (const c of (customers ?? []) as any[]) {
      if (c?.id) custNameById.set(String(c.id), String(c.name ?? ""));
    }
    const custAgg = new Map<string, { name: string; total: number; invoices: number }>();
    for (const row of (monthCustomerSales ?? []) as any[]) {
      const id = row.customer_id ? String(row.customer_id) : "";
      if (!id) continue;
      const cur = custAgg.get(id) ?? {
        name: custNameById.get(id) || String(row.customer_name_snapshot ?? "") || "—",
        total: 0,
        invoices: 0,
      };
      cur.total += Number(row.total);
      cur.invoices += 1;
      custAgg.set(id, cur);
    }
    for (const row of (monthCustomerReturns ?? []) as any[]) {
      const rel = Array.isArray(row.sales) ? row.sales[0] : row.sales;
      const id = rel?.customer_id ? String(rel.customer_id) : "";
      if (!id) continue;
      const cur = custAgg.get(id);
      if (!cur) continue;
      cur.total -= Number(row.net_value);
    }
    const topCustomers = Array.from(custAgg.values())
      .filter((c) => c.total > 0)
      .sort((a, b) => b.total - a.total)
      .slice(0, 3);
    const yesterdaySales = weekSeries[5]?.sales ?? 0;

    setData({
      todaySales,
      todayInvoices,
      inventoryValue,
      totalDebts,
      lowStockProducts,
      expiringProducts,
      recentSales: (recentSales ?? []) as Sale[],
      monthProfit,
      monthExpenses,
      weekSeries,
      yesterdaySales,
      topProducts,
      topCustomers,
    });
    setLoading(false);
  }

  const alertCount = data
    ? data.lowStockProducts.length + data.expiringProducts.length
    : 0;

  const locale = lang === "ar" ? "ar-EG" : "en-US";
  const pctSign = lang === "ar" ? "٪" : "%";
  const diffPct =
    data && data.yesterdaySales > 0
      ? ((data.todaySales - data.yesterdaySales) / data.yesterdaySales) * 100
      : null;
  return (
    <div className="min-w-0">
      <div
        className={`relative overflow-hidden px-3 pt-2 text-white sm:px-4 sm:pt-3 md:mx-4 md:mt-4 md:rounded-2xl ${
          isOwner ? "pb-16 sm:pb-20" : "pb-2 sm:pb-5"
        }`}
        style={{
          backgroundImage: headerImageUrl
            ? `linear-gradient(to bottom, rgb(var(--brand-darker) / 0.55), rgb(var(--brand-darker) / 0.88)), url('${headerImageUrl}')`
            : "linear-gradient(135deg, rgb(var(--brand-darker)), rgb(var(--brand-600)))",
          backgroundSize: "cover",
          backgroundPosition: "center",
        }}
      >
        <div className="flex min-w-0 items-center justify-between gap-2">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <img
              src={brand.icon192}
              alt={brand.shortName}
              className="h-8 w-8 shrink-0 rounded-xl object-cover sm:h-9 sm:w-9"
            />
            <div className="min-w-0">
              <p className="truncate text-sm font-bold leading-tight">
                {brand.shortName}
              </p>
              {brand.tagline && (
                <p className="text-[10px] leading-tight opacity-70">
                  {brand.tagline}
                </p>
              )}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-3">
            <Link
              href="/inventory"
              aria-label={t("stat_inventory_value")}
              className="relative flex h-9 w-8 items-center justify-center"
            >
              <Bell className="h-5 w-5" />
              {alertCount > 0 && (
                <span className="absolute right-0 top-0 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold text-white">
                  {alertCount}
                </span>
              )}
            </Link>
            <Link
              href="/more"
              aria-label="Menu"
              className="flex h-9 w-8 items-center justify-center"
            >
              <Menu className="h-5 w-5" />
            </Link>
          </div>
        </div>

        <p className="mt-2 text-sm opacity-90 sm:mt-3">
          {t("dashboard_welcome")} 👋
        </p>
        <h1 className="break-words text-lg font-bold sm:text-xl">
          {brand.name}
        </h1>
      </div>

      <div
        className={`relative min-w-0 space-y-2 px-3 sm:space-y-3 sm:px-4 ${
          isOwner ? "-mt-12 sm:-mt-14" : "mt-2 sm:mt-3 md:mt-4"
        }`}
      >
        {loading || !data ? (
          <div className="rounded-2xl bg-white p-5 text-center text-sm text-gray-400 shadow-sm dark:bg-gray-900 dark:text-gray-500 sm:p-6">
            {t("loading")}
          </div>
        ) : (
          <>
            {/* بطاقة مبيعات اليوم (للمالك) */}
            {isOwner && (
              <Link
                href="/sales/history"
                className="block min-w-0 rounded-2xl bg-white p-4 shadow-lg active:bg-gray-50 dark:bg-gray-900 dark:active:bg-gray-800"
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-gray-500 dark:text-gray-400">
                    {t("stat_today_sales")}
                  </p>
                  {diffPct !== null && (
                    <span
                      className={`inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[11px] font-bold ${
                        diffPct >= 0
                          ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300"
                          : "bg-red-100 text-red-600 dark:bg-red-500/20 dark:text-red-300"
                      }`}
                    >
                      {diffPct >= 0 ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />}
                      {Math.abs(Math.round(diffPct)).toLocaleString(locale)}
                      {pctSign} {t("dash_vs_yesterday")}
                    </span>
                  )}
                </div>
                <p className="mt-1 break-words text-3xl font-extrabold leading-tight text-gray-900 dark:text-gray-100">
                  {formatEGP(data.todaySales, lang)}
                </p>
                <div className="mt-1 flex items-center justify-between gap-2">
                  <p className="min-w-0 text-xs text-gray-500 dark:text-gray-400">
                    {data.todayInvoices} {t("stat_invoices_suffix")} · {t("dash_yesterday")}{" "}
                    {formatEGP(data.yesterdaySales, lang)}
                  </p>
                  <Sparkline values={data.weekSeries.map((d) => d.sales)} />
                </div>
              </Link>
            )}

            {/* الأزرار السريعة */}
            <div className="grid min-w-0 gap-2">
              <Link
                href="/sales"
                className="flex min-w-0 w-full items-center justify-center gap-2 rounded-2xl bg-brand-600 px-3 py-4 text-center text-base font-bold text-white shadow-sm active:bg-brand-700"
              >
                <ShoppingCart className="h-5 w-5 shrink-0" />
                <span className="break-words">{t("btn_new_sale")}</span>
              </Link>
              <div className={`grid min-w-0 gap-2 ${isOwner ? "grid-cols-2" : "grid-cols-1"}`}>
                {isOwner && (
                  <Link
                    href="/purchases/new"
                    className="flex min-w-0 items-center justify-center gap-2 rounded-2xl border-2 border-brand-600 bg-white px-3 py-3 text-center text-sm font-bold text-brand-700 active:bg-brand-50 dark:border-brand-400 dark:bg-gray-800 dark:text-brand-300 dark:active:bg-gray-700"
                  >
                    <PackagePlus className="h-5 w-5 shrink-0" />
                    <span className="break-words">{t("btn_new_purchase")}</span>
                  </Link>
                )}
                <Link
                  href="/customers?new=1"
                  className="flex min-w-0 items-center justify-center gap-2 rounded-2xl border-2 border-brand-600 bg-white px-3 py-3 text-center text-sm font-bold text-brand-700 active:bg-brand-50 dark:border-brand-400 dark:bg-gray-800 dark:text-brand-300 dark:active:bg-gray-700"
                >
                  <UserPlus className="h-5 w-5 shrink-0" />
                  <span className="break-words">{t("btn_new_customer")}</span>
                </Link>
              </div>
            </div>

            {/* شريط التنبيهات (للمالك) */}
            {isOwner && alertCount > 0 && (
              <Link
                href="/inventory"
                className="flex min-w-0 items-center justify-between gap-2 rounded-2xl bg-amber-50 px-3 py-3 text-xs font-semibold text-amber-800 shadow-sm dark:bg-amber-500/10 dark:text-amber-300 sm:text-sm"
              >
                <span className="flex min-w-0 items-center gap-2">
                  <AlertTriangle className="h-5 w-5 shrink-0" />
                  <span className="break-words">
                    {[
                      data.lowStockProducts.length > 0
                        ? `${data.lowStockProducts.length.toLocaleString(locale)} ${t("alert_low_short")}`
                        : null,
                      data.expiringProducts.length > 0
                        ? `${data.expiringProducts.length.toLocaleString(locale)} ${t("alert_expiring_short")}`
                        : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </span>
                <ChevronLeft className="h-4 w-4 shrink-0" />
              </Link>
            )}

            {/* كروت الأرقام (للمالك) */}
            {isOwner && (
              <div className="grid min-w-0 grid-cols-2 gap-2 sm:gap-3 md:grid-cols-4">
                <IconStatCard
                  href="/reports/profit"
                  icon={<Wallet className="h-5 w-5" />}
                  iconClass="bg-green-50 text-green-700 dark:bg-green-500/20 dark:text-green-300"
                  label={t("stat_month_profit")}
                  value={formatEGP(data.monthProfit, lang)}
                  valueClass={data.monthProfit < 0 ? "text-red-600 dark:text-red-400" : undefined}
                />
                <IconStatCard
                  href="/expenses"
                  icon={<Receipt className="h-5 w-5" />}
                  iconClass="bg-blue-50 text-blue-700 dark:bg-blue-500/20 dark:text-blue-300"
                  label={t("stat_month_expenses")}
                  value={formatEGP(data.monthExpenses, lang)}
                />
                <IconStatCard
                  href="/inventory"
                  icon={<Package className="h-5 w-5" />}
                  iconClass="bg-purple-50 text-purple-700 dark:bg-purple-500/20 dark:text-purple-300"
                  label={t("stat_inventory_value")}
                  value={formatEGP(data.inventoryValue, lang)}
                />
                <IconStatCard
                  href="/debts"
                  icon={<CreditCard className="h-5 w-5" />}
                  iconClass="bg-orange-50 text-orange-700 dark:bg-orange-500/20 dark:text-orange-300"
                  label={t("stat_total_debts")}
                  value={formatEGP(data.totalDebts, lang)}
                />
              </div>
            )}

            {isOwner && (
              <section className="min-w-0 rounded-2xl bg-white p-3 shadow-sm dark:bg-gray-900 sm:p-4">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-sm font-bold text-gray-900 dark:text-gray-100">
                    المبيعات والأرباح
                  </h2>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]">
                    <span className="flex items-center gap-1 text-gray-500 dark:text-gray-400">
                      <span className="h-2 w-2 shrink-0 rounded-full bg-brand-600 dark:bg-brand-400" />
                      المبيعات
                    </span>
                    <span className="flex items-center gap-1 text-gray-500 dark:text-gray-400">
                      <span className="h-2 w-2 shrink-0 rounded-full bg-amber-500" />
                      الأرباح
                    </span>
                  </div>
                </div>
                <div className="min-w-0">
                  <SalesChart data={data.weekSeries} />
                </div>
              </section>
            )}

            {/* الأكثر مبيعًا + أكثر العملاء شراءً (للمالك) — جنب بعض على الشاشات الكبيرة */}
            {isOwner && (data.topProducts.length > 0 || data.topCustomers.length > 0) && (
            <div className="grid min-w-0 gap-2 sm:gap-3 md:grid-cols-2">
              {data.topProducts.length > 0 && (
                <section className="min-w-0 rounded-2xl bg-white p-3 shadow-sm dark:bg-gray-900 sm:p-4">
                  <h2 className="mb-3 text-sm font-bold text-gray-900 dark:text-gray-100">
                    {t("section_top_products")}
                  </h2>
                  <Podium
                    locale={locale}
                    items={data.topProducts.map((p) => ({
                      name: p.name,
                      value: `${p.qty.toLocaleString(locale, { maximumFractionDigits: 2 })} ${t("units_suffix")}`,
                      image: p.image,
                    }))}
                  />
                </section>
              )}

              {data.topCustomers.length > 0 && (
                <section className="min-w-0 rounded-2xl bg-white p-3 shadow-sm dark:bg-gray-900 sm:p-4">
                  <h2 className="mb-3 text-sm font-bold text-gray-900 dark:text-gray-100">
                    {t("section_top_customers")}
                  </h2>
                  <Podium
                    locale={locale}
                    items={data.topCustomers.map((c) => ({
                      name: c.name,
                      value: formatEGP(c.total, lang),
                      image: null,
                    }))}
                  />
                </section>
              )}
            </div>
            )}

            <section className="min-w-0 rounded-2xl bg-white p-3 shadow-sm dark:bg-gray-900 sm:p-4">
              <h2 className="mb-2 text-sm font-bold text-gray-900 dark:text-gray-100">
                {t("section_recent_sales")}
              </h2>

              {data.recentSales.length === 0 ? (
                <p className="py-4 text-center text-sm text-gray-400 dark:text-gray-400">
                  {t("no_sales_yet")}
                </p>
              ) : (
                <ul className="divide-y divide-gray-100 dark:divide-gray-800">
                  {data.recentSales.map((s) => (
                    <li key={s.id}>
                      <Link
                        href={`/sales/${s.id}`}
                        className="flex min-w-0 items-center gap-2 py-3 text-sm sm:gap-3"
                      >
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gray-50 text-gray-400 dark:bg-gray-800 dark:text-gray-500">
                          <Receipt className="h-4 w-4" />
                        </span>

                        <div className="min-w-0 flex-1">
                          <p className="truncate font-medium text-gray-800 dark:text-gray-200">
                            {s.customers?.name ||
                              s.customer_name_snapshot ||
                              t("cash_customer")}{" "}
                            {s.status === "cancelled" && (
                              <span className="text-xs text-red-500">
                                {t("cancelled_label")}
                              </span>
                            )}
                          </p>
                          <p className="text-xs text-gray-400 dark:text-gray-500">
                            {formatDate(s.created_at)}
                          </p>
                        </div>

                        <span className="shrink-0 text-right text-xs font-bold text-gray-900 dark:text-gray-100 sm:text-sm">
                          {formatEGP(s.total, lang)}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}

              <Link
                href="/sales/history"
                className="mt-2 block py-2 text-center text-xs font-semibold text-brand-600 dark:text-brand-300"
              >
                {t("view_all_sales")}
              </Link>
            </section>
          </>
        )}
      </div>
    </div>
  );
}

function Sparkline({ values }: { values: number[] }) {
  const w = 96;
  const h = 30;
  const max = Math.max(...values, 1);
  const pts = values
    .map((v, i) => `${(i / Math.max(values.length - 1, 1)) * w},${h - 3 - (v / max) * (h - 6)}`)
    .join(" ");
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true" className="shrink-0">
      <polyline
        points={pts}
        fill="none"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="stroke-brand-600 dark:stroke-brand-500"
      />
    </svg>
  );
}

function IconStatCard({
  href,
  icon,
  iconClass,
  label,
  value,
  sub,
  valueClass,
}: {
  href: string;
  icon: React.ReactNode;
  iconClass: string;
  label: string;
  value: string;
  sub?: string;
  valueClass?: string;
}) {
  return (
    <Link
      href={href}
      className="block min-w-0 rounded-2xl bg-white p-3 shadow-sm active:bg-gray-50 dark:bg-gray-900 dark:active:bg-gray-800 sm:p-4"
    >
      <span
        className={`flex h-8 w-8 items-center justify-center rounded-xl sm:h-9 sm:w-9 ${iconClass}`}
      >
        {icon}
      </span>

      <p className="mt-2 break-words text-xs text-gray-500 dark:text-gray-400">
        {label}
      </p>

      <p
        className={`mt-0.5 break-words text-sm font-bold text-gray-900 dark:text-gray-100 sm:text-base ${valueClass ?? ""}`}
      >
        {value}
      </p>

      {sub && (
        <p className="mt-0.5 break-words text-[11px] text-gray-400 dark:text-gray-500">
          {sub}
        </p>
      )}
    </Link>
  );
}

// منصة التتويج (شكل موحّد لكارت الأكثر مبيعًا وكارت أكثر العملاء شراءً):
// الأول في النص وأكبر وعليه تاج، التاني على يمينه، التالت على شماله.
// dir=ltr مثبّت عشان الترتيب الهندسي يفضل نفسه في العربي والإنجليزي.
const PODIUM_STYLES = [
  {
    ring: "h-[92px] w-[92px] border-[3px] border-brand-600 dark:border-brand-400",
    pod: "h-[112px] bg-gradient-to-b from-brand-500 to-brand-700",
    rank: "text-2xl",
    name: "text-[11px]",
    avatar: "text-2xl",
  },
  {
    ring: "h-16 w-16 border-2 border-brand-200 dark:border-brand-700",
    pod: "h-[92px] bg-gradient-to-b from-brand-400 to-brand-600",
    rank: "text-xl",
    name: "text-[10px]",
    avatar: "text-lg",
  },
  {
    ring: "h-16 w-16 border-2 border-brand-200 dark:border-brand-700",
    pod: "h-[78px] bg-gradient-to-b from-brand-300 to-brand-500",
    rank: "text-xl",
    name: "text-[10px]",
    avatar: "text-lg",
  },
];

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "؟";
  if (parts.length === 1) return parts[0].slice(0, 2);
  return `${parts[0][0]}${parts[1][0]}`;
}

function Podium({
  items,
  locale,
}: {
  items: { name: string; value: string; image: string | null }[];
  locale: string;
}) {
  return (
    <div dir="ltr" className="mx-auto flex max-w-[420px] items-end justify-center gap-1.5">
      {[2, 0, 1].map((slot) => {
        const p = items[slot];
        if (!p) return <div key={`gap-${slot}`} className="min-w-0 flex-1" />;
        const st = PODIUM_STYLES[slot];
        return (
          <div key={p.name} className="flex min-w-0 flex-1 flex-col items-center justify-end">
            {slot === 0 ? (
              <Crown className="mb-1 h-4 w-4 text-brand-600 dark:text-brand-400" />
            ) : (
              <span className="mb-1 block h-4 w-4" />
            )}
            <div
              className={`flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-white shadow-sm dark:bg-gray-800 ${st.ring}`}
            >
              {p.image ? (
                <img
                  src={p.image}
                  alt={p.name}
                  className="h-full w-full object-contain p-1.5"
                />
              ) : (
                <span
                  className={`select-none font-black text-brand-600 dark:text-brand-300 ${st.avatar}`}
                >
                  {initials(p.name)}
                </span>
              )}
            </div>
            <div
              className={`mt-2 flex w-full flex-col items-center rounded-t-xl px-1 pb-2 pt-1.5 text-white ${st.pod}`}
            >
              <span className={`font-black leading-none ${st.rank}`}>
                {(slot + 1).toLocaleString(locale)}
              </span>
              <span
                className={`mt-1 h-7 w-full overflow-hidden text-center font-extrabold leading-tight ${st.name}`}
              >
                {p.name}
              </span>
              <span className="mt-0.5 w-full truncate text-center text-[10px] font-bold text-white/85">
                {p.value}
              </span>
            </div>
          </div>
        );
      })}
    </div>
  );
}
