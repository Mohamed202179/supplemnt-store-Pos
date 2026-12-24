"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Receipt, RotateCcw } from "lucide-react";
import { formatEGP } from "@/lib/types";
import PageHeader from "@/components/PageHeader";
import OwnerGate from "@/components/OwnerGate";
import {
  fetchMonthProfit,
  monthStart,
  MonthProfitData,
} from "@/lib/monthProfit";

function formatDay(iso: string): string {
  return new Date(iso).toLocaleDateString("ar-EG", {
    day: "numeric",
    month: "short",
  });
}

function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString("ar-EG", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function ProfitPageContent() {
  const [offset, setOffset] = useState(0);
  const [data, setData] = useState<MonthProfitData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  const start = monthStart(offset);
  const end = monthStart(offset + 1);
  const monthLabel = start.toLocaleDateString("ar-EG", {
    month: "long",
    year: "numeric",
  });

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(false);
    fetchMonthProfit(start, end)
      .then((d) => {
        if (cancelled) return;
        setData(d);
        setLoading(false);
      })
      .catch(() => {
        if (cancelled) return;
        setError(true);
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [offset]);

  const invoices = data
    ? [...data.invoices].sort(
        (a, b) =>
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      )
    : [];
  const invoicesNet = data
    ? data.invoicesProfit - (data.returnsProfit - data.olderReturnsProfit)
    : 0;

  return (
    <div>
      <PageHeader showBack fallbackHref="/reports" title="صافي ربح الشهر" />

      <div className="space-y-4 p-4">
        {/* اختيار الشهر */}
        <div className="flex items-center justify-between rounded-2xl bg-white px-2 py-1.5 shadow-sm dark:bg-gray-900">
          <button
            onClick={() => setOffset((o) => o - 1)}
            className="rounded-lg p-2 text-gray-500 active:bg-gray-100 dark:text-gray-400 dark:active:bg-gray-800"
            aria-label="الشهر السابق"
          >
            <ChevronRight className="h-5 w-5" />
          </button>
          <span className="text-sm font-bold text-gray-900 dark:text-gray-100">
            {monthLabel}
            {offset === 0 && (
              <span className="mr-1 text-[11px] font-normal text-gray-400">
                (الشهر الحالي)
              </span>
            )}
          </span>
          <button
            onClick={() => setOffset((o) => Math.min(0, o + 1))}
            disabled={offset >= 0}
            className="rounded-lg p-2 text-gray-500 active:bg-gray-100 disabled:opacity-30 dark:text-gray-400 dark:active:bg-gray-800"
            aria-label="الشهر التالي"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>
        </div>

        {loading ? (
          <p className="py-10 text-center text-sm text-gray-400 dark:text-gray-500">
            جارِ التحميل...
          </p>
        ) : error || !data ? (
          <p className="py-10 text-center text-sm text-red-500">
            حصل خطأ في تحميل الأرقام، حاول تاني.
          </p>
        ) : (
          <>
            {/* نفس رقم الكارت */}
            <section className="rounded-2xl bg-white p-4 shadow-sm dark:bg-gray-900">
              <h2 className="mb-3 text-sm font-bold text-gray-900 dark:text-gray-100">
                صافي ربح {monthLabel}
              </h2>
              <div className="space-y-1.5 text-sm">
                <Row
                  label="ربح الفواتير (بعد خصم الفاتورة)"
                  value={formatEGP(data.invoicesProfit)}
                />
                {data.returnsProfit !== 0 && (
                  <Row
                    label="مرتجعات الشهر"
                    value={`- ${formatEGP(data.returnsProfit)}`}
                    tone="danger"
                  />
                )}
                <Row
                  label="مصروفات الشهر"
                  value={`- ${formatEGP(data.expensesTotal)}`}
                  tone="danger"
                />
                <div className="border-t border-gray-100 pt-1.5 dark:border-gray-800">
                  <Row
                    label="صافي الربح"
                    value={formatEGP(data.netProfit)}
                    bold
                    tone={data.netProfit < 0 ? "danger" : "default"}
                  />
                </div>
              </div>
              <p className="mt-2 text-[11px] leading-relaxed text-gray-400 dark:text-gray-500">
                نفس رقم كارت «صافي ربح الشهر» في الداشبورد.
              </p>
            </section>

            {/* الفواتير */}
            <section className="rounded-2xl bg-white p-4 shadow-sm dark:bg-gray-900">
              <div className="mb-1 flex items-center justify-between">
                <h2 className="text-sm font-bold text-gray-900 dark:text-gray-100">
                  الفواتير ({invoices.length.toLocaleString("ar-EG")})
                </h2>
                <span className="text-xs font-semibold text-gray-500 dark:text-gray-400">
                  {formatEGP(invoicesNet)}
                </span>
              </div>
              <p className="mb-2 text-[11px] text-gray-400 dark:text-gray-500">
                صافي ربح كل فاتورة = (سعر البيع − التكلفة) للأصناف − خصم الفاتورة −
                مرتجعاتها في الشهر ده. اضغط على أي فاتورة تشوف تفاصيلها.
              </p>

              {invoices.length === 0 ? (
                <p className="py-6 text-center text-xs text-gray-400 dark:text-gray-500">
                  مفيش فواتير في الشهر ده
                </p>
              ) : (
                <ul className="divide-y divide-gray-100 dark:divide-gray-800">
                  {invoices.map((inv) => (
                    <li key={inv.saleId}>
                      <Link
                        href={`/sales/${inv.saleId}`}
                        className="flex items-start justify-between gap-3 py-2.5 active:opacity-70"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-gray-800 dark:text-gray-200">
                            <span className="inline-flex items-center gap-1">
                              <Receipt className="h-3.5 w-3.5 shrink-0 text-gray-400" />
                              فاتورة #{inv.invoiceNumber ?? "—"}
                            </span>
                            <span className="text-gray-400"> · </span>
                            <span className="font-normal text-gray-500 dark:text-gray-400">
                              {inv.customerName}
                            </span>
                          </p>
                          <p className="mt-0.5 text-[11px] text-gray-400 dark:text-gray-500">
                            {formatDay(inv.createdAt)} · {formatTime(inv.createdAt)} ·
                            إجمالي {formatEGP(inv.total)}
                          </p>
                          {inv.returnsProfit !== 0 && (
                            <p className="mt-0.5 inline-flex items-center gap-1 text-[11px] text-red-500">
                              <RotateCcw className="h-3 w-3" />
                              مرتجع - {formatEGP(inv.returnsProfit)}
                            </p>
                          )}
                        </div>
                        <span
                          className={`shrink-0 text-sm font-bold ${
                            inv.net < 0
                              ? "text-red-600 dark:text-red-400"
                              : "text-gray-900 dark:text-gray-100"
                          }`}
                        >
                          {formatEGP(inv.net)}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {/* تسوية الشهر: البنود اللي مش بتتوزع على فاتورة */}
            <section className="rounded-2xl bg-white p-4 shadow-sm dark:bg-gray-900">
              <h2 className="mb-3 text-sm font-bold text-gray-900 dark:text-gray-100">
                تسوية الشهر
              </h2>
              <div className="space-y-1.5 text-sm">
                <Row label="مجموع صافي ربح الفواتير" value={formatEGP(invoicesNet)} />
                {data.olderReturnsProfit !== 0 && (
                  <Row
                    label="مرتجعات على فواتير من شهور سابقة"
                    value={`- ${formatEGP(data.olderReturnsProfit)}`}
                    tone="danger"
                  />
                )}
                <Row
                  label="مصروفات الشهر"
                  value={`- ${formatEGP(data.expensesTotal)}`}
                  tone="danger"
                />
                <div className="border-t border-gray-100 pt-1.5 dark:border-gray-800">
                  <Row
                    label="الإجمالي"
                    value={formatEGP(data.netProfit)}
                    bold
                    tone={data.netProfit < 0 ? "danger" : "default"}
                  />
                </div>
              </div>
              <p className="mt-2 text-[11px] leading-relaxed text-gray-400 dark:text-gray-500">
                المصروفات بتتخصم على الشهر كله مش على فاتورة بعينها، عشان كده بتظهر
                هنا لوحدها. مرتجع على فاتورة قديمة بيتخصم من الشهر اللي اتعمل فيه
                المرتجع.
              </p>
            </section>
          </>
        )}
      </div>
    </div>
  );
}

function Row({
  label,
  value,
  bold,
  tone = "default",
}: {
  label: string;
  value: string;
  bold?: boolean;
  tone?: "default" | "danger";
}) {
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="text-gray-500 dark:text-gray-400">{label}</span>
      <span
        className={`shrink-0 ${bold ? "text-base font-bold" : "font-semibold"} ${
          tone === "danger"
            ? "text-red-600 dark:text-red-400"
            : "text-gray-900 dark:text-gray-100"
        }`}
      >
        {value}
      </span>
    </div>
  );
}

export default function ProfitPage() {
  return (
    <OwnerGate>
      <ProfitPageContent />
    </OwnerGate>
  );
}
