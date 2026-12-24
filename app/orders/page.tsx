"use client";

// ============================================================
// طلبات الموقع (web orders) جوه الـ POS.
// القراءة من daily_dose.web_orders_list وتغيير الحالة بـ
// daily_dose.web_order_set_state — نفس الدوال اللي الموقع بيكتب بيها،
// فالمخزون والفواتير في نفس القاعدة اللي الـ POS بيقرأ منها.
// مالك فقط (OwnerGate + الدوال نفسها بتتحقق من platform.is_owner).
// ============================================================
import { useCallback, useEffect, useMemo, useState } from "react";
import { loadState, saveState, usePersistedScroll } from "@/lib/navState";
import Link from "next/link";
import { ops, opError } from "@/lib/ops";
import { formatEGP, formatDateTime } from "@/lib/types";
import { brand } from "@/lib/brand";
import PageHeader from "@/components/PageHeader";
import OwnerGate from "@/components/OwnerGate";
import PaymentMethodIcon from "@/components/PaymentMethodIcon";
import { useLanguage } from "@/components/LanguageProvider";
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  MapPin,
  Package,
  Phone,
  RefreshCw,
  Truck,
  X,
} from "lucide-react";

type OrderState = "new" | "awaiting_transfer" | "transfer_received" | "shipped" | "delivered" | "cancelled";
type PaymentMethod = "instapay" | "vodafone_cash" | "cod";

type OrderItem = {
  name: string;
  qty: number;
  price: number;
  total: number;
  product_id?: string | null;
};

type WebOrder = {
  id: string;
  sale_id: string | null;
  invoice_number: number | null;
  customer_name: string;
  phone: string;
  governorate: string;
  city: string | null;
  address: string;
  notes: string | null;
  payment_method: PaymentMethod;
  payment_reference: string | null;
  subtotal: number;
  discount: number | null;
  coupon_code: string | null;
  shipping: number;
  total: number;
  state: OrderState;
  created_at: string;
  updated_at: string;
  items: OrderItem[] | null;
};

const STATES: OrderState[] = ["new", "awaiting_transfer", "transfer_received", "shipped", "delivered", "cancelled"];

const stateStyle: Record<OrderState, string> = {
  new: "bg-blue-50 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300",
  awaiting_transfer: "bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300",
  transfer_received: "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300",
  shipped: "bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300",
  delivered: "bg-green-50 text-green-700 dark:bg-green-500/15 dark:text-green-300",
  cancelled: "bg-gray-100 text-gray-500 dark:bg-gray-800 dark:text-gray-400",
};

const btnBase = "rounded-xl px-3 py-2 text-xs font-bold active:opacity-80 disabled:opacity-40";

function OrdersPageContent() {
  const { t, lang } = useLanguage();
  const [orders, setOrders] = useState<WebOrder[]>([]);
  const [filter, setFilter] = useState<OrderState | "">(() => loadState<{ filter?: OrderState | "" }>("pos:orders:list")?.filter ?? "");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [actionError, setActionError] = useState("");
  const [busyId, setBusyId] = useState("");
  const [referenceFor, setReferenceFor] = useState("");
  const [reference, setReference] = useState("");
  const [cancelTarget, setCancelTarget] = useState<WebOrder | null>(null);

  // فلتر الطلبات ومكان السكرول بيفضلوا زي ما هما لما ترجع من تفاصيل طلب
  useEffect(() => {
    saveState("pos:orders:list", { filter });
  }, [filter]);
  usePersistedScroll("pos:orders:list", !loading);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    try {
      const rows = await ops.webOrdersList(null);
      setOrders((rows ?? []) as WebOrder[]);
    } catch (e) {
      const err = e as { code?: string; message?: string } | null;
      setLoadError(err?.code === "P0001" && err.message ? err.message : t("orders_load_error"));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    load();
  }, [load]);

  const counts = useMemo(() => {
    const c: Record<string, number> = { "": orders.length };
    for (const s of STATES) c[s] = orders.filter((o) => o.state === s).length;
    return c;
  }, [orders]);

  const visible = useMemo(() => (filter ? orders.filter((o) => o.state === filter) : orders), [orders, filter]);

  async function changeState(order: WebOrder, next: OrderState, ref?: string) {
    setBusyId(order.id);
    setActionError("");
    try {
      await ops.webOrderSetState(order.id, next, ref ?? null);
      setReferenceFor("");
      setReference("");
      setCancelTarget(null);
      await load();
    } catch (e) {
      setActionError(opError(e));
    } finally {
      setBusyId("");
    }
  }

  function paymentLabel(m: PaymentMethod): string {
    if (m === "instapay") return t("order_pay_instapay");
    if (m === "vodafone_cash") return t("order_pay_vodafone_cash");
    return t("order_pay_cod");
  }

  function stateLabel(s: OrderState): string {
    return t(`order_state_${s}` as Parameters<typeof t>[0]);
  }

  // نفس قواعد web_order_set_state بالظبط، عشان مايظهرش زرار القاعدة هترفضه.
  const canConfirmTransfer = (o: WebOrder) => o.payment_method !== "cod" && (o.state === "new" || o.state === "awaiting_transfer");
  const canShip = (o: WebOrder) => ["new", "awaiting_transfer", "transfer_received"].includes(o.state);
  const canDeliver = (o: WebOrder) => o.state !== "cancelled" && o.state !== "delivered";
  const canCancel = (o: WebOrder) => o.state !== "cancelled";

  return (
    <div>
      <PageHeader
        showBack
        fallbackHref="/more"
        title={t("orders_title")}
        action={
          <button
            onClick={load}
            disabled={loading}
            className="rounded-xl p-2 text-gray-500 active:bg-gray-100 disabled:opacity-40 dark:text-gray-400 dark:active:bg-gray-800"
            aria-label={t("orders_refresh")}
          >
            <RefreshCw className={`h-5 w-5 ${loading ? "animate-spin" : ""}`} />
          </button>
        }
      />

      <div className="space-y-4 p-4">
        <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
          {([""] as (OrderState | "")[]).concat(STATES).map((s) => {
            const active = filter === s;
            return (
              <button
                key={s || "all"}
                onClick={() => setFilter(s)}
                className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-bold ${
                  active ? "bg-brand-600 text-white" : "bg-white text-gray-600 shadow-sm dark:bg-gray-900 dark:text-gray-300"
                }`}
              >
                {s ? stateLabel(s) : t("orders_filter_all")}
                <span className={`ms-1.5 ${active ? "text-white/80" : "text-gray-400 dark:text-gray-500"}`}>{counts[s] ?? 0}</span>
              </button>
            );
          })}
        </div>

        {actionError && (
          <div className="flex items-start gap-2 rounded-2xl bg-red-50 p-3 text-xs font-bold text-red-700 dark:bg-red-500/10 dark:text-red-400">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span className="flex-1">{actionError}</span>
            <button onClick={() => setActionError("")} aria-label={t("order_action_dismiss")}>
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {loading && orders.length === 0 && (
          <p className="py-10 text-center text-sm text-gray-400 dark:text-gray-500">{t("orders_loading")}</p>
        )}

        {loadError && !loading && (
          <div className="rounded-2xl bg-red-50 p-4 text-sm font-bold text-red-700 dark:bg-red-500/10 dark:text-red-400">{loadError}</div>
        )}

        {!loading && !loadError && visible.length === 0 && (
          <p className="py-10 text-center text-sm text-gray-400 dark:text-gray-500">
            {filter ? t("orders_empty_filter") : t("orders_empty")}
          </p>
        )}

        {visible.map((o) => (
          <div key={o.id} className="rounded-2xl bg-white p-4 shadow-sm dark:bg-gray-900">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs text-gray-400 dark:text-gray-500">
                  {t("order_invoice")}{" "}
                  <span className="font-mono font-bold text-gray-700 dark:text-gray-200">{o.invoice_number ?? "—"}</span>
                </p>
                <p className="mt-0.5 truncate text-base font-bold text-gray-900 dark:text-gray-100">{o.customer_name}</p>
              </div>
              <span className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-bold ${stateStyle[o.state]}`}>{stateLabel(o.state)}</span>
            </div>

            <div className="mt-3 space-y-1.5 text-xs text-gray-600 dark:text-gray-300">
              <a href={`tel:${o.phone}`} className="flex items-center gap-1.5 font-bold text-brand-700 dark:text-brand-300">
                <Phone className="h-3.5 w-3.5 shrink-0" />
                <span dir="ltr">{o.phone}</span>
              </a>
              <p className="flex items-start gap-1.5">
                <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-gray-400" />
                <span>{[o.governorate, o.city, o.address].filter(Boolean).join(" — ")}</span>
              </p>
              {o.notes && <p className="rounded-lg bg-gray-50 p-2 text-gray-500 dark:bg-gray-800 dark:text-gray-400">{o.notes}</p>}
            </div>

            <div className="mt-3 space-y-1 rounded-xl bg-gray-50 p-2.5 dark:bg-gray-800/60">
              {(o.items ?? []).map((it, i) => (
                <div key={i} className="flex items-center justify-between gap-2 text-xs">
                  <span className="min-w-0 truncate text-gray-700 dark:text-gray-200">
                    <Package className="me-1 inline h-3 w-3 text-gray-400" />
                    {it.name}
                  </span>
                  <span className="shrink-0 font-bold text-gray-500 dark:text-gray-400">
                    {it.qty} × {formatEGP(it.price, lang)}
                  </span>
                </div>
              ))}
              {(o.discount ?? 0) > 0 && (
                <>
                  <div className="mt-1 flex items-center justify-between border-t border-gray-200 pt-1.5 text-xs dark:border-gray-700">
                    <span className="text-gray-500 dark:text-gray-400">{lang === "ar" ? "المجموع قبل الخصم" : "Subtotal"}</span>
                    <span className="font-bold text-gray-700 dark:text-gray-200">{formatEGP(o.subtotal, lang)}</span>
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-green-700 dark:text-green-400">
                      {lang === "ar" ? "الخصم" : "Discount"}
                      {o.coupon_code ? ` (${o.coupon_code})` : ""}
                    </span>
                    <span className="font-bold text-green-700 dark:text-green-400">- {formatEGP(o.discount ?? 0, lang)}</span>
                  </div>
                </>
              )}
              <div className="mt-1 flex items-center justify-between border-t border-gray-200 pt-1.5 text-xs dark:border-gray-700">
                <span className="text-gray-500 dark:text-gray-400">{t("order_shipping")}</span>
                <span className="font-bold text-gray-700 dark:text-gray-200">
                  {o.shipping === 0 ? "—" : formatEGP(o.shipping, lang)}
                </span>
              </div>
              <div className="flex items-center justify-between text-sm">
                <span className="font-bold text-gray-700 dark:text-gray-200">{t("order_total")}</span>
                <span className="font-bold text-brand-700 dark:text-brand-300">{formatEGP(o.total, lang)}</span>
              </div>
            </div>

            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-gray-500 dark:text-gray-400">
              <span className="flex items-center gap-1.5 font-bold">
                <PaymentMethodIcon
                  method={o.payment_method === "vodafone_cash" ? "wallet" : o.payment_method === "instapay" ? "instapay" : null}
                  className="h-5 w-5"
                />
                {paymentLabel(o.payment_method)}
                {o.payment_reference ? (
                  <span className="font-mono font-normal" dir="ltr">
                    · {o.payment_reference}
                  </span>
                ) : null}
              </span>
              <span>{formatDateTime(o.created_at)}</span>
            </div>

            {referenceFor === o.id && (
              <div className="mt-3 flex items-center gap-2">
                <input
                  value={reference}
                  onChange={(e) => setReference(e.target.value)}
                  placeholder={t("order_reference_placeholder")}
                  className="min-w-0 flex-1 rounded-xl border border-gray-200 px-3 py-2 text-xs dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100"
                  dir="ltr"
                />
                <button
                  onClick={() => changeState(o, "transfer_received", reference.trim() || undefined)}
                  disabled={busyId === o.id}
                  className={`${btnBase} bg-emerald-600 text-white`}
                >
                  {t("order_action_confirm")}
                </button>
              </div>
            )}

            <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-gray-100 pt-3 dark:border-gray-800">
              {canConfirmTransfer(o) && referenceFor !== o.id && (
                <button
                  onClick={() => {
                    setReferenceFor(o.id);
                    setReference(o.payment_reference ?? "");
                  }}
                  disabled={busyId === o.id}
                  className={`${btnBase} bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300`}
                >
                  <CheckCircle2 className="me-1 inline h-3.5 w-3.5" />
                  {t("order_action_transfer")}
                </button>
              )}
              {canShip(o) && (
                <button
                  onClick={() => changeState(o, "shipped")}
                  disabled={busyId === o.id}
                  className={`${btnBase} bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300`}
                >
                  <Truck className="me-1 inline h-3.5 w-3.5" />
                  {t("order_action_ship")}
                </button>
              )}
              {canDeliver(o) && (
                <button
                  onClick={() => changeState(o, "delivered")}
                  disabled={busyId === o.id}
                  className={`${btnBase} bg-green-50 text-green-700 dark:bg-green-500/15 dark:text-green-300`}
                >
                  <CheckCircle2 className="me-1 inline h-3.5 w-3.5" />
                  {t("order_action_deliver")}
                </button>
              )}
              {o.sale_id ? (
                <Link href={`/sales/${o.sale_id}`} className={`${btnBase} bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-200`}>
                  <ExternalLink className="me-1 inline h-3.5 w-3.5" />
                  {t("order_action_open_sale")}
                </Link>
              ) : null}
              {canCancel(o) && (
                <button
                  onClick={() => setCancelTarget(o)}
                  disabled={busyId === o.id}
                  className={`${btnBase} ms-auto bg-red-50 text-red-600 dark:bg-red-500/10 dark:text-red-400`}
                >
                  {t("order_action_cancel")}
                </button>
              )}
            </div>
          </div>
        ))}

        <p className="pb-2 text-center text-[11px] text-gray-400 dark:text-gray-600">
          {brand.shortName} · {t("orders_footer")}
        </p>
      </div>

      {cancelTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-6">
          <div className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl dark:bg-gray-900">
            <p className="text-base font-bold text-gray-900 dark:text-gray-100">{t("order_cancel_title")}</p>
            <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">{t("order_cancel_body")}</p>
            <p className="mt-2 rounded-xl bg-gray-50 p-2 text-xs font-bold text-gray-600 dark:bg-gray-800 dark:text-gray-300">
              {cancelTarget.customer_name} · {formatEGP(cancelTarget.total, lang)}
            </p>
            <div className="mt-4 flex gap-2">
              <button
                onClick={() => setCancelTarget(null)}
                className={`${btnBase} flex-1 bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-200`}
              >
                {t("order_cancel_no")}
              </button>
              <button
                onClick={() => changeState(cancelTarget, "cancelled")}
                disabled={busyId === cancelTarget.id}
                className={`${btnBase} flex-1 bg-red-600 text-white`}
              >
                {t("order_cancel_yes")}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function OrdersPage() {
  return (
    <OwnerGate>
      <OrdersPageContent />
    </OwnerGate>
  );
}
