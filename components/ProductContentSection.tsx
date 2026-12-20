"use client";

// ============================================================
// قسم «محتوى المنتج» في شاشة تعديل المنتج في الـ POS.
// بيحفظ على المنتج نفسه (المجموعة) — نفس مفتاح صور المجموعة — عشان المحتوى
// يبقى واحد لكل النكهات والأحجام، ويظهر على المتجر في صفحة المنتج.
//
// الترجمة: لو المالك كتب عربي وساب الإنجليزي فاضي (أو العكس)، السيرفر
// بيترجم ويحفظ (app/api/product-content). لو الترجمة فشلت، العربي بيتحفظ
// عادي والإنجليزي بيفضل فاضي، والشاشة بتقول إن الترجمة ما تمتش.
// ============================================================

import { useEffect, useState } from "react";
import { Check, Loader2 } from "lucide-react";
import { productContent, MAX_CONTENT_LEN, type ProductContent } from "@/lib/productContent";
import { EMPTY_CONTENT } from "@/lib/productContentTypes";
import { isMissingFn } from "@/lib/supabaseErrors";

// الحقول اللي ليها عربي وإنجليزي: المفتاح، الاسم، وعدد السطور.
const TEXT_FIELDS: { key: string; label: string; rows: number; hint?: string }[] = [
  { key: "description", label: "الوصف", rows: 4 },
];

export default function ProductContentSection({ productId }: { productId: string | null }) {
  const [content, setContent] = useState<ProductContent>({ ...EMPTY_CONTENT });
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState("");
  const [savedMsg, setSavedMsg] = useState("");
  const [warnMsg, setWarnMsg] = useState("");
  const [loadFailed, setLoadFailed] = useState(false);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    let live = true;
    setContent({ ...EMPTY_CONTENT });
    setDirty(false);
    setError("");
    setSavedMsg("");
    setWarnMsg("");
    setMissing(false);
    setLoadFailed(false);
    if (!productId) return;

    setLoading(true);
    productContent
      .get(productId)
      .then((c) => {
        if (live && c) setContent(c);
      })
      .catch((e) => {
        if (!live) return;
        // الدالة/الجدول مش موجود = ملف الـ SQL لسه ما اتشغّلش على البراند ده.
        if (isMissingFn(e)) setMissing(true);
        else setLoadFailed(true);
      })
      .finally(() => {
        if (live) setLoading(false);
      });

    return () => {
      live = false;
    };
  }, [productId]);

  function update(key: keyof ProductContent, value: string) {
    setContent((c) => ({ ...c, [key]: value }));
    setDirty(true);
    setSavedMsg("");
    setWarnMsg("");
  }

  async function save() {
    if (!productId || saving || loading || loadFailed || missing) return;
    setSaving(true);
    setError("");
    setSavedMsg("");
    setWarnMsg("");
    try {
      const r = await productContent.save(productId, content);
      setContent(r.saved);
      setDirty(false);
      setSavedMsg("المحتوى اتحفظ وبيظهر على المتجر.");
      if (r.failed.length) {
        setWarnMsg(
          `الترجمة ما تمتش لـ: ${r.failed.join("، ")}. النص الأصلي اتحفظ، والمتجر بيعرضه مؤقتًا بدل الترجمة الناقصة. جرّب تحفظ تاني، أو اكتب الترجمة بنفسك.`
        );
      } else if (r.translated.length) {
        setSavedMsg(`المحتوى اتحفظ، واتترجم أوتوماتيك: ${r.translated.join("، ")}.`);
      }
    } catch (e) {
      setError((e as { message?: string } | null)?.message || "تعذّر حفظ المحتوى، حاول مرة أخرى");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="rounded-xl border border-gray-200 bg-gray-50 p-3 dark:border-gray-700 dark:bg-gray-800">
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-gray-600 dark:text-gray-400">محتوى المنتج</span>
        {dirty && !saving && <span className="text-[11px] font-semibold text-amber-600">فيه تعديل لسه ما اتحفظش</span>}
      </div>

      <p className="mb-3 text-[11px] leading-5 text-gray-500 dark:text-gray-400">
        ده اللي بيظهر على المتجر في صفحة المنتج. بنبعت النص لخدمة ترجمة خارجية لو لغة ناقصة. بيتحفظ على المنتج نفسه، يعني كل النكهات والأحجام بتشترك فيه. لو كتبت
        عربي وسيبت الإنجليزي فاضي (أو العكس)، بيتترجم أوتوماتيك وقت الحفظ — وتقدر تعدّل الترجمة في أي وقت.
      </p>

      {!productId ? (
        <p className="rounded-lg bg-white p-3 text-xs text-gray-500 dark:bg-gray-900 dark:text-gray-400">
          احفظ المنتج الأول، وبعد كده تكتب محتواه هنا.
        </p>
      ) : missing ? (
        <p className="rounded-lg bg-amber-50 p-3 text-xs text-amber-800 dark:bg-amber-500/10 dark:text-amber-300">
          جدول محتوى المنتجات مش موجود في القاعدة. شغّل ملف supabase/migrations/0003_web_product_content.sql مرة واحدة،
          وبعدها القسم ده هيشتغل.
        </p>
      ) : loadFailed ? (
        <p role="alert" className="text-xs text-red-600">تعذّر تحميل المحتوى. افتح صفحة التعديل تاني قبل الحفظ.</p>
      ) : loading ? (
        <p className="flex items-center gap-2 text-xs text-gray-500 dark:text-gray-400">
          <Loader2 className="h-4 w-4 animate-spin" /> جارِ تحميل المحتوى...
        </p>
      ) : (
        <fieldset className="space-y-3" disabled={saving}>
          {TEXT_FIELDS.map((f) => (
            <div key={f.key}>
              <div className="mb-1 flex items-baseline justify-between">
                <span className="text-xs font-semibold text-gray-700 dark:text-gray-300">{f.label}</span>
                {f.hint && <span className="text-[11px] text-gray-400">{f.hint}</span>}
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                <label className="block">
                  <span className="mb-1 block text-[11px] font-semibold text-gray-500 dark:text-gray-400">عربي</span>
                  <textarea
                    value={content[`${f.key}_ar` as keyof ProductContent]}
                    onChange={(e) => update(`${f.key}_ar` as keyof ProductContent, e.target.value)}
                    rows={f.rows}
                    maxLength={MAX_CONTENT_LEN}
                    dir="rtl"
                    className="w-full rounded-lg border border-gray-200 bg-white p-2 text-sm text-gray-900 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100"
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[11px] font-semibold text-gray-500 dark:text-gray-400">
                    إنجليزي <span className="font-normal text-gray-400">(فاضي = يترجم أوتوماتيك)</span>
                  </span>
                  <textarea
                    value={content[`${f.key}_en` as keyof ProductContent]}
                    onChange={(e) => update(`${f.key}_en` as keyof ProductContent, e.target.value)}
                    rows={f.rows}
                    maxLength={MAX_CONTENT_LEN}
                    dir="ltr"
                    className="w-full rounded-lg border border-gray-200 bg-white p-2 text-sm text-gray-900 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100"
                  />
                </label>
              </div>
            </div>
          ))}

          {error && <p className="rounded-lg bg-red-50 p-2 text-xs text-red-600 dark:bg-red-500/10">{error}</p>}
          {savedMsg && (
            <p className="flex items-center gap-1 rounded-lg bg-green-50 p-2 text-xs font-semibold text-green-700 dark:bg-green-500/10 dark:text-green-300">
              <Check className="h-3.5 w-3.5" /> {savedMsg}
            </p>
          )}
          {warnMsg && (
            <p className="rounded-lg bg-amber-50 p-2 text-xs text-amber-800 dark:bg-amber-500/10 dark:text-amber-300">{warnMsg}</p>
          )}

          <button
            type="button"
            onClick={save}
            disabled={saving || (!dirty && !warnMsg)}
            className="w-full rounded-xl bg-brand-600 py-2.5 text-sm font-bold text-white shadow-sm active:bg-brand-700 disabled:opacity-50"
          >
            {saving ? "جارِ الحفظ والترجمة..." : "حفظ المحتوى"}
          </button>
        </fieldset>
      )}
    </div>
  );
          }
