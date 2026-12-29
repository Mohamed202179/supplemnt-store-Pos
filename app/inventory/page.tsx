"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase/client";
import { PRODUCT_COLS } from "@/lib/cols";
import { withProductCosts } from "@/lib/ownerCosts";
import { formatEGP, getStockStatus, Product, ProductGroup } from "@/lib/types";
import { useRole } from "@/components/RoleProvider";
import { loadState, saveState } from "@/lib/navState";
import {
  Bell,
  Plus,
  Database,
  Search,
  SlidersHorizontal,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ChevronDown,
  Package,
  PackageX,
  CheckCircle2,
  Clock,
  AlertCircle,
  CalendarX,
  Dumbbell,
  FlaskConical,
  Zap,
  Leaf,
  Tag,
  History,
} from "lucide-react";

// حالة شاشة المخزون (فلتر/بحث/قسم/مجموعات مفتوحة/سكرول) بتتحفظ عشان
// الرجوع من تفاصيل منتج يرجّعك لنفس المكان مش لقائمة من الأول.
const LIST_KEY = "pos:inventory:list";

type SavedList = {
  search: string;
  statusFilter: "all" | "low" | "expiring" | "available" | "out" | "expired";
  category: string;
  expanded: string[];
  scroll: number;
};

// مدة "قريب الانتهاء" على شاشة المخزون: ٩٠ يوم
const EXPIRING_DAYS = 90;

function daysLeft(expiryDate: string | null): number | null {
  if (!expiryDate) return null;
  return Math.ceil((new Date(expiryDate).getTime() - Date.now()) / (1000 * 60 * 60 * 24));
}

// تاريخ الصلاحية عدّى خلاص (والكمية لسه موجودة)
function isExpired(p: Product): boolean {
  const d = daysLeft(p.expiry_date);
  return d !== null && d < 0 && Number(p.current_stock) > 0;
}

function isExpiringSoon(p: Product): boolean {
  const d = daysLeft(p.expiry_date);
  return d !== null && d >= 0 && d <= EXPIRING_DAYS && Number(p.current_stock) > 0;
}

type Status = "available" | "expiring" | "low" | "out" | "expired";

function statusOf(p: Product): Status {
  // الأولوية: منتهي الصلاحية (بكمية) ← انتهى من المخزون ← منخفض ← قريب الانتهاء ← متوفر.
  if (isExpired(p)) return "expired";
  // مخزون صفر = حالة لوحدها «انتهى من المخزون»، ومش بتتحسب «مخزون منخفض».
  if (Number(p.current_stock) <= 0) return "out";
  if (getStockStatus(p) === "low") return "low";
  if (isExpiringSoon(p)) return "expiring";
  return "available";
}

// أيقونة شريحة القسم: بنختار على اسم القسم، ولو مش معروف بنستخدم أيقونة تصنيف
function CategoryIcon({ name }: { name: string }) {
  const n = name.toLowerCase();
  const cls = "h-3.5 w-3.5 shrink-0";
  if (/protein|whey|بروتين/.test(n)) return <Dumbbell className={cls} />;
  if (/creatine|كرياتين/.test(n)) return <FlaskConical className={cls} />;
  if (/pre|energy|طاقة|بري/.test(n)) return <Zap className={cls} />;
  if (/vitamin|فيتامين/.test(n)) return <Leaf className={cls} />;
  return <Tag className={cls} />;
}

export default function InventoryPage() {
  const { isOwner } = useRole(); // الكاشير مايشوفش أي أسعار شراء / تكلفة
  const [products, setProducts] = useState<Product[]>([]);
  const [groups, setGroups] = useState<ProductGroup[]>([]);
  const savedList = useRef<SavedList | null>(loadState<SavedList>(LIST_KEY)).current;
  const [search, setSearch] = useState(savedList?.search ?? "");
  const [statusFilter, setStatusFilter] = useState<"all" | "low" | "expiring" | "available" | "out" | "expired">(
    savedList?.statusFilter ?? "all"
  );
  const [category, setCategory] = useState<string>(savedList?.category ?? "all");
  const [showFilters, setShowFilters] = useState(false);
  const [loading, setLoading] = useState(true);
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(new Set(savedList?.expanded ?? []));
  const scrollRef = useRef(savedList?.scroll ?? 0);
  const scrollRestored = useRef(false);

  function persistList() {
    saveState(LIST_KEY, {
      search,
      statusFilter,
      category,
      expanded: Array.from(expandedGroups),
      scroll: scrollRef.current,
    });
  }

  useEffect(() => {
    persistList();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search, statusFilter, category, expandedGroups]);

  useEffect(() => {
    const onScroll = () => {
      scrollRef.current = window.scrollY;
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      persistList();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search, statusFilter, category, expandedGroups]);

  // رجوع السكرول بعد ما البيانات تتحمّل
  useEffect(() => {
    if (loading || scrollRestored.current) return;
    scrollRestored.current = true;
    const top = scrollRef.current;
    if (top > 0) {
      requestAnimationFrame(() => window.scrollTo({ top, behavior: "instant" as ScrollBehavior }));
    }
  }, [loading]);

  useEffect(() => {
    load();
  }, []);

  async function load() {
    setLoading(true);
    const [{ data: prods }, { data: grps }] = await Promise.all([
      (supabase as any)
        .from("products")
        .select(`${PRODUCT_COLS}, categories(name)`)
        .eq("is_active", true)
        .order("current_stock", { ascending: true }),
      supabase.from("product_groups").select("*, categories(name)").order("name"),
    ]);
    setProducts(await withProductCosts((prods ?? []) as unknown as Product[]));
    setGroups((grps ?? []) as ProductGroup[]);
    setLoading(false);
  }

  function toggleGroup(id: string) {
    setExpandedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function matchesStatusFilter(p: Product): boolean {
    if (statusFilter === "all") return true;
    if (statusFilter === "expiring") return isExpiringSoon(p);
    if (statusFilter === "low") return statusOf(p) === "low";
    if (statusFilter === "out") return statusOf(p) === "out";
    if (statusFilter === "expired") return statusOf(p) === "expired";
    return statusOf(p) === "available";
  }

  function matchesCategory(p: Product): boolean {
    if (category === "all") return true;
    return (p.categories?.name ?? "") === category;
  }

  const statusCounts = useMemo(() => {
    let low = 0;
    let expiring = 0;
    let available = 0;
    let out = 0;
    let expired = 0;
    for (const p of products) {
      const s = statusOf(p);
      if (s === "expired") expired++;
      else if (s === "out") out++;
      else if (s === "low") low++;
      else if (s === "expiring") expiring++;
      else available++;
    }
    return { low, expiring, available, out, expired, total: products.length };
  }, [products]);

  const totalValue = useMemo(
    () => products.reduce((sum, p) => sum + p.current_stock * p.purchase_price, 0),
    [products]
  );

  const lowPct = statusCounts.total > 0 ? (statusCounts.low / statusCounts.total) * 100 : 0;

  // شرائح الأقسام: الأقسام اللي فيها منتجات فعلًا، الأكثر عددًا الأول
  const categoryChips = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of products) {
      const name = p.categories?.name ?? "";
      if (!name) continue;
      counts.set(name, (counts.get(name) ?? 0) + 1);
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([name]) => name);
  }, [products]);

  // قيمة المخزون زي ما بتظهر على الكارت: الكمية × سعر الشراء.
  function stockValue(p: Product): number {
    return Number(p.current_stock) * Number(p.purchase_price);
  }

  const standaloneProducts = useMemo(
    () =>
      products
        .filter(
          (p) =>
            !p.group_id &&
            (!search || p.name.toLowerCase().includes(search.toLowerCase())) &&
            matchesStatusFilter(p) &&
            matchesCategory(p)
        ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [products, search, statusFilter, category]
  );

  const visibleGroups = useMemo(() => {
    return groups
      .map((g) => {
        const variants = products.filter(
          (p) => p.group_id === g.id && matchesStatusFilter(p) && matchesCategory(p)
        );
        const matches =
          !search ||
          g.name.toLowerCase().includes(search.toLowerCase()) ||
          variants.some((v) => v.name.toLowerCase().includes(search.toLowerCase()));
        return { group: g, variants, matches };
      })
      .filter((entry) => entry.variants.length > 0 && entry.matches);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groups, products, search, statusFilter, category]);

  // كل الصفوف في لستة واحدة بترتيب قيمة المخزون (الرقم اللي على الكارت) من الأعلى للأقل.
  // المجموعة قيمتها = مجموع قيم نسخها، وهو نفس الرقم اللي بيتعرض على كارت المجموعة.
  type Row =
    | { kind: "group"; key: string; value: number; group: ProductGroup; variants: Product[] }
    | { kind: "product"; key: string; value: number; product: Product };

  const rows = useMemo<Row[]>(() => {
    const list: Row[] = [
      ...visibleGroups.map(({ group, variants }) => ({
        kind: "group" as const,
        key: "g:" + group.id,
        value: variants.reduce((sum, v) => sum + stockValue(v), 0),
        group,
        variants,
      })),
      ...standaloneProducts.map((p) => ({
        kind: "product" as const,
        key: "p:" + p.id,
        value: stockValue(p),
        product: p,
      })),
    ];
    return list.sort((a, b) => b.value - a.value);
  }, [visibleGroups, standaloneProducts]);

  const isEmpty = standaloneProducts.length === 0 && visibleGroups.length === 0;

  function statusPill(s: Status) {
    if (s === "expired")
      return { label: "منتهي الصلاحية", cls: "bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300", Icon: CalendarX };
    if (s === "out")
      return { label: "انتهى من المخزون", cls: "bg-slate-100 text-slate-600 dark:bg-slate-500/20 dark:text-slate-300", Icon: PackageX };
    if (s === "low")
      return { label: "مخزون منخفض", cls: "bg-red-50 text-red-600 dark:bg-red-500/15 dark:text-red-300", Icon: AlertCircle };
    if (s === "expiring")
      return { label: "قريب الانتهاء", cls: "bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-300", Icon: Clock };
    return { label: "متوفر", cls: "bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-300", Icon: CheckCircle2 };
  }

  return (
    <div className="min-h-screen bg-[#f6f6fb] dark:bg-gray-950">
      {/* هيدر الشاشة */}
      <div className="px-4 pt-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1 text-right">
            <h1 className="text-xl font-extrabold text-gray-900 dark:text-gray-100">المخزون</h1>
            <p className="mt-0.5 text-[11px] text-gray-400 dark:text-gray-500">إدارة المنتجات والكميات</p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {isOwner && (
              <Link
                href="/products/new"
                className="flex items-center gap-1.5 whitespace-nowrap rounded-full bg-brand-600 px-3.5 py-2 text-xs font-bold text-white shadow-sm active:bg-brand-700"
              >
                <Plus className="h-3.5 w-3.5" />
                منتج جديد
              </Link>
            )}
            <Link
              href="/inventory"
              aria-label="التنبيهات"
              className="relative flex h-10 w-10 items-center justify-center rounded-full text-gray-700 dark:text-gray-200"
            >
              <Bell className="h-5 w-5" />
              {statusCounts.low + statusCounts.out + statusCounts.expired > 0 && (
                <span className="absolute -top-0.5 right-0 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold text-white">
                  {statusCounts.low + statusCounts.out + statusCounts.expired}
                </span>
              )}
            </Link>
          </div>
        </div>


      </div>

      <div className="space-y-3 px-4 pt-3 pb-24">
        {/* قيمة المخزون بسعر الشراء */}
        {isOwner && (
          <div className="relative overflow-hidden rounded-2xl border border-brand-100 bg-gradient-to-l from-white to-brand-50 p-4 dark:border-gray-800 dark:from-gray-900 dark:to-gray-900">
            <div className="flex items-center gap-3" dir="ltr">
              <div className="min-w-0 flex-1 text-right" dir="rtl">
                <p className="text-[11px] font-semibold text-gray-500 dark:text-gray-400">قيمة المخزون بسعر الشراء</p>
                <p className="mt-0.5 break-words text-2xl font-extrabold text-brand-700 dark:text-brand-300">
                  {formatEGP(totalValue)}
                </p>
                <p className="mt-0.5 text-[10px] text-gray-400 dark:text-gray-500">إجمالي قيمة المنتجات الحالية</p>
              </div>
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-brand-100 text-brand-700 dark:bg-brand-500/20 dark:text-brand-300">
                <Database className="h-5 w-5" />
              </span>
            </div>
            {/* زخرفة بدل صورة العلبة في التصميم */}
            <div className="pointer-events-none absolute -left-2 bottom-0 top-0 hidden w-24 items-center justify-center opacity-40 sm:flex">
              <Package className="h-16 w-16 text-brand-300" strokeWidth={1.2} />
            </div>
          </div>
        )}

        {/* كروت الحالة */}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          <button
            onClick={() => setStatusFilter(statusFilter === "out" ? "all" : "out")}
            className={`order-4 rounded-2xl px-1.5 py-2.5 text-center bg-slate-50 dark:bg-slate-500/10 ${statusFilter === "out" ? "ring-2 ring-slate-400" : ""}`}
          >
            <span className="mx-auto flex h-5 w-5 items-center justify-center rounded-full bg-slate-400 text-white">
              <PackageX className="h-3.5 w-3.5" />
            </span>
            <p className="mt-1 text-lg font-extrabold text-slate-600 dark:text-slate-300">{statusCounts.out}</p>
            <p className="whitespace-nowrap text-[10px] font-bold text-slate-600 dark:text-slate-300">انتهى من المخزون</p>
            <p className="mt-0.5 whitespace-nowrap text-[8px] text-gray-400 dark:text-gray-500">محتاج توريد</p>
          </button>
          <button
            onClick={() => setStatusFilter(statusFilter === "low" ? "all" : "low")}
            className={`order-3 rounded-2xl px-1.5 py-2.5 text-center bg-red-50 dark:bg-red-500/10 ${statusFilter === "low" ? "ring-2 ring-red-500" : ""}`}
          >
            <span className="mx-auto flex h-5 w-5 items-center justify-center rounded-full bg-red-500 text-white">
              <AlertCircle className="h-3.5 w-3.5" />
            </span>
            <p className="mt-1 text-lg font-extrabold text-red-600 dark:text-red-300">{statusCounts.low}</p>
            <p className="whitespace-nowrap text-[10px] font-bold text-red-600 dark:text-red-300">مخزون منخفض</p>
            <p className="mt-0.5 whitespace-nowrap text-[8px] text-gray-400 dark:text-gray-500">يحتاج لإعادة طلب</p>
          </button>
          <button
            onClick={() => setStatusFilter(statusFilter === "expiring" ? "all" : "expiring")}
            className={`order-2 rounded-2xl px-1.5 py-2.5 text-center bg-amber-50 dark:bg-amber-500/10 ${statusFilter === "expiring" ? "ring-2 ring-amber-500" : ""}`}
          >
            <span className="mx-auto flex h-5 w-5 items-center justify-center rounded-full bg-amber-500 text-white">
              <Clock className="h-3.5 w-3.5" />
            </span>
            <p className="mt-1 text-lg font-extrabold text-amber-700 dark:text-amber-300">{statusCounts.expiring}</p>
            <p className="whitespace-nowrap text-[10px] font-bold text-amber-700 dark:text-amber-300">قريب الانتهاء</p>
            <p className="mt-0.5 whitespace-nowrap text-[8px] text-gray-400 dark:text-gray-500">خلال {EXPIRING_DAYS} يوم</p>
          </button>
          <button
            onClick={() => setStatusFilter(statusFilter === "available" ? "all" : "available")}
            className={`order-1 rounded-2xl px-1.5 py-2.5 text-center bg-emerald-50 dark:bg-emerald-500/10 ${statusFilter === "available" ? "ring-2 ring-emerald-500" : ""}`}
          >
            <span className="mx-auto flex h-5 w-5 items-center justify-center rounded-full bg-emerald-500 text-white">
              <CheckCircle2 className="h-3.5 w-3.5" />
            </span>
            <p className="mt-1 text-lg font-extrabold text-emerald-700 dark:text-emerald-300">{statusCounts.available}</p>
            <p className="whitespace-nowrap text-[10px] font-bold text-emerald-700 dark:text-emerald-300">متوفر</p>
            <p className="mt-0.5 whitespace-nowrap text-[8px] text-gray-400 dark:text-gray-500">من إجمالي {statusCounts.total} منتج</p>
          </button>
          <button
            onClick={() => setStatusFilter(statusFilter === "expired" ? "all" : "expired")}
            className={`order-5 col-span-2 sm:col-span-1 rounded-2xl px-1.5 py-2.5 text-center bg-rose-50 dark:bg-rose-500/10 ${statusFilter === "expired" ? "ring-2 ring-rose-500" : ""}`}
          >
            <span className="mx-auto flex h-5 w-5 items-center justify-center rounded-full bg-rose-600 text-white">
              <CalendarX className="h-3.5 w-3.5" />
            </span>
            <p className="mt-1 text-lg font-extrabold text-rose-700 dark:text-rose-300">{statusCounts.expired}</p>
            <p className="whitespace-nowrap text-[10px] font-bold text-rose-700 dark:text-rose-300">منتهي الصلاحية</p>
            <p className="mt-0.5 whitespace-nowrap text-[8px] text-gray-400 dark:text-gray-500">مش للبيع</p>
          </button>
        </div>

        {/* نسبة المخزون المنخفض */}
        <button
          onClick={() => setStatusFilter(statusFilter === "low" ? "all" : "low")}
          className="flex w-full items-center gap-3 rounded-2xl bg-white p-3 text-right shadow-sm dark:bg-gray-900"
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-700 dark:bg-brand-500/20 dark:text-brand-300">
            <History className="h-4 w-4" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] font-semibold text-gray-500 dark:text-gray-400">نسبة المخزون المنخفض</p>
              <p className="text-xs font-extrabold text-brand-700 dark:text-brand-300">{lowPct.toFixed(1)}٪</p>
            </div>
            <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-gray-100 dark:bg-gray-800">
              <div className="h-full rounded-full bg-red-500" style={{ width: `${Math.min(100, Math.max(2, lowPct))}%` }} />
            </div>
          </div>
          <ChevronLeft className="h-4 w-4 shrink-0 text-gray-300" />
        </button>

        {/* بحث + فلتر */}
        <div className="flex items-center gap-2">
          <div className="flex min-w-0 flex-1 items-center gap-2 rounded-xl bg-white px-3 py-2.5 shadow-sm dark:bg-gray-900">
            <Search className="h-4 w-4 shrink-0 text-gray-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ابحث عن اسم المنتج أو الباركود..."
              className="min-w-0 flex-1 bg-transparent text-sm text-gray-800 outline-none placeholder:text-gray-400 dark:text-gray-100"
            />
          </div>
          <button
            onClick={() => setShowFilters((s) => !s)}
            aria-label="فلتر"
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl shadow-sm ${showFilters || statusFilter !== "all" ? "bg-brand-600 text-white" : "bg-white text-brand-700 dark:bg-gray-900 dark:text-brand-300"}`}
          >
            <SlidersHorizontal className="h-4 w-4" />
          </button>
        </div>

        {showFilters && (
          <div className="flex flex-wrap gap-2 rounded-xl bg-white p-2 shadow-sm dark:bg-gray-900">
            {([
              ["all", "الكل"],
              ["available", "متوفر"],
              ["expiring", "قريب الانتهاء"],
              ["low", "مخزون منخفض"],
              ["out", "انتهى من المخزون"],
              ["expired", "منتهي الصلاحية"],
            ] as const).map(([key, label]) => (
              <button
                key={key}
                onClick={() => setStatusFilter(key)}
                className={`rounded-full px-3 py-1.5 text-[11px] font-bold ${statusFilter === key ? "bg-brand-600 text-white" : "bg-gray-50 text-gray-600 dark:bg-gray-800 dark:text-gray-300"}`}
              >
                {label}
              </button>
            ))}
          </div>
        )}

        {/* شرائح الأقسام */}
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
          <button
            onClick={() => setCategory("all")}
            className={`flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-2 text-[11px] font-bold ${category === "all" ? "bg-brand-600 text-white" : "bg-white text-gray-700 dark:bg-gray-900 dark:text-gray-300"}`}
          >
            <Tag className="h-3.5 w-3.5" />
            الكل
          </button>
          {categoryChips.map((name) => (
            <button
              key={name}
              onClick={() => setCategory(category === name ? "all" : name)}
              className={`flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-2 text-[11px] font-bold ${category === name ? "bg-brand-600 text-white" : "bg-white text-gray-700 dark:bg-gray-900 dark:text-gray-300"}`}
            >
              <CategoryIcon name={name} />
              {name}
            </button>
          ))}
        </div>

        {loading ? (
          <p className="py-10 text-center text-sm text-gray-400">جارِ التحميل...</p>
        ) : isEmpty ? (
          <div className="py-10 text-center">
            <p className="text-sm text-gray-400">لا توجد منتجات</p>
            {isOwner && (
              <Link href="/products/new" className="mt-3 inline-block rounded-xl bg-brand-600 px-4 py-2 text-sm font-bold text-white">
                + إضافة أول منتج
              </Link>
            )}
          </div>
        ) : (
          <div className="space-y-2 md:grid md:grid-cols-2 md:gap-3 md:space-y-0">
            {rows.map((row) => {
              if (row.kind === "group") {
              const { group, variants } = row;
              const expanded = expandedGroups.has(group.id);
              const totalStock = variants.reduce((sum, v) => sum + v.current_stock, 0);
              const groupValue = variants.reduce((sum, v) => sum + v.current_stock * v.purchase_price, 0);
              const worst: Status = variants.some((v) => statusOf(v) === "expired")
                ? "expired"
                : variants.some((v) => statusOf(v) === "out")
                ? "out"
                : variants.some((v) => statusOf(v) === "low")
                ? "low"
                : variants.some((v) => statusOf(v) === "expiring")
                ? "expiring"
                : "available";
              const pill = statusPill(worst);
              return (
                <div key={group.id} className="overflow-hidden rounded-2xl bg-white shadow-sm dark:bg-gray-900">
                  <button onClick={() => toggleGroup(group.id)} className="flex w-full items-center gap-3 p-3 text-right" dir="ltr">
                    {group.image_url ? (
                      <img src={group.image_url} alt={group.name} className="h-14 w-14 shrink-0 rounded-xl border border-gray-100 object-cover dark:border-gray-800" />
                    ) : (
                      <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-gray-50 text-gray-300 dark:bg-gray-800 dark:text-gray-600">
                        <Package className="h-6 w-6" />
                      </div>
                    )}
                    <div className="min-w-0 flex-1 text-right" dir="rtl">
                      <p className="truncate text-sm font-bold text-gray-900 dark:text-gray-100">{group.name}</p>
                      <p className="mt-0.5 text-[11px] text-gray-400 dark:text-gray-500">
                        {group.brand || "-"} · {variants.length} طعم/حجم
                      </p>
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        <span className="flex items-center gap-1 rounded-full bg-gray-50 px-2 py-0.5 text-[10px] font-semibold text-gray-600 dark:bg-gray-800 dark:text-gray-300">
                          <CategoryIcon name={group.categories?.name ?? ""} />
                          {group.categories?.name || "بدون تصنيف"}
                        </span>
                      </div>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1" dir="rtl">
                      <span className={`flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${pill.cls}`}>
                        <pill.Icon className="h-3 w-3" />
                        {pill.label}
                      </span>
                      <p className="text-xs font-extrabold text-gray-800 dark:text-gray-200">{totalStock} عبوات</p>
                      {isOwner && <p className="text-[9px] text-gray-400 dark:text-gray-500">قيمة المخزون</p>}
                      {isOwner && <p className="text-xs font-extrabold text-brand-700 dark:text-brand-300">{formatEGP(groupValue)}</p>}
                    </div>
                    <span className="shrink-0 text-gray-300 dark:text-gray-600">
                      {expanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                    </span>
                  </button>

                  {expanded && (
                    <div className="space-y-2 border-t border-gray-100 p-3 dark:border-gray-800">
                      {variants.map((p) => {
                        const pill2 = statusPill(statusOf(p));
                        return (
                          <Link
                            key={p.id}
                            href={`/inventory/${p.id}`}
                            className="flex items-center gap-2 rounded-xl bg-gray-50 p-2.5 active:bg-gray-100 dark:bg-gray-800 dark:active:bg-gray-700"
                            dir="ltr"
                          >
                            {p.image_url ? (
                              <img src={p.image_url} alt={p.name} className="h-10 w-10 shrink-0 rounded-lg object-cover" />
                            ) : (
                              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white text-gray-300 dark:bg-gray-900">
                                <Package className="h-5 w-5" />
                              </div>
                            )}
                            <div className="min-w-0 flex-1 text-right" dir="rtl">
                              <p className="truncate text-xs font-bold text-gray-800 dark:text-gray-200">
                                {p.flavor || "-"} {p.size ? `· ${p.size}` : ""}
                              </p>
                              <div className="mt-1 flex flex-wrap items-center gap-1.5">
                                <span className={`flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[9px] font-bold ${pill2.cls}`}>
                                  {pill2.label}
                                </span>
                                <span className="text-[10px] font-bold text-gray-500 dark:text-gray-400">{p.current_stock} عبوات</span>
                                {isOwner && (
                                  <span className="text-[10px] font-bold text-brand-700 dark:text-brand-300">
                                    {formatEGP(p.current_stock * p.purchase_price)}
                                  </span>
                                )}
                              </div>
                            </div>
                            <ChevronRight className="h-3.5 w-3.5 shrink-0 text-gray-300" />
                          </Link>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
              }

              const p = row.product;
              const pill = statusPill(statusOf(p));
              const value = p.current_stock * p.purchase_price;
              return (
                <Link
                  key={p.id}
                  href={`/inventory/${p.id}`}
                  className="flex items-center gap-2 rounded-2xl bg-white p-2.5 shadow-sm active:bg-gray-50 dark:bg-gray-900 dark:active:bg-gray-800"
                  dir="ltr"
                >
                  {p.image_url ? (
                    <img src={p.image_url} alt={p.name} className="h-14 w-14 shrink-0 rounded-xl border border-gray-100 object-cover dark:border-gray-800" />
                  ) : (
                    <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-gray-50 text-gray-300 dark:bg-gray-800 dark:text-gray-600">
                      <Package className="h-6 w-6" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1 text-right" dir="rtl">
                    <p className="truncate text-[13px] font-bold leading-tight text-gray-900 dark:text-gray-100">{p.name}</p>
                    <p className="mt-0.5 truncate text-[10px] text-gray-400 dark:text-gray-500">
                      {p.brand || "-"}
                      {p.size ? ` · ${p.size}` : ""}
                    </p>
                    <div className="mt-1 flex flex-nowrap gap-1 overflow-hidden">
                      <span className="flex max-w-full shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-gray-50 px-2 py-0.5 text-[9px] font-semibold text-gray-600 dark:bg-gray-800 dark:text-gray-300">
                        <CategoryIcon name={p.categories?.name ?? ""} />
                        {p.categories?.name || "بدون تصنيف"}
                      </span>
                      {p.size && (
                        <span className="flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-gray-50 px-2 py-0.5 text-[9px] font-semibold text-gray-600 dark:bg-gray-800 dark:text-gray-300">
                          <Package className="h-2.5 w-2.5" />
                          {p.size}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex w-[84px] shrink-0 flex-col items-end gap-0.5" dir="rtl">
                    <span className={`flex items-center gap-1 whitespace-nowrap rounded-full px-1.5 py-0.5 text-[9px] font-bold ${pill.cls}`}>
                      <pill.Icon className="h-2.5 w-2.5" />
                      {pill.label}
                    </span>
                    <p className="text-[11px] font-extrabold text-gray-800 dark:text-gray-200">{p.current_stock} عبوات</p>
                    {isOwner && <p className="text-[8px] text-gray-400 dark:text-gray-500">قيمة المخزون</p>}
                    {isOwner && <p className="text-[11px] font-extrabold text-brand-700 dark:text-brand-300">{formatEGP(value)}</p>}
                  </div>
                  <ChevronLeft className="h-4 w-4 shrink-0 text-gray-300" />
                </Link>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
