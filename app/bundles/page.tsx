"use client";

// ============================================================
// الباكدجات — قايمة الباكدجات اللي على الموقع، من جوه الـ POS.
// الباكدج = كذا منتج بيتباعوا مع بعض بسعر واحد. نفس جداول الموقع، فأي
// باكدج بيتعمل هنا بيظهر على الموقع في نفس اللحظة، وأي تعديل من الموقع
// بيبان هنا أول ما تفتح الشاشة.
// مالك فقط (OwnerGate + دوال القاعدة نفسها بتتحقق من platform.is_owner).
// ============================================================

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Boxes, Plus, RefreshCw, Trash2 } from "lucide-react";
import PageHeader from "@/components/PageHeader";
import OwnerGate from "@/components/OwnerGate";
import { formatEGP } from "@/lib/types";
import {
  bundleTitle,
  bundles,
  isMissingFn,
  type Bundle,
  type BundleImage,
} from "@/lib/bundles";

function BundlesPageContent() {
  const [rows, setRows] = useState<Bundle[] | null>(null);
  const [imgs, setImgs] = useState<Record<string, BundleImage[]> | null>(null);
  const [err, setErr] = useState("");
  const [needsSql, setNeedsSql] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setErr("");
    try {
      setRows(await bundles.list());
      setNeedsSql(false);
    } catch (e) {
      setRows([]);
      if (isMissingFn(e)) {
        setNeedsSql(true);
      } else {
        setErr((e as { message?: string } | null)?.message || "تعذّر تحميل الباكدجات");
      }
    }

    // الصور لوحدها: لو الجدول لسه مش موجود بنكمّل من غير صور.
    try {
      setImgs(await bundles.images());
    } catch {
      setImgs(null);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  function mainImage(b: Bundle): string {
    const list = imgs?.[b.id] ?? [];
    return (list.find((x) => x.is_main) ?? list[0])?.image_url || b.image_url;
  }

  async function remove(b: Bundle) {
    if (!confirm(`تحذف «${bundleTitle(b)}»؟ الفواتير القديمة مش هتتأثر، بس الباكدج هيختفي من الموقع.`)) return;
    setBusyId(b.id);
    setErr("");
    try {
      await bundles.remove(b.id);
      await load();
    } catch (e) {
      setErr((e as { message?: string } | null)?.message || "تعذّر حذف الباكدج");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div>
      <PageHeader
        showBack
        fallbackHref={"/more"}
        title="الباكدجات"
        action={
          <Link
            href="/bundles/new"
            className="flex items-center gap-1 rounded-full bg-brand-600 px-3 py-1.5 text-sm font-bold text-white"
          >
            <Plus className="h-4 w-4" />
            باكدج
          </Link>
        }
      />

      <div className="space-y-3 p-4">
        <p className="rounded-xl bg-brand-50 px-3 py-2 text-[11px] leading-5 text-brand-800 dark:bg-brand-500/10 dark:text-brand-200">
          نفس باكدجات الموقع: اللي بتعمله هنا بيظهر على الموقع على طول، واللي بيتعمل على الموقع بيبان هنا.
        </p>

        {needsSql && (
          <p className="rounded-xl bg-amber-50 px-3 py-2 text-[11px] leading-5 text-amber-800 dark:bg-amber-500/10 dark:text-amber-300">
            قاعدة البراند لسه مفيهاش دوال الباكدجات. شغّل ملف sql/24_web_bundles_pos.sql مرة واحدة في SQL editor بتاع
            المشروع، وبعدها الشاشة دي هتشتغل.
          </p>
        )}

        {rows === null ? (
          <p className="py-10 text-center text-sm text-gray-400 dark:text-gray-500">جارِ التحميل...</p>
        ) : rows.length === 0 ? (
          <div className="rounded-2xl border-2 border-dashed border-gray-200 p-8 text-center dark:border-gray-700">
            <Boxes className="mx-auto h-10 w-10 text-gray-300 dark:text-gray-600" />
            <p className="mt-2 text-sm font-bold text-gray-700 dark:text-gray-200">مفيش باكدجات لسه</p>
            <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
              اعمل أول باكدج: اختار المنتجات والكميات، حدد السعر، وارفع صورة.
            </p>
            <Link
              href="/bundles/new"
              className="mt-3 inline-flex items-center gap-1 rounded-xl bg-brand-600 px-4 py-2 text-sm font-bold text-white"
            >
              <Plus className="h-4 w-4" />
              باكدج جديد
            </Link>
          </div>
        ) : (
          <div className="space-y-2">
            {rows.map((b) => {
              const img = mainImage(b);
              return (
                <div
                  key={b.id}
                  className="flex items-center gap-2 rounded-2xl bg-white p-2 shadow-sm dark:bg-gray-900"
                >
                  <Link href={`/bundles/${b.id}`} className="flex min-w-0 flex-1 items-center gap-3 p-1">
                    {img ? (
                      <img
                        src={img}
                        alt=""
                        className="h-14 w-14 shrink-0 rounded-xl border border-gray-100 object-cover dark:border-gray-800"
                      />
                    ) : (
                      <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-gray-50 text-gray-300 dark:bg-gray-800 dark:text-gray-600">
                        <Boxes className="h-6 w-6" />
                      </div>
                    )}

                    <div className="min-w-0 flex-1">
                      <p className="truncate font-bold text-gray-900 dark:text-gray-100">{bundleTitle(b)}</p>
                      <p className="text-xs text-gray-400 dark:text-gray-500">
                        {b.items.length} منتج · قيمة المنتجات {formatEGP(b.parts_value)}
                      </p>
                      <div className="mt-1 flex items-center gap-2">
                        <span className="text-sm font-bold text-brand-700 dark:text-brand-300">
                          {formatEGP(b.price)}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            b.is_active
                              ? "bg-green-100 text-green-800 dark:bg-green-500/15 dark:text-green-300"
                              : "bg-gray-200 text-gray-600 dark:bg-gray-700 dark:text-gray-300"
                          }`}
                        >
                          {b.is_active ? "ظاهر على الموقع" : "مسودة"}
                        </span>
                      </div>
                    </div>
                  </Link>

                  <button
                    type="button"
                    onClick={() => void remove(b)}
                    disabled={busyId === b.id}
                    aria-label="احذف الباكدج"
                    className="shrink-0 rounded-xl p-2.5 text-red-500 disabled:opacity-40"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {err && <p className="text-xs font-semibold text-red-600">{err}</p>}

        {rows && rows.length > 0 && (
          <button
            type="button"
            onClick={() => void load()}
            className="mx-auto flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold text-gray-500 dark:text-gray-400"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            حدّث القايمة
          </button>
        )}
      </div>
    </div>
  );
}

export default function BundlesPage() {
  return (
    <OwnerGate>
      <BundlesPageContent />
    </OwnerGate>
  );
}
