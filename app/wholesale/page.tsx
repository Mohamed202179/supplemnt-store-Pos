"use client";

// قايمة طلبات الجملة: كل عميل عنده تسليم مفتوح، بضاعته عنده بكام ومستحق عليه كام.
// الأرقام جاهزة من view wholesale_delivery_status (القاعدة هي اللي بتحسب).

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase/client";
import { brand } from "@/lib/brand";
import { formatDate, formatEGP } from "@/lib/types";
import { wholesale, DeliveryStatus, WholesaleCustomer } from "@/lib/wholesale";
import { opError } from "@/lib/ops";
import PageHeader from "@/components/PageHeader";
import { useLanguage } from "@/components/LanguageProvider";
import { ChevronLeft, Handshake, Plus, Wallet } from "lucide-react";

interface CustomerRow {
  customer: WholesaleCustomer;
  remaining: number;
  goods: number;
  deliveries: number;
  lastAt: string;
}

export default function WholesalePage() {
  const { t } = useLanguage();
  const [deliveries, setDeliveries] = useState<DeliveryStatus[]>([]);
  const [customers, setCustomers] = useState<WholesaleCustomer[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const supported = brand.mode === "v2";

  useEffect(() => {
    if (!supported) {
      setLoading(false);
      return;
    }
    (async () => {
      try {
        const [d, c] = await Promise.all([wholesale.deliveries(), wholesale.customers()]);
        setDeliveries(d);
        setCustomers(c);
      } catch (e) {
        setError(opError(e));
      } finally {
        setLoading(false);
      }
    })();
  }, [supported]);

  const rows = useMemo<CustomerRow[]>(() => {
    const byId = new Map<string, CustomerRow>();
    for (const d of deliveries) {
      if (d.status !== "open") continue;
      const customer = customers.find((c) => c.id === d.customer_id) ?? {
        id: d.customer_id,
        name: "عميل",
        phone: null,
      };
      const row =
        byId.get(d.customer_id) ??
        ({ customer, remaining: 0, goods: 0, deliveries: 0, lastAt: d.created_at } as CustomerRow);
      row.remaining += d.remaining;
      row.goods += d.goods_value;
      row.deliveries += 1;
      if (d.created_at > row.lastAt) row.lastAt = d.created_at;
      byId.set(d.customer_id, row);
    }
    return [...byId.values()].sort((a, b) => b.remaining - a.remaining);
  }, [deliveries, customers]);

  const totalRemaining = rows.reduce((s, r) => s + r.remaining, 0);
  const totalGoods = rows.reduce((s, r) => s + r.goods, 0);

  if (!supported) {
    return (
      <div>
        <PageHeader showBack fallbackHref="/more" title={t("wholesale_title")} />
        <p className="p-6 text-center text-sm text-gray-400 dark:text-gray-500">
          الشاشة دي بتشتغل على النسخة الجديدة من قاعدة البيانات. البراند ده لسه على النسخة القديمة.
        </p>
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        showBack
        fallbackHref={"/more"}
        title={t("wholesale_title")}
        action={
          <Link
            href="/wholesale/new"
            className="flex items-center gap-1 rounded-xl bg-brand-600 px-3 py-2 text-xs font-bold text-white"
          >
            <Plus className="h-4 w-4" />
            {t("wholesale_new")}
          </Link>
        }
      />

      <div className="space-y-3 p-4">
        <div className="grid grid-cols-2 gap-2">
          <div className="rounded-2xl bg-white p-3 shadow-sm dark:bg-gray-900">
            <p className="flex items-center gap-1 text-xs text-gray-400 dark:text-gray-500">
              <Wallet className="h-3.5 w-3.5" />
              {t("wholesale_owed")}
            </p>
            <p className="mt-1 text-lg font-bold text-red-600">{formatEGP(totalRemaining)}</p>
          </div>
          <div className="rounded-2xl bg-white p-3 shadow-sm dark:bg-gray-900">
            <p className="flex items-center gap-1 text-xs text-gray-400 dark:text-gray-500">
              <Handshake className="h-3.5 w-3.5" />
              {t("wholesale_goods")}
            </p>
            <p className="mt-1 text-lg font-bold text-brand-700 dark:text-brand-300">{formatEGP(totalGoods)}</p>
          </div>
        </div>

        {error && (
          <p className="rounded-xl bg-red-50 p-3 text-xs font-bold text-red-600 dark:bg-red-500/10 dark:text-red-400">
            {error}
          </p>
        )}

        {loading ? (
          <p className="py-10 text-center text-sm text-gray-400 dark:text-gray-500">جارِ التحميل...</p>
        ) : rows.length === 0 ? (
          <div className="py-10 text-center">
            <Handshake className="mx-auto h-8 w-8 text-brand-500" />
            <p className="mt-2 text-sm text-gray-400 dark:text-gray-500">{t("wholesale_empty")}</p>
          </div>
        ) : (
          <ul className="space-y-2">
            {rows.map((r) => (
              <li key={r.customer.id}>
                <Link
                  href={`/wholesale/${r.customer.id}`}
                  className="flex items-center gap-3 rounded-2xl bg-white p-3 shadow-sm active:bg-gray-50 dark:bg-gray-900 dark:active:bg-gray-800"
                >
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-sm font-bold text-brand-700 dark:bg-brand-500/20 dark:text-brand-300">
                    {r.customer.name.slice(0, 2)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-bold text-gray-900 dark:text-gray-100">{r.customer.name}</p>
                    <p className="truncate text-xs text-gray-400 dark:text-gray-500">
                      بضاعة عنده {formatEGP(r.goods)}
                      {r.deliveries > 1 ? ` · ${r.deliveries} تسليم` : ""} · {formatDate(r.lastAt)}
                    </p>
                  </div>
                  <div className="shrink-0 text-left">
                    <p className="font-bold text-red-600">{formatEGP(r.remaining)}</p>
                    <p className="text-[11px] text-gray-400 dark:text-gray-500">مستحق</p>
                  </div>
                  <ChevronLeft className="h-4 w-4 shrink-0 text-gray-300 dark:text-gray-600" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
