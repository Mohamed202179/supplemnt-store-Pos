"use client";

// ============================================================
// محرّر الباكدج جوه الـ POS (جديد أو تعديل).
// بيقرا ويكتب في نفس جداول الموقع بنفس دوال المالك (lib/bundles.ts)، فاللي
// بيتحفظ هنا هو نفسه اللي الموقع بيعرضه — من غير أي خطوة نشر أو مزامنة.
// /bundles/new = باكدج جديد، /bundles/<id> = تعديل.
// ============================================================

import { useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { AlertCircle, Boxes, Check, Minus, Plus, Trash2 } from "lucide-react";
import PageHeader from "@/components/PageHeader";
import OwnerGate from "@/components/OwnerGate";
import BundleImages from "@/components/BundleImages";
import { formatEGP } from "@/lib/types";
import { opError } from "@/lib/ops";
import {
  bundleTitle,
  bundles,
  isMissingFn,
  partsValue,
  type Bundle,
  type BundleImage,
  type PickerProduct,
} from "@/lib/bundles";

const blank = (): Bundle => ({
  id: "",
  name_ar: "",
  name_en: "",
  description_ar: "",
  description_en: "",
  image_url: "",
  price: 0,
  is_active: true,
  parts_value: 0,
  items: [],
});

const toNum = (v: string): number => {
  const n = Number(String(v).replace(/[^0-9.]/g, ""));
  return Number.isFinite(n) ? n : 0;
};

const round2 = (n: number): number => Math.round(n * 100) / 100;

// رسالتنا إحنا (Error من غير code) بتظهر زي ما هي، ورسائل القاعدة العربي
// (RAISE EXCEPTION) بتيجي من opError.
function msgOf(e: unknown): string {
  const err = e as { code?: string; message?: string } | null;
  if (!err?.code && err?.message) return err.message;
  return opError(e);
}

function BundleEditor() {
  const params = useParams();
  const router = useRouter();
  const id = String(params?.id ?? "new");
  const isNew = id === "new";

  const [bundle, setBundle] = useState<Bundle | null>(null);
  const [images, setImages] = useState<BundleImage[] | null>(null);
  const [picker, setPicker] = useState<PickerProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [okMsg, setOkMsg] = useState("");
  const [needsSql, setNeedsSql] = useState(false);
  const [priceText, setPriceText] = useState("");
  const [discountText, setDiscountText] = useState("");
  const [q, setQ] = useState("");
  const [pickId, setPickId] = useState("");
  const [pickQty, setPickQty] = useState("1");

  useEffect(() => {
    let mounted = true;

    (async () => {
      setLoading(true);
      setErr("");

      try {
        const rows = await bundles.list();
        if (!mounted) return;

        const found = isNew ? null : rows.find((b) => b.id === id);
        if (!isNew && !found) {
          setBundle(null);
          setErr("الباكدج مش موجود — ممكن يكون اتحذف من الموقع.");
        } else {
          const b = found ?? blank();
          setBundle(b);
          setPriceText(b.price ? String(b.price) : "");
        }
      } catch (e) {
        if (!mounted) return;
        setBundle(blank());
        if (isMissingFn(e)) setNeedsSql(true);
        else setErr(msgOf(e));
      }

      try {
        const map = await bundles.images();
        if (mounted) setImages(map[id] ?? []);
      } catch {
        if (mounted) setImages(null);
      }

      if (mounted) setLoading(false);
    })();

    return () => {
      mounted = false;
    };
  }, [id, isNew]);

  useEffect(() => {
    bundles
      .picker()
      .then(setPicker)
      .catch(() => setPicker([]));
  }, []);

  const pv = bundle ? partsValue(bundle.items) : 0;
  const saving = bundle ? round2(pv - bundle.price) : 0;
  const savingPct = pv > 0 ? Math.round((saving / pv) * 100) : 0;

  const options = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const list = needle ? picker.filter((p) => p.search.includes(needle)) : picker;
    return list.slice(0, 200);
  }, [picker, q]);

  function setPrice(value: string) {
    setPriceText(value);
    setDiscountText("");
    setBundle((b) => (b ? { ...b, price: toNum(value) } : b));
    setOkMsg("");
  }

  // الخصم = فرق عن قيمة المنتجات. بنكتب أي واحد فيهم والتاني بيتحسب.
  function setDiscount(value: string) {
    setDiscountText(value);
    const price = Math.max(0, round2(pv - toNum(value)));
    setPriceText(price ? String(price) : "");
    setBundle((b) => (b ? { ...b, price } : b));
    setOkMsg("");
  }

  function discountPercent(pct: number) {
    setDiscountText("");
    const price = Math.max(0, round2(pv - (pv * pct) / 100));
    setPriceText(price ? String(price) : "");
    setBundle((b) => (b ? { ...b, price } : b));
    setOkMsg("");
  }

  // أي تغيير في المنتجات بيحدّث «قيمة المنتجات»، ولو الخصم مكتوب بالجنيه
  // السعر بيتحسب تاني على الأساس الجديد بدل ما يفضل على قيمة قديمة.
  function applyItems(nextItems: Bundle["items"]) {
    if (!bundle) return;
    const useDiscount = discountText.trim().length > 0;
    const price = useDiscount
      ? Math.max(0, round2(partsValue(nextItems) - toNum(discountText)))
      : bundle.price;
    if (useDiscount) setPriceText(price ? String(price) : "");
    setBundle({ ...bundle, items: nextItems, price });
    setOkMsg("");
  }

  function addPart() {
    if (!bundle || !pickId) return;
    const product = picker.find((p) => p.id === pickId);
    if (!product) return;

    const qty = Math.max(1, Math.round(toNum(pickQty) || 1));
    const exists = bundle.items.find((i) => i.product_id === product.id);
    applyItems(
      exists
        ? bundle.items.map((i) => (i.product_id === product.id ? { ...i, qty: i.qty + qty } : i))
        : [...bundle.items, { product_id: product.id, name: product.label, qty, price: product.price }]
    );

    setPickId("");
    setPickQty("1");
  }

  function setQty(productId: string, qty: number) {
    if (!bundle) return;
    applyItems(
      bundle.items.map((i) => (i.product_id === productId ? { ...i, qty: Math.max(1, qty) } : i))
    );
  }

  function removePart(productId: string) {
    if (!bundle) return;
    applyItems(bundle.items.filter((i) => i.product_id !== productId));
  }

  async function saveImages(next: BundleImage[]) {
    if (!bundle?.id) return;
    const saved = await bundles.saveImages(bundle.id, next);
    setImages(saved);
  }

  async function save() {
    if (!bundle) return;
    setErr("");
    setOkMsg("");

    if (!bundleTitle(bundle).trim() || !bundle.name_ar.trim()) {
      setErr("اكتب اسم الباكدج بالعربي");
      return;
    }
    if (!(bundle.price > 0)) {
      setErr("سعر الباكدج لازم يكون أكبر من صفر");
      return;
    }
    if (bundle.items.length === 0) {
      setErr("ضيف منتج واحد على الأقل جوه الباكدج");
      return;
    }

    setBusy(true);
    try {
      const mainImg =
        images?.find((i) => i.is_main)?.image_url || images?.[0]?.image_url || bundle.image_url || "";

      const result = await bundles.save({
        id: isNew ? null : bundle.id,
        name_ar: bundle.name_ar,
        name_en: bundle.name_en,
        description_ar: bundle.description_ar,
        description_en: bundle.description_en,
        image_url: mainImg,
        price: bundle.price,
        is_active: bundle.is_active,
        items: bundle.items.map((i) => ({ product_id: i.product_id, qty: i.qty })),
      });

      if (result?.noDescriptions) setNeedsSql(true);

      if (isNew && result?.id) {
        // بنفضل في نفس الشاشة على الباكدج الجديد عشان يرفع صوره على طول.
        router.replace(`/bundles/${result.id}`);
        return;
      }

      setOkMsg(
        bundle.is_active
          ? "اتحفظ، وهو ظاهر على الموقع دلوقتي"
          : "اتحفظ كمسودة — مش ظاهر على الموقع"
      );
    } catch (e) {
      if (isMissingFn(e)) {
        setNeedsSql(true);
        setErr("قاعدة البراند لسه مفيهاش دوال الباكدجات (ملف sql/24_web_bundles_pos.sql).");
      } else {
        setErr(msgOf(e));
      }
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!bundle?.id) return;
    if (!confirm(`تحذف «${bundleTitle(bundle)}»؟ الفواتير القديمة مش هتتأثر، بس الباكدج هيختفي من الموقع.`)) return;

    setBusy(true);
    setErr("");
    try {
      await bundles.remove(bundle.id);
      router.replace("/bundles");
    } catch (e) {
      setErr(msgOf(e));
      setBusy(false);
    }
  }

  if (loading) {
    return (
      <div>
        <PageHeader showBack fallbackHref="/bundles" title={isNew ? "باكدج جديد" : "الباكدج"} />
        <p className="py-10 text-center text-sm text-gray-400 dark:text-gray-500">جارِ التحميل...</p>
      </div>
    );
  }

  if (!bundle) {
    return (
      <div>
        <PageHeader showBack fallbackHref="/bundles" title="الباكدج" />
        <div className="p-4">
          <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{err || "الباكدج مش موجود"}</p>
          <Link href="/bundles" className="mt-3 inline-block text-sm font-bold text-brand-700 dark:text-brand-300">
            رجوع للقايمة
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        showBack
        fallbackHref={"/bundles"}
        title={isNew ? "باكدج جديد" : bundleTitle(bundle)}
        action={
          <button
            type="button"
            onClick={() => void save()}
            disabled={busy}
            className="rounded-full bg-brand-600 px-3 py-1.5 text-sm font-bold text-white disabled:opacity-50"
          >
            {busy ? "..." : "حفظ"}
          </button>
        }
      />

      <div className="space-y-3 p-4">
        {needsSql && (
          <p className="rounded-xl bg-amber-50 px-3 py-2 text-[11px] leading-5 text-amber-800 dark:bg-amber-500/10 dark:text-amber-300">
            قاعدة البراند لسه مفيهاش دوال الباكدجات. شغّل ملف sql/24_web_bundles_pos.sql مرة واحدة في SQL editor
            بتاع المشروع.
          </p>
        )}

        {/* ---------- الاسم والنشر ---------- */}
        <div className="space-y-3 rounded-2xl bg-white p-3 shadow-sm dark:bg-gray-900">
          <label className="block">
            <span className="text-xs font-bold text-gray-600 dark:text-gray-300">الاسم بالعربي</span>
            <input
              value={bundle.name_ar}
              onChange={(e) => {
                setBundle({ ...bundle, name_ar: e.target.value });
                setOkMsg("");
              }}
              placeholder="مثال: باكدج التأسيس"
              className="mt-1 w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100"
            />
          </label>

          <label className="block">
            <span className="text-xs font-bold text-gray-600 dark:text-gray-300">
              الاسم بالإنجليزي <span className="font-normal text-gray-400">(اختياري)</span>
            </span>
            <input
              value={bundle.name_en}
              dir="ltr"
              onChange={(e) => {
                setBundle({ ...bundle, name_en: e.target.value });
                setOkMsg("");
              }}
              className="mt-1 w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100"
            />
          </label>

          <label className="flex items-center justify-between gap-2 rounded-xl border border-gray-200 px-3 py-2.5 dark:border-gray-700">
            <span className="text-sm font-bold text-gray-700 dark:text-gray-200">
              {bundle.is_active ? "ظاهر على الموقع" : "مسودة — مش ظاهر على الموقع"}
            </span>
            <input
              type="checkbox"
              checked={bundle.is_active}
              onChange={(e) => {
                setBundle({ ...bundle, is_active: e.target.checked });
                setOkMsg("");
              }}
              className="h-5 w-5 accent-brand-600"
            />
          </label>
        </div>

        {/* ---------- السعر ---------- */}
        <div className="space-y-3 rounded-2xl bg-white p-3 shadow-sm dark:bg-gray-900">
          <p className="text-sm font-bold text-gray-900 dark:text-gray-100">السعر</p>

          <div className="grid grid-cols-2 gap-2">
            <label className="block">
              <span className="text-xs font-bold text-gray-600 dark:text-gray-300">سعر الباكدج</span>
              <input
                value={priceText}
                dir="ltr"
                inputMode="decimal"
                onChange={(e) => setPrice(e.target.value)}
                placeholder="0"
                className="mt-1 w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm font-bold dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100"
              />
            </label>

            <label className="block">
              <span className="text-xs font-bold text-gray-600 dark:text-gray-300">أو خصم (ج.م)</span>
              <input
                value={discountText}
                dir="ltr"
                inputMode="decimal"
                onChange={(e) => setDiscount(e.target.value)}
                placeholder="0"
                className="mt-1 w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100"
              />
            </label>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {[5, 10, 15, 20].map((pct) => (
              <button
                key={pct}
                type="button"
                onClick={() => discountPercent(pct)}
                className="rounded-full bg-gray-100 px-2.5 py-1 text-[11px] font-bold text-gray-700 dark:bg-gray-800 dark:text-gray-200"
              >
                خصم <span dir="ltr">{pct}%</span>
              </button>
            ))}
          </div>

          <div className="rounded-xl bg-gray-50 px-3 py-2 text-xs leading-6 text-gray-600 dark:bg-gray-800 dark:text-gray-300">
            قيمة المنتجات: <b>{formatEGP(pv)}</b>
            {" · "}العميل بيوفر:{" "}
            <b className={saving > 0 ? "text-green-700 dark:text-green-400" : "text-red-600"}>
              {formatEGP(saving)}
              {savingPct > 0 ? (
                <>
                  {" "}
                  (<span dir="ltr">{savingPct}%</span>)
                </>
              ) : (
                ""
              )}
            </b>
            {pv > 0 && saving <= 0 && (
              <span className="block text-[11px] text-red-600">
                السعر مش أقل من مجموع المنتجات — مفيش توفير يظهر على الموقع.
              </span>
            )}
          </div>
        </div>

        {/* ---------- المنتجات ---------- */}
        <div className="space-y-2 rounded-2xl bg-white p-3 shadow-sm dark:bg-gray-900">
          <p className="text-sm font-bold text-gray-900 dark:text-gray-100">المنتجات جواه</p>

          {bundle.items.length === 0 && (
            <p className="rounded-xl bg-gray-50 px-3 py-2 text-[11px] text-gray-500 dark:bg-gray-800 dark:text-gray-400">
              مفيش منتجات لسه — ضيف منتج واحد على الأقل.
            </p>
          )}

          {bundle.items.map((item) => (
            <div
              key={item.product_id}
              className="flex items-center gap-2 rounded-xl bg-gray-50 p-2 dark:bg-gray-800"
            >
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-bold text-gray-800 dark:text-gray-100">{item.name}</p>
                <p className="text-[11px] text-gray-500 dark:text-gray-400">
                  {formatEGP(item.price)} × {item.qty} = {formatEGP(round2(item.price * item.qty))}
                </p>
              </div>

              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  onClick={() => setQty(item.product_id, item.qty - 1)}
                  aria-label="قلّل الكمية"
                  className="rounded-lg bg-white p-1.5 text-gray-600 dark:bg-gray-900 dark:text-gray-300"
                >
                  <Minus className="h-3.5 w-3.5" />
                </button>
                <span className="w-6 text-center text-sm font-bold text-gray-800 dark:text-gray-100">
                  {item.qty}
                </span>
                <button
                  type="button"
                  onClick={() => setQty(item.product_id, item.qty + 1)}
                  aria-label="زوّد الكمية"
                  className="rounded-lg bg-white p-1.5 text-gray-600 dark:bg-gray-900 dark:text-gray-300"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => removePart(item.product_id)}
                  aria-label="شيل المنتج"
                  className="rounded-lg p-1.5 text-red-500"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))}

          <div className="space-y-2 rounded-xl border border-dashed border-gray-300 p-2 dark:border-gray-700">
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="دوّر على منتج…"
              className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2 text-xs dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100"
            />

            <div className="flex gap-2">
              <select
                value={pickId}
                onChange={(e) => setPickId(e.target.value)}
                className="min-w-0 flex-1 rounded-xl border border-gray-200 bg-white px-2 py-2 text-xs dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100"
              >
                <option value="">اختار منتج…</option>
                {options.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label} — {p.price}
                  </option>
                ))}
              </select>

              <input
                value={pickQty}
                dir="ltr"
                inputMode="numeric"
                onChange={(e) => setPickQty(e.target.value)}
                aria-label="الكمية"
                className="w-14 shrink-0 rounded-xl border border-gray-200 bg-white px-2 py-2 text-center text-xs dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100"
              />

              <button
                type="button"
                onClick={addPart}
                disabled={!pickId}
                className="flex shrink-0 items-center gap-1 rounded-xl bg-brand-600 px-3 py-2 text-xs font-bold text-white disabled:opacity-40"
              >
                <Plus className="h-4 w-4" />
                ضيف
              </button>
            </div>

            {picker.length === 0 && (
              <p className="text-[11px] text-gray-400">مفيش منتجات مفعّلة في المتجر.</p>
            )}
          </div>
        </div>

        {/* ---------- الصور ---------- */}
        <BundleImages bundleId={bundle.id || null} images={images} onChange={saveImages} />

        {/* ---------- الوصف ---------- */}
        <div className="space-y-3 rounded-2xl bg-white p-3 shadow-sm dark:bg-gray-900">
          <p className="text-sm font-bold text-gray-900 dark:text-gray-100">الوصف</p>

          <label className="block">
            <span className="text-xs font-bold text-gray-600 dark:text-gray-300">بالعربي</span>
            <textarea
              value={bundle.description_ar}
              onChange={(e) => {
                setBundle({ ...bundle, description_ar: e.target.value });
                setOkMsg("");
              }}
              rows={3}
              className="mt-1 w-full rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100"
            />
          </label>

          <label className="block">
            <span className="text-xs font-bold text-gray-600 dark:text-gray-300">
              بالإنجليزي <span className="font-normal text-gray-400">(اختياري)</span>
            </span>
            <textarea
              value={bundle.description_en}
              dir="ltr"
              onChange={(e) => {
                setBundle({ ...bundle, description_en: e.target.value });
                setOkMsg("");
              }}
              rows={3}
              className="mt-1 w-full rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100"
            />
          </label>
        </div>

        {err && (
          <p className="flex items-start gap-1.5 rounded-xl bg-red-50 px-3 py-2 text-xs font-semibold text-red-700 dark:bg-red-500/10 dark:text-red-300">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            {err}
          </p>
        )}

        {okMsg && (
          <p className="flex items-center gap-1.5 rounded-xl bg-green-50 px-3 py-2 text-xs font-bold text-green-700 dark:bg-green-500/10 dark:text-green-300">
            <Check className="h-4 w-4" />
            {okMsg}
          </p>
        )}

        <div className="flex items-center gap-2 pb-2">
          <button
            type="button"
            onClick={() => void save()}
            disabled={busy}
            className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-brand-600 py-3 text-sm font-bold text-white disabled:opacity-50"
          >
            <Boxes className="h-4 w-4" />
            {busy ? "جارِ الحفظ..." : "حفظ"}
          </button>

          {!isNew && (
            <button
              type="button"
              onClick={() => void remove()}
              disabled={busy}
              className="rounded-xl bg-red-50 px-4 py-3 text-sm font-bold text-red-600 disabled:opacity-50 dark:bg-red-500/10 dark:text-red-400"
            >
              حذف
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export default function BundlePage() {
  return (
    <OwnerGate>
      <BundleEditor />
    </OwnerGate>
  );
}
