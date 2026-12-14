"use client";

// كروت اختيار المنتجات في تسليم الجملة — نفس كروت شاشة البيع بالحرف
// (نفس الصورة والحجم والسطر والزر)، عشان الشكل يبقى واحد في التطبيق كله.

import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase/client";
import { PRODUCT_COLS } from "@/lib/cols";
import { formatEGP, getStockStatus, Product, ProductGroup } from "@/lib/types";
import { ChevronDown, ChevronUp, Package, ShoppingBag } from "lucide-react";

export default function ProductPicker({
  counts,
  onPick,
}: {
  counts: Record<string, number>;
  onPick: (p: Product) => void;
}) {
  const [products, setProducts] = useState<Product[]>([]);
  const [groups, setGroups] = useState<ProductGroup[]>([]);
  const [expandedGroupId, setExpandedGroupId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (supabase as any)
      .from("products")
      .select(`${PRODUCT_COLS}, categories(name)`)
      .eq("is_active", true)
      .order("name")
      .then(({ data }: any) => {
        setProducts((data ?? []) as unknown as Product[]);
        setLoading(false);
      });
    supabase
      .from("product_groups")
      .select("*")
      .order("name")
      .then(({ data }) => setGroups((data ?? []) as ProductGroup[]));
  }, []);

  const groupsById = useMemo(() => {
    const map = new Map<string, ProductGroup>();
    groups.forEach((g) => map.set(g.id, g));
    return map;
  }, [groups]);

  const filteredProducts = useMemo(
    () =>
      products.filter(
        (p) =>
          !p.group_id &&
          (!search || p.name.toLowerCase().includes(search.toLowerCase()) || (p.barcode ?? "").includes(search))
      ),
    [products, search]
  );

  const filteredGroups = useMemo(
    () =>
      groups
        .map((g) => {
          const variants = products.filter((p) => p.group_id === g.id);
          const matches =
            !search ||
            g.name.toLowerCase().includes(search.toLowerCase()) ||
            variants.some(
              (v) => v.name.toLowerCase().includes(search.toLowerCase()) || (v.barcode ?? "").includes(search)
            );
          return { group: g, variants, matches };
        })
        .filter((entry) => entry.variants.length > 0 && entry.matches),
    [groups, products, search]
  );

  function variantLabel(v: Product): string {
    const group = v.group_id ? groupsById.get(v.group_id) : null;
    if (!group) return v.name;
    const label = [v.flavor, v.size].filter(Boolean).join(" ");
    return label ? `${group.name} — ${label}` : group.name;
  }

  return (
    <div className="space-y-3">
      <input
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="بحث بالاسم أو الباركود..."
        className="w-full rounded-xl border border-gray-200 px-4 py-3 text-sm dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100"
      />

      {loading ? (
        <p className="py-6 text-center text-sm text-gray-400 dark:text-gray-500">جارِ التحميل...</p>
      ) : (
        <ul className="space-y-2">
          {filteredGroups.map(({ group, variants }) => {
            const expanded = expandedGroupId === group.id;
            return (
              <li key={group.id} className="rounded-xl bg-white shadow-sm dark:bg-gray-900">
                <button
                  onClick={() => setExpandedGroupId(expanded ? null : group.id)}
                  className="flex w-full items-center gap-3 p-3 text-right"
                >
                  {group.image_url ? (
                    <img
                      src={group.image_url}
                      alt={group.name}
                      className="h-10 w-10 shrink-0 rounded-lg border border-gray-100 object-cover dark:border-gray-800"
                    />
                  ) : (
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-gray-50 text-gray-300 dark:bg-gray-800 dark:text-gray-600">
                      <ShoppingBag className="h-5 w-5" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold text-gray-900 dark:text-gray-100">{group.name}</p>
                    <p className="text-xs text-gray-400 dark:text-gray-500">
                      {variants.length} طعم/حجم — اضغط للاختيار
                    </p>
                  </div>
                  <span className="shrink-0 text-gray-300 dark:text-gray-600">
                    {expanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                  </span>
                </button>

                {expanded && (
                  <div className="space-y-2 border-t border-gray-100 p-3 dark:border-gray-800">
                    {variants.map((v) => {
                      const status = getStockStatus(v);
                      const inCart = counts[v.id] ?? 0;
                      return (
                        <div key={v.id} className="flex items-center gap-2.5 rounded-lg bg-gray-50 p-2.5 dark:bg-gray-800">
                          {v.image_url ? (
                            <img
                              src={v.image_url}
                              alt={v.flavor ?? ""}
                              className="h-9 w-9 shrink-0 rounded-lg border border-gray-100 object-cover dark:border-gray-700"
                            />
                          ) : (
                            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white text-gray-300 dark:bg-gray-900 dark:text-gray-600">
                              <Package className="h-4 w-4" />
                            </div>
                          )}
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-semibold text-gray-800 dark:text-gray-200">
                              {v.flavor || "-"} {v.size ? `· ${v.size}` : ""}
                            </p>
                            <p className="text-xs text-gray-400 dark:text-gray-500">
                              {formatEGP(v.selling_price)} · متاح {v.current_stock}
                            </p>
                          </div>
                          <button
                            disabled={status === "out"}
                            onClick={() => onPick(v)}
                            className="mr-2 shrink-0 rounded-lg bg-brand-600 px-3 py-2 text-xs font-bold text-white disabled:bg-gray-200 disabled:text-gray-400 dark:text-gray-500"
                          >
                            {inCart ? `+ (${inCart})` : "إضافة"}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </li>
            );
          })}

          {filteredProducts.map((p) => {
            const status = getStockStatus(p);
            const inCart = counts[p.id] ?? 0;
            return (
              <li key={p.id} className="flex items-center gap-3 rounded-xl bg-white p-3 shadow-sm dark:bg-gray-900">
                {p.image_url ? (
                  <img
                    src={p.image_url}
                    alt={p.name}
                    className="h-11 w-11 shrink-0 rounded-lg border border-gray-100 object-cover dark:border-gray-800"
                  />
                ) : (
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-gray-50 text-gray-300 dark:bg-gray-800 dark:text-gray-600">
                    <Package className="h-5 w-5" />
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold text-gray-900 dark:text-gray-100">
                    {variantLabel(p)}
                  </p>
                  <p className="text-xs text-gray-400 dark:text-gray-500">
                    {formatEGP(p.selling_price)} · متاح {p.current_stock}
                  </p>
                </div>
                <button
                  disabled={status === "out"}
                  onClick={() => onPick(p)}
                  className="mr-2 shrink-0 rounded-lg bg-brand-600 px-3 py-2 text-xs font-bold text-white disabled:bg-gray-200 disabled:text-gray-400 dark:text-gray-500"
                >
                  {inCart ? `+ (${inCart})` : "إضافة"}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
