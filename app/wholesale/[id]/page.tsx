"use client";

// صفحة العميل في طلبات الجملة: تسليماته، وكل سطر فيه اتباع/اتحصل/الفاضل،
// وتحت كل سطر: اتباع، تحصيل، استرجاع. التحصيل بيطلع إيصال بنفس شكل إيصالات الـPOS.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { supabase } from "@/lib/supabase/client";
import { brand } from "@/lib/brand";
import { formatDate, formatEGP, PaymentMethod, paymentMethodLabel } from "@/lib/types";
import { DeliveryStatus, ItemStatus, wholesale } from "@/lib/wholesale";
import { opError } from "@/lib/ops";
import PageHeader from "@/components/PageHeader";
import PaymentMethodPicker from "@/components/PaymentMethodPicker";
import { useLanguage } from "@/components/LanguageProvider";
import { useRole } from "@/components/RoleProvider";
import { ReceiptImageData, renderReceiptImage } from "@/lib/receiptImage";
import { Package, PackageCheck, Plus, Share2, Undo2, Wallet, X } from "lucide-react";

interface SheetState {
  kind: "sold" | "collect" | "return";
  delivery: DeliveryStatus;
  item: ItemStatus | null;
}

interface LastCollect {
  delivery: DeliveryStatus;
  amount: number;
  method: string;
  balanceAfter: number;
  at: string;
}

const num = (v: string): number => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
};

const qtyText = (v: number): string => {
  const n = Number(v);
  return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/\.?0+$/, "");
};

function receiptDate(iso: string): string {
  return new Date(iso).toLocaleDateString("ar-EG", { year: "numeric", month: "long", day: "numeric" });
}

function receiptTime(iso: string): string {
  return new Date(iso).toLocaleTimeString("ar-EG", { hour: "2-digit", minute: "2-digit" });
}

// صورة المنتج جنب السطر. لو مفيش صورة أو اللينك مش راضي يتحمل، بنعرض أيقونة
// في نفس المقاس — مفيش صورة مكسورة ولا سطر بيفلت من مكانه.
function ItemThumb({ url, name }: { url: string | null; name: string }) {
  const [broken, setBroken] = useState(false);
  const show = !!url && !broken;
  return (
    <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-gray-100 bg-white text-gray-300 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-600">
      {show ? (
        <img
          src={url as string}
          alt={name}
          loading="lazy"
          decoding="async"
          onError={() => setBroken(true)}
          className="h-full w-full object-cover"
        />
      ) : (
        <Package className="h-4 w-4" />
      )}
    </div>
  );
}

export default function WholesaleCustomerPage() {
  const params = useParams<{ id: string }>();
  const customerId = params.id;
  const { t } = useLanguage();
  const { isOwner } = useRole();

  const [deliveries, setDeliveries] = useState<DeliveryStatus[]>([]);
  const [items, setItems] = useState<ItemStatus[]>([]);
  const [customer, setCustomer] = useState<{ id: string; name: string; phone: string | null } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [sheet, setSheet] = useState<SheetState | null>(null);
  const [qty, setQty] = useState("");
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<PaymentMethod>("cash");
  const [saving, setSaving] = useState(false);
  const [lastCollect, setLastCollect] = useState<LastCollect | null>(null);
  const receiptRef = useRef<File | null>(null);
  const [sharing, setSharing] = useState(false);

  const supported = brand.mode === "v2";

  const load = useCallback(async () => {
    if (!supported) {
      setLoading(false);
      return;
    }
    try {
      const [data, cust] = await Promise.all([
        wholesale.customerDeliveries(customerId),
        supabase.from("customers").select("id, name, phone").eq("id", customerId).maybeSingle(),
      ]);
      setDeliveries(data.deliveries);
      setItems(data.items);
      if (cust.data) {
        const r = cust.data as { id: string; name: string; phone: string | null };
        setCustomer({ id: r.id, name: r.name, phone: r.phone });
      }
    } catch (e) {
      setError(opError(e));
    } finally {
      setLoading(false);
    }
  }, [customerId, supported]);

  useEffect(() => {
    void load();
  }, [load]);

  function flash(msg: string) {
    setNotice(msg);
    setTimeout(() => setNotice(""), 3500);
  }

  const open = useMemo(() => deliveries.filter((d) => d.status === "open"), [deliveries]);
  const totalRemaining = open.reduce((s, d) => s + d.remaining, 0);
  const totalGoods = open.reduce((s, d) => s + d.goods_value, 0);
  const totalCollected = open.reduce((s, d) => s + d.collected, 0);

  function itemsOf(deliveryId: string): ItemStatus[] {
    return items.filter((i) => i.delivery_id === deliveryId).sort((a, b) => a.line_no - b.line_no);
  }

  function openSheet(kind: SheetState["kind"], delivery: DeliveryStatus, item: ItemStatus | null) {
    setSheet({ kind, delivery, item });
    setQty("");
    setAmount(
      kind === "collect"
        ? String(item ? Math.max(0, Math.round(item.remaining * 100) / 100) : Math.max(0, Math.round(delivery.remaining * 100) / 100))
        : ""
    );
    setMethod("cash");
    setError("");
  }

  async function submitSold() {
    if (!sheet || !sheet.item) return;
    const n = num(qty);
    if (n <= 0) {
      setError("أدخل عدد القطع اللي اتباعت");
      return;
    }
    setSaving(true);
    setError("");
    try {
      await wholesale.markSold(sheet.item.item_id, n);
      setSheet(null);
      await load();
      flash("تم تسجيل البيع");
    } catch (e) {
      setError(opError(e));
    } finally {
      setSaving(false);
    }
  }

  async function submitCollect() {
    if (!sheet) return;
    const n = num(amount);
    if (n <= 0) {
      setError("أدخل المبلغ المحصّل");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const at = new Date().toISOString();
      const result = await wholesale.collect({
        deliveryId: sheet.delivery.delivery_id,
        amount: n,
        method,
        itemId: sheet.item?.item_id ?? null,
      });
      setLastCollect({
        delivery: sheet.delivery,
        amount: n,
        method,
        balanceAfter: Number(result.balance_after ?? 0),
        at,
      });
      receiptRef.current = null;
      setSheet(null);
      await load();
      flash("تم تسجيل التحصيل — تقدر تبعت الإيصال");
    } catch (e) {
      setError(opError(e));
    } finally {
      setSaving(false);
    }
  }

  async function submitReturn() {
    if (!sheet || !sheet.item) return;
    const n = num(qty);
    if (n <= 0) {
      setError("أدخل عدد القطع الراجعة");
      return;
    }
    if (!window.confirm(`استرجاع ${qtyText(n)} من «${sheet.item.product_name_snapshot}»؟ البضاعة هترجع للمخزون والمبلغ هيتخصم من المستحق.`))
      return;
    setSaving(true);
    setError("");
    try {
      const r = await wholesale.returnItem(sheet.item.item_id, n);
      setSheet(null);
      await load();
      flash(
        r.refund_amount > 0
          ? `تم الاسترجاع — اتردّ للعميل ${formatEGP(r.refund_amount)}`
          : `تم الاسترجاع — اتخصم ${formatEGP(r.debt_reduction)} من المستحق`
      );
    } catch (e) {
      setError(opError(e));
    } finally {
      setSaving(false);
    }
  }

  async function cancelDelivery(d: DeliveryStatus) {
    if (!window.confirm(`إلغاء التسليم رقم ${d.delivery_number}؟ البضاعة هترجع للمخزون والفاتورة هتتلغي.`)) return;
    try {
      await wholesale.cancelDelivery(d.delivery_id);
      await load();
      flash("تم إلغاء التسليم");
    } catch (e) {
      setError(opError(e));
    }
  }

  function buildReceiptData(c: LastCollect): ReceiptImageData | null {
    if (!customer) return null;
    const p = brand.palette;
    const methodLabel = paymentMethodLabel(c.method);
    const before = c.balanceAfter + c.amount;
    return {
      brandName: brand.name,
      logoUrl: brand.icon192,
      palette: { dark: p.dark, c600: p[600], c500: p[500], c100: p[100], c50: p[50] },
      title: "إيصال تحصيل — طلبات جملة",
      partyLabel: "العميل",
      partyName: `${customer.name} (طلبات جملة)`,
      phone: customer.phone,
      dateLabel: receiptDate(c.at),
      timeLabel: receiptTime(c.at),
      paymentMethodLabel: methodLabel,
      paymentMethodKey: c.method,
      paymentLogoUrl: c.method === "instapay" || c.method === "wallet" ? `/payment/${c.method}.png` : null,
      amountLabel: "المبلغ المحصّل",
      amount: formatEGP(c.amount),
      rowsBefore: [{ label: "المستحق قبل التحصيل", value: formatEGP(before) }],
      rowsAfter: [{ label: "المتبقي على العميل", value: formatEGP(c.balanceAfter), danger: c.balanceAfter > 0 }],
      note: `تسليم جملة رقم ${c.delivery.delivery_number}`,
    };
  }

  async function shareReceipt() {
    if (!lastCollect) return;
    const data = buildReceiptData(lastCollect);
    if (!data) return;
    setSharing(true);
    try {
      let file = receiptRef.current;
      if (!file) {
        const blob = await renderReceiptImage(data);
        file = new File([blob], `wholesale-receipt-${lastCollect.delivery.delivery_number}.png`, { type: "image/png" });
        receiptRef.current = file;
      }
      if (typeof navigator !== "undefined" && navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: "إيصال تحصيل" });
        return;
      }
      const url = URL.createObjectURL(file);
      const a = document.createElement("a");
      a.href = url;
      a.download = file.name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      flash("تم تحميل صورة الإيصال");
    } catch (e) {
      const err = e as { name?: string } | null;
      if (err?.name === "AbortError") return;
      flash("تعذّر تجهيز صورة الإيصال");
    } finally {
      setSharing(false);
    }
  }

  if (!supported) {
    return (
      <div>
        <PageHeader showBack fallbackHref="/wholesale" title={t("wholesale_title")} />
        <p className="p-6 text-center text-sm text-gray-400 dark:text-gray-500">
          الشاشة دي بتشتغل على النسخة الجديدة من قاعدة البيانات.
        </p>
      </div>
    );
  }

  return (
    <div className="pb-10">
      <PageHeader
        showBack
        fallbackHref={"/wholesale"}
        title={customer?.name ?? t("wholesale_title")}
        action={
          <Link
            href={`/wholesale/new?customer=${customerId}`}
            className="flex items-center gap-1 rounded-xl bg-brand-600 px-3 py-2 text-xs font-bold text-white"
          >
            <Plus className="h-4 w-4" />
            {t("wholesale_new")}
          </Link>
        }
      />

      <div className="space-y-3 p-4">
        <div className="grid grid-cols-3 gap-2">
          <div className="rounded-2xl bg-white p-3 shadow-sm dark:bg-gray-900">
            <p className="text-[11px] text-gray-400 dark:text-gray-500">مستحق</p>
            <p className="mt-1 text-sm font-bold text-red-600">{formatEGP(totalRemaining)}</p>
          </div>
          <div className="rounded-2xl bg-white p-3 shadow-sm dark:bg-gray-900">
            <p className="text-[11px] text-gray-400 dark:text-gray-500">بضاعة عنده</p>
            <p className="mt-1 text-sm font-bold text-brand-700 dark:text-brand-300">{formatEGP(totalGoods)}</p>
          </div>
          <div className="rounded-2xl bg-white p-3 shadow-sm dark:bg-gray-900">
            <p className="text-[11px] text-gray-400 dark:text-gray-500">اتحصل</p>
            <p className="mt-1 text-sm font-bold text-gray-900 dark:text-gray-100">{formatEGP(totalCollected)}</p>
          </div>
        </div>

        {notice && (
          <p className="rounded-xl bg-brand-50 p-3 text-xs font-bold text-brand-700 dark:bg-brand-500/10 dark:text-brand-300">
            {notice}
          </p>
        )}
        {error && (
          <p className="rounded-xl bg-red-50 p-3 text-xs font-bold text-red-600 dark:bg-red-500/10 dark:text-red-400">
            {error}
          </p>
        )}

        {lastCollect && (
          <div className="flex items-center justify-between gap-2 rounded-2xl bg-green-50 p-3 dark:bg-green-500/10">
            <div className="min-w-0">
              <p className="text-xs font-bold text-green-700 dark:text-green-400">اتحصّل {formatEGP(lastCollect.amount)}</p>
              <p className="text-[11px] text-green-700/80 dark:text-green-400/80">
                الباقي على العميل {formatEGP(lastCollect.balanceAfter)}
              </p>
            </div>
            <button
              onClick={() => void shareReceipt()}
              disabled={sharing}
              className="flex shrink-0 items-center gap-1 rounded-xl bg-green-600 px-3 py-2 text-xs font-bold text-white disabled:opacity-50"
            >
              <Share2 className="h-4 w-4" />
              {sharing ? "جارِ..." : "إرسال الإيصال"}
            </button>
          </div>
        )}

        {loading ? (
          <p className="py-10 text-center text-sm text-gray-400 dark:text-gray-500">جارِ التحميل...</p>
        ) : deliveries.length === 0 ? (
          <p className="py-10 text-center text-sm text-gray-400 dark:text-gray-500">مفيش تسليمات للعميل ده</p>
        ) : (
          deliveries.map((d) => (
            <div key={d.delivery_id} className="rounded-2xl bg-white p-3 shadow-sm dark:bg-gray-900">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-bold text-gray-900 dark:text-gray-100">
                    تسليم رقم {d.delivery_number}
                    {d.status !== "open" && (
                      <span className="mr-2 rounded-md bg-gray-100 px-1.5 py-0.5 text-[10px] font-bold text-gray-500 dark:bg-gray-800 dark:text-gray-400">
                        {d.status === "cancelled" ? "ملغي" : "مقفول"}
                      </span>
                    )}
                  </p>
                  <p className="text-[11px] text-gray-400 dark:text-gray-500">{formatDate(d.created_at)}</p>
                </div>
                <div className="text-left">
                  <p className="text-sm font-bold text-red-600">{formatEGP(d.remaining)}</p>
                  <p className="text-[11px] text-gray-400 dark:text-gray-500">مستحق</p>
                </div>
              </div>

              <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-gray-500 dark:text-gray-400">
                <span>الإجمالي {formatEGP(d.total)}</span>
                <span>اتحصل {formatEGP(d.collected)}</span>
                <span>بضاعة عنده {formatEGP(d.goods_value)}</span>
                {d.invoice_discount > 0 && <span>خصم إجمالي {formatEGP(d.invoice_discount)}</span>}
              </div>

              <ul className="mt-2 space-y-2">
                {itemsOf(d.delivery_id).map((it) => (
                  <li key={it.item_id} className="rounded-xl bg-gray-50 p-2.5 dark:bg-gray-800">
                    <div className="flex items-start gap-2.5">
                      <ItemThumb url={it.image_url} name={it.product_name_snapshot} />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-bold text-gray-900 dark:text-gray-100">
                          {it.product_name_snapshot}
                        </p>
                        <p className="text-[11px] text-gray-500 dark:text-gray-400">
                          عنده {qtyText(it.qty_on_hand)} من {qtyText(it.quantity)} · القطعة بعد الخصم{" "}
                          {formatEGP(it.quantity > 0 ? it.net_total / it.quantity : 0)}
                        </p>
                      </div>
                    </div>
                    <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px]">
                      <span className="text-gray-500 dark:text-gray-400">اتبيع {formatEGP(it.sold_value)}</span>
                      <span className="text-gray-500 dark:text-gray-400">اتحصل {formatEGP(it.collected)}</span>
                      <span className="font-bold text-red-600">فاضل {formatEGP(it.remaining)}</span>
                    </div>
                    {d.status === "open" && (
                      <div className="mt-2 grid grid-cols-3 gap-1.5">
                        <button
                          onClick={() => openSheet("sold", d, it)}
                          disabled={it.qty_on_hand <= 0}
                          className="flex items-center justify-center gap-1 rounded-lg bg-brand-50 py-2 text-[11px] font-bold text-brand-700 disabled:opacity-40 dark:bg-brand-500/10 dark:text-brand-300"
                        >
                          <PackageCheck className="h-3.5 w-3.5" />
                          اتباع
                        </button>
                        <button
                          onClick={() => openSheet("collect", d, it)}
                          disabled={it.remaining <= 0}
                          className="flex items-center justify-center gap-1 rounded-lg bg-green-50 py-2 text-[11px] font-bold text-green-700 disabled:opacity-40 dark:bg-green-500/10 dark:text-green-400"
                        >
                          <Wallet className="h-3.5 w-3.5" />
                          تحصيل
                        </button>
                        <button
                          onClick={() => openSheet("return", d, it)}
                          disabled={!isOwner || it.qty_on_hand <= 0}
                          className="flex items-center justify-center gap-1 rounded-lg bg-gray-100 py-2 text-[11px] font-bold text-gray-600 disabled:opacity-40 dark:bg-gray-800 dark:text-gray-300"
                        >
                          <Undo2 className="h-3.5 w-3.5" />
                          استرجاع
                        </button>
                      </div>
                    )}
                  </li>
                ))}
              </ul>

              {d.status === "open" && (
                <div className="mt-2 flex items-center justify-between">
                  <button
                    onClick={() => openSheet("collect", d, null)}
                    disabled={d.remaining <= 0}
                    className="rounded-lg bg-green-600 px-3 py-2 text-[11px] font-bold text-white disabled:opacity-40"
                  >
                    تحصيل على التسليم
                  </button>
                  {isOwner && (
                    <button onClick={() => void cancelDelivery(d)} className="text-[11px] font-bold text-red-500">
                      إلغاء التسليم
                    </button>
                  )}
                </div>
              )}
            </div>
          ))
        )}
      </div>

      {sheet && (
        <div className="fixed inset-0 z-50 flex items-end bg-black/40" onClick={() => setSheet(null)}>
          <div
            className="w-full rounded-t-3xl bg-white p-4 pb-8 dark:bg-gray-900"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between">
              <p className="text-base font-bold text-gray-900 dark:text-gray-100">
                {sheet.kind === "sold" ? "اتباع كمية" : sheet.kind === "collect" ? "تحصيل" : "استرجاع"}
              </p>
              <button onClick={() => setSheet(null)} className="text-gray-400">
                <X className="h-5 w-5" />
              </button>
            </div>

            {sheet.item && (
              <p className="mb-2 truncate text-sm font-bold text-gray-700 dark:text-gray-200">
                {sheet.item.product_name_snapshot}
              </p>
            )}

            {sheet.kind === "collect" ? (
              <div className="space-y-3">
                <div className="flex items-center justify-between text-xs text-gray-500 dark:text-gray-400">
                  <span>مستحق على التسليم</span>
                  <span className="font-bold text-red-600">{formatEGP(sheet.delivery.remaining)}</span>
                </div>
                <input
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  inputMode="decimal"
                  autoFocus
                  className="w-full rounded-xl border border-gray-200 px-4 py-3 text-lg font-bold dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100"
                />
                <PaymentMethodPicker value={method} onChange={setMethod} />
                <div className="flex items-center justify-between text-sm">
                  <span className="text-gray-500 dark:text-gray-400">الباقي بعد التحصيل</span>
                  <span className="font-bold text-red-600">
                    {formatEGP(Math.max(0, sheet.delivery.remaining - num(amount)))}
                  </span>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex items-center justify-between text-xs text-gray-500 dark:text-gray-400">
                  <span>{sheet.kind === "sold" ? "متاح عنده" : "متاح للاسترجاع"}</span>
                  <span className="font-bold">
                    {qtyText(sheet.item?.qty_on_hand ?? 0)}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setQty(String(Math.max(1, num(qty) - 1)))}
                    className="h-10 w-10 rounded-lg bg-gray-100 text-lg font-bold dark:bg-gray-800 dark:text-gray-300"
                  >
                    −
                  </button>
                  <input
                    value={qty}
                    onChange={(e) => setQty(e.target.value)}
                    inputMode="numeric"
                    autoFocus
                    className="w-full rounded-xl border border-gray-200 px-4 py-3 text-center text-lg font-bold dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100"
                  />
                  <button
                    onClick={() => setQty(String(num(qty) + 1))}
                    className="h-10 w-10 rounded-lg bg-gray-100 text-lg font-bold dark:bg-gray-800 dark:text-gray-300"
                  >
                    +
                  </button>
                </div>
                <button
                  onClick={() => setQty(qtyText(sheet.item?.qty_on_hand ?? 0))}
                  className="w-full rounded-lg bg-gray-100 py-2 text-xs font-bold text-gray-600 dark:bg-gray-800 dark:text-gray-300"
                >
                  الكل
                </button>
              </div>
            )}

            {error && <p className="mt-2 text-xs font-bold text-red-600">{error}</p>}

            <button
              onClick={() => (sheet.kind === "sold" ? void submitSold() : sheet.kind === "collect" ? void submitCollect() : void submitReturn())}
              disabled={saving}
              className="mt-3 w-full rounded-xl bg-brand-600 py-3.5 text-sm font-bold text-white disabled:opacity-50"
            >
              {saving ? "جارِ الحفظ..." : "حفظ"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
