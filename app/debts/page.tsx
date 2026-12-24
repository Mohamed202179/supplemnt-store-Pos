"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase/client";
import { CheckCircle2 } from "lucide-react";
import { formatEGP, formatDate, Customer } from "@/lib/types";
import PageHeader from "@/components/PageHeader";

export default function DebtsPage() {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(true);
  // عملاء عندهم تسليم جملة مفتوح: اسمهم بيظهر في الخانة دي وعليه «(طلبات جملة)»
  const [wholesaleIds, setWholesaleIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    load();
  }, []);

  async function load() {
    setLoading(true);
    const { data } = await supabase
      .from("customers")
      .select("*")
      .gt("current_debt", 0)
      .order("current_debt", { ascending: false });
    setCustomers((data ?? []) as Customer[]);
    // قاعدة براند لسه ما اترقّتش مش هترجّع الجدول — الخانة بتفضل زي ما هي
    try {
      const { data: rows, error } = await supabase
        .from("wholesale_deliveries")
        .select("customer_id")
        .eq("status", "open");
      if (!error) {
        setWholesaleIds(new Set(((rows ?? []) as { customer_id: string }[]).map((r) => r.customer_id)));
      }
    } catch {
      /* مفيش طلبات جملة */
    }
    setLoading(false);
  }

  const totalDebts = useMemo(() => customers.reduce((sum, c) => sum + c.current_debt, 0), [customers]);
  const wholesaleDebt = useMemo(
    () => customers.filter((c) => wholesaleIds.has(c.id)).reduce((sum, c) => sum + c.current_debt, 0),
    [customers, wholesaleIds]
  );

  return (
    <div>
      <PageHeader showBack fallbackHref="/more" title="المديونيات" />

      <div className="space-y-3 p-4">
        <div className="rounded-2xl bg-red-50 p-4">
          <p className="text-xs text-red-500">إجمالي المديونيات على العملاء</p>
          <p className="mt-1 text-xl font-bold text-red-600">{formatEGP(totalDebts)}</p>
          {wholesaleDebt > 0 && (
            <p className="mt-1 text-[11px] font-bold text-red-500/80">منها طلبات جملة {formatEGP(wholesaleDebt)}</p>
          )}
        </div>

        {loading ? (
          <p className="py-10 text-center text-sm text-gray-400 dark:text-gray-500">جارِ التحميل...</p>
        ) : customers.length === 0 ? (
          <div className="py-10 text-center">
            <CheckCircle2 className="mx-auto h-8 w-8 text-brand-500" />
            <p className="mt-2 text-sm text-gray-400 dark:text-gray-500">لا توجد مديونيات حالياً</p>
          </div>
        ) : (
          <ul className="space-y-2">
            {customers.map((c) => (
              <li key={c.id}>
                <Link
                  href={`/customers/${c.id}`}
                  className="block rounded-2xl bg-white dark:bg-gray-900 p-3 shadow-sm active:bg-gray-50 dark:bg-gray-800"
                >
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="font-bold text-gray-900 dark:text-gray-100">
                        {c.name}
                        {wholesaleIds.has(c.id) && (
                          <span className="mr-1.5 rounded-md bg-brand-50 px-1.5 py-0.5 text-[10px] font-bold text-brand-700 dark:bg-brand-500/20 dark:text-brand-300">
                            (طلبات جملة)
                          </span>
                        )}
                      </p>
                      <p className="text-xs text-gray-400 dark:text-gray-500">
                        {c.last_transaction_at ? `آخر عملية: ${formatDate(c.last_transaction_at)}` : "لا توجد عمليات"}
                      </p>
                    </div>
                    <span className="font-bold text-red-600">{formatEGP(c.current_debt)}</span>
                  </div>
                  <div className="mt-1 text-xs text-gray-400 dark:text-gray-500">
                    إجمالي المشتريات: {formatEGP(c.total_purchases)}
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
