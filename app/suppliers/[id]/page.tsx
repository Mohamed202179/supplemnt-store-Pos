"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase/client";
import { brand } from "@/lib/brand";
import { ops, opError } from "@/lib/ops";
import { Supplier, Purchase, Payment, PaymentMethod, formatEGP, formatDate, paymentMethodLabel } from "@/lib/types";
import PageHeader from "@/components/PageHeader";
import OwnerGate from "@/components/OwnerGate";
import PaymentMethodPicker from "@/components/PaymentMethodPicker";
import PaymentMethodIcon from "@/components/PaymentMethodIcon";

function SupplierDetailPageContent({ params }: { params: { id: string } }) {
  const router = useRouter();
  const [supplier, setSupplier] = useState<Supplier | null>(null);
  const [purchases, setPurchases] = useState<Purchase[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [loading, setLoading] = useState(true);
  const [showPayment, setShowPayment] = useState(false);
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<PaymentMethod>("cash");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    load();
  }, [params.id]);

  async function load() {
    setLoading(true);
    const [{ data: s }, { data: p }, { data: pay }] = await Promise.all([
      supabase.from("suppliers").select("*").eq("id", params.id).single(),
      supabase
        .from("purchases")
        .select("*")
        .eq("supplier_id", params.id)
        .order("created_at", { ascending: false }),
      supabase
        .from("payments")
        .select("*")
        .eq("supplier_id", params.id)
        .order("created_at", { ascending: false }),
    ]);
    setSupplier((s as Supplier) ?? null);
    setPurchases((p ?? []) as Purchase[]);
    setPayments((pay ?? []) as Payment[]);
    setLoading(false);
  }

  async function recordPayment(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const value = Number(amount);
    if (!supplier || !value || value <= 0) {
      setError("أدخل مبلغًا صحيحًا");
      return;
    }
    if (value > supplier.current_debt) {
      setError(`المبلغ أكبر من المستحق الحالي (${formatEGP(supplier.current_debt)})`);
      return;
    }

    setSaving(true);

    if (brand.mode === "v2") {
      let paymentId: string;
      try {
        paymentId = await ops.supplierPayment(supplier.id, value, null, method);
      } catch (e) {
        setSaving(false);
        setError(opError(e));
        return;
      }
      setSaving(false);
      setAmount("");
      setMethod("cash");
      setShowPayment(false);
      load();
      router.push(`/payments/${paymentId}`); // سند السداد (طباعة / مشاركة)
      return;
    }

    const { error: payErr } = await supabase.from("payments").insert({
      supplier_id: supplier.id,
      amount: value,
    });

    if (payErr) {
      setSaving(false);
      setError("حدث خطأ أثناء تسجيل الدفعة");
      return;
    }

    await supabase
      .from("suppliers")
      .update({
        current_debt: supplier.current_debt - value,
        total_paid: supplier.total_paid + value,
      })
      .eq("id", supplier.id);

    setSaving(false);
    setAmount("");
    setShowPayment(false);
    load();
  }

  if (loading) return <p className="p-10 text-center text-sm text-gray-400 dark:text-gray-500">جارِ التحميل...</p>;
  if (!supplier) return <p className="p-10 text-center text-sm text-gray-400 dark:text-gray-500">المورد غير موجود</p>;

  return (
    <div>
      <PageHeader showBack fallbackHref="/suppliers" title={supplier.name} />

      <div className="space-y-4 p-4">
        <div className="rounded-2xl bg-white dark:bg-gray-900 p-4 shadow-sm">
          <p className="text-xs text-gray-400 dark:text-gray-500">{supplier.company || "-"} {supplier.phone ? `· ${supplier.phone}` : ""}</p>
          {supplier.notes && <p className="mt-1 text-xs text-gray-500 dark:text-gray-400 dark:text-gray-500">{supplier.notes}</p>}

          <div className="mt-3 grid grid-cols-2 gap-3">
            <div className="rounded-xl bg-gray-50 dark:bg-gray-800 p-3">
              <p className="text-xs text-gray-400 dark:text-gray-500">إجمالي المشتريات منه</p>
              <p className="mt-1 font-bold text-gray-900 dark:text-gray-100">{formatEGP(supplier.total_purchases)}</p>
            </div>
            <div className="rounded-xl bg-red-50 p-3">
              <p className="text-xs text-red-400">المستحق له</p>
              <p className="mt-1 font-bold text-red-600">{formatEGP(supplier.current_debt)}</p>
            </div>
          </div>

          {supplier.current_debt > 0 && (
            <button
              onClick={() => setShowPayment((s) => !s)}
              className="mt-3 w-full rounded-xl bg-brand-600 py-3 text-sm font-bold text-white"
            >
              {showPayment ? "إغلاق" : "تسجيل دفعة له"}
            </button>
          )}

          {showPayment && (
            <form onSubmit={recordPayment} className="mt-3 space-y-2 border-t border-gray-100 dark:border-gray-800 pt-3">
              {error && <p className="text-xs text-red-600">{error}</p>}
              <input
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                type="number"
                inputMode="decimal"
                min={0}
                step="0.01"
                placeholder="المبلغ المدفوع"
                className="w-full rounded-xl border border-gray-200 dark:border-gray-700 px-4 py-3 text-sm dark:bg-gray-800 dark:text-gray-100"
              />
              {brand.mode === "v2" && <PaymentMethodPicker value={method} onChange={setMethod} />}
              <button
                type="submit"
                disabled={saving}
                className="w-full rounded-xl bg-brand-600 py-3 text-sm font-bold text-white disabled:opacity-60"
              >
                {saving ? "جارِ الحفظ..." : "تأكيد الدفع"}
              </button>
            </form>
          )}
        </div>

        <section className="rounded-2xl bg-white dark:bg-gray-900 p-4 shadow-sm">
          <h2 className="mb-2 text-sm font-bold text-gray-900 dark:text-gray-100">سجل المدفوعات</h2>
          {payments.length === 0 ? (
            <p className="py-3 text-center text-xs text-gray-400 dark:text-gray-500">لا توجد مدفوعات مسجلة</p>
          ) : (
            <ul className="divide-y divide-gray-100 dark:divide-gray-800">
              {payments.map((p) => {
                const inner = (
                  <div className={`flex w-full items-center justify-between ${p.status === "cancelled" ? "line-through opacity-50" : ""}`}>
                    <span className="text-gray-500 dark:text-gray-400 dark:text-gray-500">
                      {formatDate(p.created_at)}
                      {p.status === "cancelled" && <span className="ms-2 text-[11px] font-bold text-red-500">ملغاة</span>}
                    </span>
                    <span className="flex items-center gap-2">
                      {paymentMethodLabel(p.payment_method) && (
                        <span className="flex items-center gap-1 text-xs text-gray-400 dark:text-gray-500">
                          <PaymentMethodIcon method={p.payment_method} className="h-4 w-4" />
                          {paymentMethodLabel(p.payment_method)}
                        </span>
                      )}
                      <span className="font-bold text-brand-700 dark:text-brand-300">{formatEGP(p.amount)}</span>
                    </span>
                  </div>
                );
                return (
                  <li key={p.id}>
                    {brand.mode === "v2" ? (
                      <Link href={`/payments/${p.id}`} className="flex items-center justify-between py-2 text-sm active:opacity-70">
                        {inner}
                      </Link>
                    ) : (
                      <div className="flex items-center justify-between py-2 text-sm">{inner}</div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="rounded-2xl bg-white dark:bg-gray-900 p-4 shadow-sm">
          <h2 className="mb-2 text-sm font-bold text-gray-900 dark:text-gray-100">سجل المشتريات</h2>
          {purchases.length === 0 ? (
            <p className="py-3 text-center text-xs text-gray-400 dark:text-gray-500">لا توجد مشتريات مسجلة</p>
          ) : (
            <ul className="divide-y divide-gray-100 dark:divide-gray-800">
              {purchases.map((p) => (
                <li key={p.id} className="py-2 text-sm">
                  <Link href={`/purchases/${p.id}`} className="block">
                    <div className="flex items-center justify-between">
                      <span className="text-gray-500 dark:text-gray-400 dark:text-gray-500">
                        {formatDate(p.created_at)}{" "}
                        {p.status === "cancelled" && <span className="text-red-500">(ملغاة)</span>}
                      </span>
                      <span className="font-bold text-gray-900 dark:text-gray-100">{formatEGP(p.total)}</span>
                    </div>
                    <p className="text-xs text-gray-400 dark:text-gray-500">
                      مدفوع {formatEGP(p.paid_amount)} · متبقي {formatEGP(p.remaining_amount)}
                    </p>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}

export default function SupplierDetailPage({ params }: { params: { id: string } }) {
  return (
    <OwnerGate>
      <SupplierDetailPageContent params={params} />
    </OwnerGate>
  );
}
