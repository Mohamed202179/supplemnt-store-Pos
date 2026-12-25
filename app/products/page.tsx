
"use client";

import { Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { supabase } from "@/lib/supabase/client";
import { PRODUCT_COLS } from "@/lib/cols";
import { withProductCosts } from "@/lib/ownerCosts";
import { formatEGP, getStockStatus, Product, Category, ProductGroup } from "@/lib/types";
import PageHeader from "@/components/PageHeader";
import StockBadge from "@/components/StockBadge";
import OwnerGate from "@/components/OwnerGate";
import { ChevronUp, ChevronDown, ChevronLeft, ShoppingBag, Package, FolderOpen, Search, X } from "lucide-react";
import { uploadImageFile, MAX_IMAGE_BYTES } from "@/lib/uploadImage";
import { productImages, setSiteMainImage } from "@/lib/productImages";
import CategoryTile from "@/components/CategoryTile";

const NO_CATEGORY = "__none__";

// ============================================================
// بحث صفحة المنتجات (الشاشة اللي فيها تصنيفات): بيدوّر في اسم المنتج
// والماركة والنكهة والحجم والباركود واسم القسم، وكمان بيفهم أشهر الكلمات
// العربي لأن أسماء المنتجات في القاعدة إنجليزي (كرياتين → creatine...).
// ============================================================
const AR_SEARCH_ALIASES: Record<string, string> = {
  كرياتين: "creatine",
  بروتين: "protein whey",
  واي: "whey",
  امينو: "amino",
  امنيو: "amino",
  ايزو: "iso",
  كارب: "carbo carbohydrates",
  كاربوهيدرات: "carbohydrates carbo",
  بيتا: "beta alanine",
  الانين: "alanine",
  ارجينين: "arginine",
  كافيين: "caffeine",
  حرق: "fat burner lipo",
  فات: "fat burner",
  فيتامين: "vitamin",
  مالتى: "multi",
  مولتي: "multi",
  شيكر: "shaker",
  اكسسوار: "accessories",
  اكسسوارات: "accessories",
  مكمل: "supplement",
  مكملات: "supplement",
  جينر: "gainer mass",
  ماس: "mass",
};

const normSearch = (s: string) =>
  s
    .toLowerCase()
    .replace(/[\u064B-\u0652]/g, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

function productSearchHay(p: Product) {
  return normSearch(
    [p.name, p.brand ?? "", p.flavor ?? "", p.size ?? "", p.barcode ?? "", p.categories?.name ?? ""].join(" ")
  );
}

function matchesProductQuery(p: Product, q: string) {
  const words = normSearch(q).split(" ").filter(Boolean);
  if (!words.length) return true;
  const hay = productSearchHay(p);
  return words.every((w) => {
    if (hay.includes(w)) return true;
    const alias = AR_SEARCH_ALIASES[w];
    return alias ? alias.split(" ").some((a) => hay.includes(a)) : false;
  });
}

const categoryHref = (id: string) => `/products?category=${encodeURIComponent(id)}`;
// شاشة البحث مش تصنيف، بس بنخزّن حالتها بنفس طريقة التصنيفات تحت مفتاح خاص.
const SEARCH_VIEW = "__search__";
const searchHref = (q: string) => `/products?q=${encodeURIComponent(q)}`;
const returnKey = (id: string) => `pos:products:return:${id}`;
type ListState = { scroll: number; search: string; lowStockOnly: boolean; expanded: string[] };

function ProductsPageContent() {
  const [products, setProducts] = useState<Product[]>([]);
  const [groups, setGroups] = useState<ProductGroup[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [search, setSearch] = useState("");
  const [lowStockOnly, setLowStockOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [imageGroup, setImageGroup] = useState<string | null>(null);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [removeGroupImage, setRemoveGroupImage] = useState(false);
  const [savingGroupImage, setSavingGroupImage] = useState(false);
  const [groupImageError, setGroupImageError] = useState("");
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(new Set());

  const router = useRouter();
  const params = useSearchParams();
  // Category selection belongs to the URL so Back and reload both restore it.
  const viewCategoryId = params.get("category");
  // البحث في شاشة التصنيفات: الاستعلام في الـURL عشان الرجوع من شاشة المنتج
  // يرجع لنفس النتائج ونفس الكلمة مكتوبة.
  const searchParam = params.get("q") ?? "";
  const [pendingScroll, setPendingScroll] = useState<number | null>(null);
  const gridScrollYRef = useRef(0);
  const restoredSearchRef = useRef(false);

  useEffect(() => { void load(); }, []);

  // مزامنة مرة واحدة للصور اللي اتغيّرت في الـPOS قبل ما الصورة تبدأ تتكتب في
  // جدول صور الموقع. الصورة اللي في الـPOS أحدث من اللي المتجر بيعرضها = التغيير
  // ده عمره ما وصل للمتجر. بنرفعها أساسية مرة واحدة، وبعد كده المزامنة بتحصل
  // وقت الحفظ نفسه (ProductForm وحفظ صورة المجموعة).
  // المجموعات اللي أنواعها ليها صور مختلفة بتسيب صورتها العائلية زي ما هي.
  const syncedRef = useRef(false);
  useEffect(() => {
    if (loading || syncedRef.current || products.length === 0) return;
    syncedRef.current = true;
    const KEY = "pos:site-image-sync:v1";
    try { if (localStorage.getItem(KEY)) return; } catch { return; }
    void (async () => {
      try {
        const siteImages = await productImages.all();
        const stamp = (url: string) => {
          const head = (url || "").split("/").pop()!.split("-")[0];
          return /^[0-9]{13}$/.test(head) ? Number(head) : 0;
        };
        const byKey = new Map<string, Product[]>();
        for (const p of products) {
          const k = p.group_id ?? p.id;
          byKey.set(k, [...(byKey.get(k) ?? []), p]);
        }
        for (const [key, rows] of Array.from(byKey)) {
          const existing = siteImages[key] ?? [];
          // صورة واحدة بس في جدول الموقع = الصورة اللي اتنسخت وقت إنشاء المنتج،
          // مش جاليري اختاره المالك. الجاليري اللي فيه أكتر من صورة بيتساب زي ما هو.
          if (existing.length !== 1) continue;
          const photos = rows.map((r) => r.image_url).filter(Boolean) as string[];
          if (!photos.length) continue;
          if (rows.length > 1 && new Set(photos).size > 1) continue;
          const newest = [...photos].sort((a, b) => stamp(b) - stamp(a))[0];
          if (stamp(newest) <= stamp(existing[0].image_url)) continue;
          // بنستبدل الصورة الوحيدة نفسها (نفس خانة صورة المنتج، نسخة أقدم)،
          // فمفيش جاليري بيتغيّر ومفيش صورة زيادة بتتضاف.
          await setSiteMainImage(key, newest, []);
        }
        try { localStorage.setItem(KEY, "1"); } catch { /* private mode */ }
      } catch { /* الشبكة أو الصلاحية: نجرب تاني في الفتحة الجاية */ }
    })();
  }, [loading, products]);

  useLayoutEffect(() => {
    let saved: Partial<ListState> | null = null;
    // الرجوع لنتائج البحث: الكلمة في الـURL، والمكان في sessionStorage.
    // ولو رجع بزر رجوع الموبايل (من غير ?q) بنعتمد على المحفوظ لوحده.
    let storedSearch: Partial<ListState> | null = null;
    try {
      if (viewCategoryId) {
        const raw = sessionStorage.getItem(returnKey(viewCategoryId));
        if (raw) saved = JSON.parse(raw);
      } else {
        const raw = sessionStorage.getItem(returnKey(SEARCH_VIEW));
        if (raw) storedSearch = JSON.parse(raw);
        if (searchParam || storedSearch) saved = storedSearch;
      }
    } catch { /* Browser storage can be disabled. The URL still restores the view. */ }
    restoredSearchRef.current = !viewCategoryId && (!!searchParam || !!storedSearch);
    setSearch(
      viewCategoryId
        ? typeof saved?.search === "string" ? saved.search : ""
        : searchParam || (typeof storedSearch?.search === "string" ? storedSearch.search : "")
    );
    setLowStockOnly(saved?.lowStockOnly === true);
    setExpandedGroups(new Set(Array.isArray(saved?.expanded) ? saved.expanded : []));
    setPendingScroll(
      viewCategoryId || searchParam || storedSearch
        ? Number.isFinite(saved?.scroll) ? Math.max(0, saved!.scroll!) : 0
        : gridScrollYRef.current
    );
  }, [viewCategoryId, searchParam]);

  useLayoutEffect(() => {
    if (loading || pendingScroll === null) return;
    window.scrollTo({ top: pendingScroll, behavior: "instant" });
    let second = 0;
    const first = requestAnimationFrame(() => {
      second = requestAnimationFrame(() => {
        window.scrollTo({ top: pendingScroll, behavior: "instant" });
        if (viewCategoryId) {
          try {
            sessionStorage.removeItem(returnKey(viewCategoryId));
            sessionStorage.removeItem("pos:products:edit-origin");
          } catch { /* Optional state. */ }
        } else if (restoredSearchRef.current) {
          try {
            sessionStorage.removeItem(returnKey(SEARCH_VIEW));
            sessionStorage.removeItem("pos:products:edit-origin");
          } catch { /* Optional state. */ }
        }
        setPendingScroll(null);
      });
    });
    return () => { cancelAnimationFrame(first); cancelAnimationFrame(second); };
  }, [loading, pendingScroll, viewCategoryId]);

  function openCategory(id: string) {
    gridScrollYRef.current = window.scrollY;
    router.push(categoryHref(id), { scroll: false });
  }

  function saveListPosition(id: string, productId: string) {
    try {
      sessionStorage.setItem(returnKey(id), JSON.stringify({ scroll: window.scrollY, search, lowStockOnly, expanded: Array.from(expandedGroups) }));
      sessionStorage.setItem("pos:products:edit-origin", JSON.stringify({ productId, category: id }));
    } catch { /* URL still preserves the return target. */ }
  }

  function editHref(productId: string) {
    return `/products/${productId}/edit${viewCategoryId ? `?category=${encodeURIComponent(viewCategoryId)}` : ""}`;
  }

  // من نتائج البحث: بنحفظ الكلمة والمكان، والـURL بيمشي مع شاشة التعديل
  // عشان الحفظ أو الرجوع يرجعوا لنفس النتائج.
  function saveSearchPosition(productId: string) {
    try {
      sessionStorage.setItem(
        returnKey(SEARCH_VIEW),
        JSON.stringify({ scroll: window.scrollY, search, lowStockOnly, expanded: [] })
      );
      sessionStorage.setItem("pos:products:edit-origin", JSON.stringify({ productId, category: SEARCH_VIEW }));
    } catch { /* The URL still carries the query. */ }
  }

  function searchEditHref(productId: string) {
    const q = search.trim();
    return `/products/${productId}/edit?from=search${q ? `&q=${encodeURIComponent(q)}` : ""}`;
  }

  async function load() {
    setLoading(true);

    const [{ data: prods }, { data: grps }, { data: cats }] =
      await Promise.all([
        (supabase as any)
          .from("products")
          .select(`${PRODUCT_COLS}, categories(name)`)
          .eq("is_active", true)
          .order("created_at", { ascending: false }),
        supabase.from("product_groups").select("*, categories(name)").order("name"),
        supabase.from("categories").select("*").order("name"),
      ]);

    setProducts(await withProductCosts((prods ?? []) as unknown as Product[]));
    setGroups((grps ?? []) as ProductGroup[]);
    setCategories((cats ?? []) as Category[]);
    setLoading(false);
  }

  async function deactivate(id: string) {
    if (
      !confirm(
        "هل تريد إيقاف تفعيل هذا المنتج؟ لن يظهر في نقطة البيع بعد ذلك."
      )
    )
      return;

    await supabase.from("products").update({ is_active: false }).eq("id", id);
    load();
  }

  function editGroupImage(id: string | null) {
    setImageGroup(id);
    setImageFile(null);
    setRemoveGroupImage(false);
    setGroupImageError("");
  }

  async function saveGroupImage(group: ProductGroup) {
    if (savingGroupImage || (!imageFile && !removeGroupImage)) return;
    setSavingGroupImage(true);
    setGroupImageError("");
    try {
      let imageUrl: string | null = null;
      if (!removeGroupImage && imageFile) {
        const result = await uploadImageFile(imageFile);
        if (result.failed || !result.url) throw new Error("تعذّر رفع الصورة. جرّب تاني.");
        imageUrl = result.url;
      }
      // Change only this group's image reference; never delete storage objects.
      let update = supabase.from("product_groups").update({ image_url: imageUrl }).eq("id", group.id);
      update = group.image_url === null ? update.is("image_url", null) : update.eq("image_url", group.image_url);
      const { data, error } = await update.select("id,image_url").maybeSingle();
      if (error) throw new Error("تعذّر حفظ صورة المجموعة. التعديل ما اتسجّلش.");
      if (!data) throw new Error("صورة المجموعة اتغيّرت في مكان تاني. حدّث الصفحة وجرب تاني.");
      setGroups(previous => previous.map(item => item.id === group.id ? { ...item, image_url: data.image_url } : item));
      // صورة المجموعة دي بتتخزن في product_groups.image_url، والمتجر مش بيقرا
      // العمود ده خالص. فبنبعتها كمان كصورة أساسية في جدول صور الموقع للمجموعة
      // نفسها، عشان تبان على المتجر. لو فشلت مايوقفش حفظ الصورة في الـPOS.
      if (imageUrl) await setSiteMainImage(group.id, imageUrl).catch(() => {});
      editGroupImage(null);
    } catch (e) {
      setGroupImageError(e instanceof Error ? e.message : "تعذّر تعديل الصورة.");
    } finally {
      setSavingGroupImage(false);
    }
  }

  function toggleGroup(id: string) {
    setExpandedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  // ---------- Category grid ----------
  const categoryCounts = useMemo(() => {
    const counts = new Map<string, number>();
    let uncategorized = 0;

    for (const p of products) {
      if (p.category_id) {
        counts.set(p.category_id, (counts.get(p.category_id) ?? 0) + 1);
      } else {
        uncategorized++;
      }
    }

    return { counts, uncategorized };
  }, [products]);

  // ---------- Filtered list ----------
  function matchesSearchAndFilters(p: Product) {
    const matchesSearch =
      !search ||
      p.name.toLowerCase().includes(search.toLowerCase()) ||
      (p.brand ?? "").toLowerCase().includes(search.toLowerCase()) ||
      (p.barcode ?? "").includes(search);

    const matchesCategory =
      viewCategoryId === NO_CATEGORY
        ? !p.category_id
        : p.category_id === viewCategoryId;

    const matchesLowStock = !lowStockOnly || p.current_stock <= p.min_stock;

    return matchesSearch && matchesCategory && matchesLowStock;
  }

  const standaloneProducts = useMemo(
    () => products.filter((p) => !p.group_id && matchesSearchAndFilters(p)),
    [products, search, viewCategoryId, lowStockOnly]
  );

  const visibleGroups = useMemo(() => {
    return groups
      .map((g) => {
        const variants = products.filter((p) => p.group_id === g.id);
        const matchingVariants = variants.filter(matchesSearchAndFilters);

        return { group: g, variants, matchingVariants };
      })
      .filter(
        (entry) =>
          entry.variants.length > 0 && entry.matchingVariants.length > 0
      );
  }, [groups, products, search, viewCategoryId, lowStockOnly]);

  // نتائج البحث في شاشة التصنيفات: من كل الأقسام، مش من قسم واحد.
  const topSearchHits = useMemo(
    () =>
      viewCategoryId === null && search.trim()
        ? products.filter((p) => matchesProductQuery(p, search))
        : [],
    [products, search, viewCategoryId]
  );

  const isEmpty =
    standaloneProducts.length === 0 && visibleGroups.length === 0;

  const currentCategoryName =
    viewCategoryId === NO_CATEGORY
      ? "بدون تصنيف"
      : categories.find((c) => c.id === viewCategoryId)?.name ?? "";

  const topSearchResults = (
    <>
      <p className="text-xs font-semibold text-gray-500 dark:text-gray-400">
        {topSearchHits.length} {topSearchHits.length === 1 ? "نتيجة" : "نتائج"} لـ «{search.trim()}»
      </p>

      {topSearchHits.length === 0 ? (
        <p className="py-10 text-center text-sm text-gray-400 dark:text-gray-500">
          لا توجد منتجات مطابقة
        </p>
      ) : (
        <div className="space-y-2">
          {topSearchHits.map((p) => (
            <Link
              key={p.id}
              href={searchEditHref(p.id)}
              onClick={() => saveSearchPosition(p.id)}
              className="flex items-start gap-3 rounded-2xl bg-white p-3 shadow-sm active:bg-gray-50 dark:bg-gray-900 dark:active:bg-gray-800"
            >
              {p.image_url ? (
                <img
                  src={p.image_url}
                  alt={p.name}
                  className="h-14 w-14 shrink-0 rounded-xl border border-gray-100 object-cover dark:border-gray-800"
                />
              ) : (
                <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-gray-50 text-gray-300 dark:bg-gray-800 dark:text-gray-600">
                  <Package className="h-6 w-6" />
                </div>
              )}

              <div className="min-w-0 flex-1">
                <div className="flex items-start justify-between gap-2">
                  <p className="line-clamp-2 min-w-0 flex-1 font-bold leading-tight text-gray-900 dark:text-gray-100">
                    {p.name}
                  </p>
                  <StockBadge status={getStockStatus(p)} />
                </div>

                {(p.flavor || p.size) && (
                  <p className="mt-0.5 truncate text-xs text-gray-500 dark:text-gray-400">
                    {[p.flavor, p.size].filter(Boolean).join(" · ")}
                  </p>
                )}

                <p className="mt-0.5 truncate text-xs text-gray-400 dark:text-gray-500">
                  {p.categories?.name || "بدون تصنيف"}
                  {p.brand ? ` · ${p.brand}` : ""}
                  {p.barcode ? ` · ${p.barcode}` : ""}
                </p>

                <div className="mt-1 flex items-center justify-between text-sm">
                  <span className="text-gray-500 dark:text-gray-400">
                    الكمية:{" "}
                    <b className="text-gray-800 dark:text-gray-200">{p.current_stock}</b>
                  </span>
                  <span className="font-bold text-brand-700 dark:text-brand-300">
                    {formatEGP(p.selling_price)}
                  </span>
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </>
  );

  return (
    <div>
      <PageHeader
        showBack={viewCategoryId !== null}
        fallbackHref="/products"
        title={viewCategoryId === null ? "المنتجات" : currentCategoryName}
        action={
          <Link
            href="/products/new"
            className="rounded-full bg-brand-600 px-3 py-1.5 text-sm font-bold text-white"
          >
            + إضافة
          </Link>
        }
      />

      <div className="space-y-3 p-4">
        {viewCategoryId === null && (
          <div className="relative">
            <Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              inputMode="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ابحث عن منتج بالاسم أو الباركود..."
              aria-label="بحث في المنتجات"
              className="w-full rounded-xl border border-gray-200 bg-white px-10 py-3 text-sm shadow-sm focus:border-brand-500 focus:outline-none dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100"
            />
            {search !== "" && (
              <button
                type="button"
                onClick={() => {
                  setSearch("");
                  if (searchParam) router.replace("/products", { scroll: false });
                }}
                aria-label="مسح البحث"
                className="absolute left-2 top-1/2 -translate-y-1/2 rounded-full p-1.5 text-gray-400 active:bg-gray-100 dark:active:bg-gray-800"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        )}

        {loading ? (
          <p className="py-10 text-center text-sm text-gray-400 dark:text-gray-500">
            جارِ التحميل...
          </p>
        ) : viewCategoryId === null ? (
          search.trim() ? (
            topSearchResults
          ) : (
          // ---------- Category grid ----------
          <div className="grid grid-cols-2 gap-3">
            {categories.map((c) => (
              <button
                key={c.id}
                onClick={() => openCategory(c.id)}
                className="flex flex-col items-center gap-2 rounded-2xl bg-white p-4 text-center shadow-sm active:bg-gray-50 dark:bg-gray-900 dark:active:bg-gray-800"
              >
                <CategoryTile
                  name={c.name}
                  imageUrl={c.image_url}
                  size="h-20 w-20"
                  iconSize="h-14 w-14"
                />

                <span className="font-bold text-gray-900 dark:text-gray-100">
                  {c.name}
                </span>

                <span className="text-xs text-gray-400 dark:text-gray-500">
                  {categoryCounts.counts.get(c.id) ?? 0} منتج
                </span>
              </button>
            ))}

            {categoryCounts.uncategorized > 0 && (
              <button
                onClick={() => openCategory(NO_CATEGORY)}
                className="flex flex-col items-center gap-2 rounded-2xl bg-white p-4 text-center shadow-sm active:bg-gray-50 dark:bg-gray-900 dark:active:bg-gray-800"
              >
                <span className="flex h-20 w-20 items-center justify-center rounded-xl bg-gray-100 text-gray-500 dark:bg-gray-800 dark:text-gray-400">
                  <FolderOpen className="h-14 w-14" />
                </span>

                <span className="font-bold text-gray-900 dark:text-gray-100">
                  بدون تصنيف
                </span>

                <span className="text-xs text-gray-400 dark:text-gray-500">
                  {categoryCounts.uncategorized} منتج
                </span>
              </button>
            )}

            {categories.length === 0 &&
              categoryCounts.uncategorized === 0 && (
                <p className="col-span-2 py-10 text-center text-sm text-gray-400 dark:text-gray-500">
                  لا توجد تصنيفات أو منتجات بعد
                </p>
              )}
          </div>
          )
        ) : (
          // ---------- Products inside the selected category ----------
          <>
            <button
              onClick={() => router.replace("/products", { scroll: false })}
              className="flex items-center gap-1 text-xs font-semibold text-brand-600 dark:text-brand-300"
            >
              <ChevronLeft className="h-4 w-4 rotate-180" />
              كل التصنيفات
            </button>

            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="بحث بالاسم أو الماركة أو الباركود..."
              className="w-full rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-4 py-3 text-sm shadow-sm focus:border-brand-500 focus:outline-none dark:text-gray-100"
            />

            <label className="flex w-fit items-center gap-2 text-xs font-medium text-gray-600 dark:text-gray-400">
              <input
                type="checkbox"
                checked={lowStockOnly}
                onChange={(e) => setLowStockOnly(e.target.checked)}
                className="h-4 w-4 accent-brand-600"
              />
              عرض المخزون المنخفض فقط
            </label>

            {isEmpty ? (
              <p className="py-10 text-center text-sm text-gray-400 dark:text-gray-500">
                لا توجد منتجات مطابقة
              </p>
            ) : (
              <div className="space-y-2">
                {visibleGroups.map(({ group, variants }) => {
                  const expanded = expandedGroups.has(group.id);
                  const totalStock = variants.reduce(
                    (sum, v) => sum + v.current_stock,
                    0
                  );

                  return (
                    <div
                      key={group.id}
                      className="rounded-2xl bg-white dark:bg-gray-900 shadow-sm"
                    >
                      <button
                        onClick={() => toggleGroup(group.id)}
                        className="flex w-full items-center gap-3 p-3 text-right"
                      >
                        {group.image_url ? (
                          <img
                            src={group.image_url}
                            alt={group.name}
                            className="h-14 w-14 shrink-0 rounded-xl border border-gray-100 dark:border-gray-800 object-cover"
                          />
                        ) : (
                          <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-gray-50 dark:bg-gray-800 text-gray-300 dark:text-gray-600">
                            <ShoppingBag className="h-6 w-6" />
                          </div>
                        )}

                        <div className="min-w-0 flex-1">
                          <p className="truncate font-bold text-gray-900 dark:text-gray-100">
                            {group.name}
                          </p>

                          <p className="text-xs text-gray-400 dark:text-gray-500">
                            {group.categories?.name || "بدون تصنيف"}
                          </p>

                          <p className="mt-1 text-xs font-semibold text-brand-600 dark:text-brand-300">
                            {variants.length} طعم/حجم · إجمالي الكمية{" "}
                            {totalStock}
                          </p>
                        </div>

                        <span className="shrink-0 text-gray-300 dark:text-gray-600">
                          {expanded ? (
                            <ChevronUp className="h-4 w-4" />
                          ) : (
                            <ChevronDown className="h-4 w-4" />
                          )}
                        </span>
                      </button>

                      {expanded && (
                        <div className="space-y-2 border-t border-gray-100 dark:border-gray-800 p-3">
                          {imageGroup !== group.id ? (
                            <button type="button" onClick={() => editGroupImage(group.id)} disabled={savingGroupImage}
                              className="rounded-lg border border-brand-200 px-3 py-2 text-xs font-bold text-brand-700 dark:border-brand-800 dark:text-brand-300">
                              تعديل صورة المجموعة
                            </button>
                          ) : (
                            <fieldset disabled={savingGroupImage} className="space-y-3 rounded-xl border border-gray-200 p-3 dark:border-gray-700">
                              <legend className="px-1 text-xs font-bold">صورة المجموعة: {group.name}</legend>
                              <label className="block text-xs font-semibold">اختار صورة جديدة
                                <input type="file" accept="image/*" className="mt-2 block max-w-full text-xs" onChange={e => {
                                  const next = e.target.files?.[0] ?? null;
                                  setImageFile(null); setRemoveGroupImage(false); setGroupImageError("");
                                  if (next && (!next.type.startsWith("image/") || next.size > MAX_IMAGE_BYTES)) {
                                    setGroupImageError("اختار صورة حجمها ٥ ميجا أو أقل."); return;
                                  }
                                  setImageFile(next);
                                }} />
                              </label>
                              {group.image_url && <button type="button" aria-pressed={removeGroupImage} onClick={() => {
                                setRemoveGroupImage(!removeGroupImage); setGroupImageError("");
                              }} className="block rounded-lg bg-red-50 px-3 py-2 text-xs font-bold text-red-700">
                                {removeGroupImage ? "تراجع عن إزالة الصورة" : "إزالة الصورة الحالية"}
                              </button>}
                              {removeGroupImage && <p role="status" className="text-xs text-red-700 dark:text-red-300">الصورة هتتشال من المجموعة بعد الحفظ. صور الأنواع مش هتتغيّر.</p>}
                              {groupImageError && <p role="alert" className="text-xs text-red-600">{groupImageError}</p>}
                              <div className="flex gap-2">
                                <button type="button" disabled={!imageFile && !removeGroupImage} onClick={() => void saveGroupImage(group)}
                                  className="rounded-lg bg-brand-600 px-3 py-2 text-xs font-bold text-white disabled:opacity-50">{savingGroupImage ? "جارِ الحفظ…" : "حفظ صورة المجموعة"}</button>
                                <button type="button" onClick={() => editGroupImage(null)} className="px-3 py-2 text-xs font-semibold">إلغاء</button>
                              </div>
                            </fieldset>
                          )}
                          {variants.map((p) => (
                            <div
                              key={p.id}
                              className="rounded-xl bg-gray-50 dark:bg-gray-800 p-3"
                            >
                              <div className="flex items-start gap-3">
                                {p.image_url ? (
                                  <img
                                    src={p.image_url}
                                    alt={p.flavor ?? ""}
                                    className="h-11 w-11 shrink-0 rounded-lg border border-gray-100 dark:border-gray-700 object-cover"
                                  />
                                ) : (
                                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-white dark:bg-gray-900 text-gray-300 dark:text-gray-600">
                                    <Package className="h-5 w-5" />
                                  </div>
                                )}

                                <div className="min-w-0 flex-1">
                                  <div className="flex items-start justify-between gap-2">
                                    <p className="text-sm font-bold text-gray-800 dark:text-gray-200">
                                      {p.flavor || "-"}{" "}
                                      {p.size ? `· ${p.size}` : ""}
                                    </p>
                                    <StockBadge status={getStockStatus(p)} />
                                  </div>

                                  <div className="mt-1 flex items-center justify-between text-sm">
                                    <span className="text-gray-500 dark:text-gray-400">
                                      الكمية:{" "}
                                      <b className="text-gray-800 dark:text-gray-200">
                                        {p.current_stock}
                                      </b>
                                    </span>

                                    <span className="font-bold text-brand-700 dark:text-brand-300">
                                      {formatEGP(p.selling_price)}
                                    </span>
                                  </div>
                                </div>
                              </div>

                              <div className="mt-2 flex gap-2">
                                <Link
                                  href={editHref(p.id)}
                        onClick={() => viewCategoryId && saveListPosition(viewCategoryId, p.id)}
                                  className="flex-1 rounded-lg bg-white dark:bg-gray-900 py-2 text-center text-xs font-semibold text-gray-700 dark:text-gray-300 border border-gray-200 dark:border-gray-700"
                                >
                                  تعديل
                                </Link>

                                <button
                                  onClick={() => deactivate(p.id)}
                                  className="flex-1 rounded-lg bg-red-50 py-2 text-center text-xs font-semibold text-red-600"
                                >
                                  إيقاف
                                </button>
                              </div>
                            </div>
                          ))}

                          <Link
                            href={`/products/new?group=${group.id}${viewCategoryId ? `&category=${encodeURIComponent(viewCategoryId)}` : ""}`}
                            className="block w-full rounded-xl border-2 border-dashed border-brand-300 bg-brand-50 py-2.5 text-center text-xs font-bold text-brand-700"
                          >
                            + أضف طعم/حجم جديد لنفس المنتج
                          </Link>
                        </div>
                      )}
                    </div>
                  );
                })}

                {standaloneProducts.map((p) => (
                  <div
                    key={p.id}
                    className="rounded-2xl bg-white dark:bg-gray-900 p-3 shadow-sm"
                  >
                    <div className="flex items-start gap-3">
                      {p.image_url ? (
                        <img
                          src={p.image_url}
                          alt={p.name}
                          className="h-14 w-14 shrink-0 rounded-xl border border-gray-100 dark:border-gray-800 object-cover"
                        />
                      ) : (
                        <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-gray-50 dark:bg-gray-800 text-gray-300 dark:text-gray-600">
                          <Package className="h-6 w-6" />
                        </div>
                      )}

                      <div className="min-w-0 flex-1">
                        <p className="truncate font-bold text-gray-900 dark:text-gray-100">
                          {p.name}
                        </p>

                        <p className="text-xs text-gray-400 dark:text-gray-500">
                          {p.brand || "-"} {p.flavor ? `· ${p.flavor}` : ""}{" "}
                          {p.size ? `· ${p.size}` : ""}
                        </p>
                      </div>

                      <StockBadge status={getStockStatus(p)} />
                    </div>

                    <div className="mt-2 flex items-center justify-between border-t border-gray-100 dark:border-gray-800 pt-2 text-sm">
                      <span className="text-gray-500 dark:text-gray-400">
                        الكمية:{" "}
                        <b className="text-gray-800 dark:text-gray-200">
                          {p.current_stock}
                        </b>
                      </span>

                      <span className="font-bold text-brand-700 dark:text-brand-300">
                        {formatEGP(p.selling_price)}
                      </span>
                    </div>

                    <div className="mt-2 flex gap-2">
                      <Link
                        href={editHref(p.id)}
                        onClick={() => viewCategoryId && saveListPosition(viewCategoryId, p.id)}
                        className="flex-1 rounded-lg bg-gray-100 dark:bg-gray-800 py-2 text-center text-xs font-semibold text-gray-700 dark:text-gray-300"
                      >
                        تعديل
                      </Link>

                      <button
                        onClick={() => deactivate(p.id)}
                        className="flex-1 rounded-lg bg-red-50 py-2 text-center text-xs font-semibold text-red-600"
                      >
                        إيقاف
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

export default function ProductsPage() {
  return (
    <OwnerGate>
      <Suspense fallback={<PageHeader title="المنتجات" />}><ProductsPageContent /></Suspense>
    </OwnerGate>
  );
}
