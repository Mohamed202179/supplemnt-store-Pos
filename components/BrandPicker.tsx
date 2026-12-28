"use client";

// ============================================================
// اختيار الماركة في شاشة المنتج (إضافة وتعديل).
// القايمة بتتقرا من الماركات المستخدمة فعلاً في جدول المنتجات (products.brand)،
// وبنفس النص اللي بيتحفظ في المنتج — مفيش جدول ماركات جديد ومفيش أي تغيير
// في طريقة الحفظ، عشان المتجر والـPOS يفضلوا شغالين زي ما هم.
// الماركات المتشابهة (Zoomad Labs / Zoomad labs) بتظهر زي ما هي — التنضيف
// قراره هو، مش قرار الشاشة.
// ============================================================

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, Plus, Search, X } from "lucide-react";
import { supabase } from "@/lib/supabase/client";

export default function BrandPicker({
  value,
  onChange,
}: {
  value: string;
  onChange: (next: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [brands, setBrands] = useState<string[]>([]);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const boxRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  // ماركات المنتجات: نص فاضي أو مكرر بالظبط بيتشال، والباقي زي ما هو.
  useEffect(() => {
    let live = true;
    supabase
      .from("products")
      .select("brand")
      .then(({ data }) => {
        if (!live) return;
        const seen = new Set<string>();
        const list: string[] = [];
        for (const row of (data ?? []) as { brand: string | null }[]) {
          const b = (row.brand ?? "").trim();
          if (!b || seen.has(b)) continue;
          seen.add(b);
          list.push(b);
        }
        list.sort((a, b) => a.localeCompare(b, "ar"));
        setBrands(list);
        setLoading(false);
      });
    return () => {
      live = false;
    };
  }, []);

  // قفل القايمة لو ضغط بره أو Escape.
  useEffect(() => {
    if (!open) return;
    function onDown(e: MouseEvent | TouchEvent) {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onDown);
    document.addEventListener("touchstart", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("touchstart", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  useEffect(() => {
    if (open) searchRef.current?.focus();
  }, [open]);

  const q = query.trim();
  const shown = useMemo(() => {
    if (!q) return brands;
    const lower = q.toLowerCase();
    return brands.filter((b) => b.toLowerCase().includes(lower));
  }, [brands, q]);

  // «إضافة» بتظهر لما اللي مكتوب مش موجود بالظبط في القايمة.
  const canAdd = !!q && !brands.some((b) => b === q);

  function pick(next: string) {
    onChange(next);
    setQuery("");
    setOpen(false);
  }

  function addNew() {
    const next = q;
    if (!next) return;
    setBrands((list) => (list.includes(next) ? list : [...list, next].sort((a, b) => a.localeCompare(b, "ar"))));
    pick(next);
  }

  return (
    <div ref={boxRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-2 rounded-xl border border-gray-200 bg-white px-3 py-2 text-start text-sm text-gray-900 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100"
      >
        <span className={value ? "" : "text-gray-400"}>{value || "اختار الماركة"}</span>
        {value ? (
          <X
            className="h-4 w-4 shrink-0 text-gray-400"
            onClick={(e) => {
              e.stopPropagation();
              onChange("");
            }}
          />
        ) : (
          <ChevronDown className="h-4 w-4 shrink-0 text-gray-400" />
        )}
      </button>

      {open && (
        <div className="absolute start-0 top-full z-30 mt-1 w-[min(20rem,calc(100vw-2rem))] overflow-hidden rounded-xl border border-gray-200 bg-white shadow-lg dark:border-gray-700 dark:bg-gray-900">
          <div className="flex items-center gap-2 border-b border-gray-100 px-3 py-2 dark:border-gray-800">
            <Search className="h-4 w-4 shrink-0 text-gray-400" />
            <input
              ref={searchRef}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && canAdd) {
                  e.preventDefault();
                  addNew();
                }
              }}
              placeholder="دوّر على ماركة"
              className="w-full bg-transparent text-sm text-gray-900 outline-none placeholder:text-gray-400 dark:text-gray-100"
            />
          </div>

          <div className="max-h-56 overflow-y-auto">
            {canAdd && (
              <button
                type="button"
                onClick={addNew}
                className="flex w-full items-center gap-2 border-b border-gray-100 px-3 py-2 text-start text-sm font-semibold text-brand-600 dark:border-gray-800 dark:text-brand-300"
              >
                <Plus className="h-4 w-4 shrink-0" />
                <span className="break-words text-start">إضافة «{q}»</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => pick("")}
              className="flex w-full items-center justify-between gap-2 px-3 py-2 text-start text-sm text-gray-500 dark:text-gray-400"
            >
              <span>بدون ماركة</span>
              {!value && <Check className="h-4 w-4 shrink-0 text-brand-600 dark:text-brand-300" />}
            </button>

            {loading && <p className="px-3 py-2 text-xs text-gray-400">جارِ تحميل الماركات...</p>}

            {!loading && shown.length === 0 && !canAdd && (
              <p className="px-3 py-2 text-xs text-gray-400">مفيش ماركة بالاسم ده.</p>
            )}

            {shown.map((b) => (
              <button
                key={b}
                type="button"
                onClick={() => pick(b)}
                className="flex w-full items-center justify-between gap-2 px-3 py-2 text-start text-sm text-gray-800 dark:text-gray-200"
              >
                <span className="truncate">{b}</span>
                {value === b && <Check className="h-4 w-4 shrink-0 text-brand-600 dark:text-brand-300" />}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
