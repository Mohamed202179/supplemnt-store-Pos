"use client";

// تسليم جديد: العميل، المنتجات بالكمية، خصم على كل سطر، وبعدين الإجمالي
// وخصم الفاتورة ومدفوع الآن والباقي. الحفظ بيتم بدالة create_wholesale_delivery.

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { brand } from "@/lib/brand";
import { formatEGP, PaymentMethod, Product } from "@/lib/types";
import { wholesale, WholesaleCustomer } from "@/lib/wholesale";
import { opError } from "@/lib/ops";
import PageHeader from "@/components/PageHeader";
import ProductPicker from "@/components/ProductPicker";
import PaymentMethodPicker from "@/components/PaymentMethodPicker";
import { useLanguage } from "@/components/LanguageProvider";
import { ChevronLeft, Package, Trash2, User, UserPlus } from "lucide-react";

type Step = "customer" | "items";

interface Line {
  product: Product;
  quantity: number;
  discount: string; // خصم السطر بالجنيه
}

const money = (v: string | number): number => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
};

export default function NewWholesalePage() {
  const router = useRouter();
  const { t } = useLanguage();

  const [step, setStep] = useState<Step>("customer");
  const [customers, setCustomers] = useState<WholesaleCustomer[]>([]);
  const [search, setSearch] = useState("");
  const [customer, setCustomer] = useState<WholesaleCustomer | null>(null);

  const [showNew, setShowNew] = useState(false);
  const [newName, setNewName] = useState("");
  const [newPhone, setNewPhone] = useState("");
  const [savingNew, setSavingNew] = useState(false);

  const [lines, setLines] = useState<Line[]>([]);
  const [invoiceDiscount, setInvoiceDiscount] = useState("");
  const [paid, setPaid] = useState("");
  const [method, setMethod] = useState<PaymentMethod>("cash");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const supported = brand.mode === "v2";

  useEffect(() => {
    if (!supported) return;
    wholesale
      .customers()
      .then((list) => {
        setCustomers(list);
        // جاي من صفحة العميل؟ (تسليم جديد للعميل ده على طول)
        const wanted = new URLSearchParams(window.location.search).get("customer");
        const found = wanted ? list.find((c) => c.id === wanted) : null;
        if (found) {
          setCustomer(found);
          setStep("items");
        }
      })
      .catch((e) => setError(opError(e)));
  }, [supported]);

  const filtered = useMemo(
    () =>
      customers.filter(
        (c) => !search || c.name.toLowerCase().includes(search.toLowerCase()) || (c.phone ?? "").includes(search)
      ),
    [customers, search]
  );

  const counts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const l of lines) map[l.product.id] = (map[l.product.id] ?? 0) + l.quantity;
    return map;
  }, [lines]);

  const lineList = (l: Line) => l.product.selling_price * l.quantity;
  const lineNet = (l: Line) => Math.max(0, lineList(l) - money(l.discount));

  const subtotal = lines.reduce((s, l) => s + lineNet(l), 0);
  const invDiscount = money(invoiceDiscount);
  const total = Math.max(0, subtotal - invDiscount);
  const paidNum = Math.min(money(paid), total);
  const remaining = Math.max(0, total - paidNum);

  function addProduct(p: Product) {
    setLines((prev) => {
      const existing = prev.find((l) => l.product.id === p.id);
      if (existing) {
        if (existing.quantity + 1 > p.current_stock) return prev;
        return prev.map((l) => (l.product.id === p.id ? { ...l, quantity: l.quantity + 1 } : l));
      }
      return [...prev, { product: p, quantity: 1, discount: "" }];
    });
  }

  function setQty(id: string, delta: number) {
    setLines((prev) =>
      prev.map((l) => {
        if (l.product.id !== id) return l;
        const next = l.quantity + delta;
        if (next < 1 || next > l.product.current_stock) return l;
        return { ...l, quantity: next };
      })
    );
  }

  async function saveNewCustomer() {
    if (!newName.trim()) {
      setError("اكتب اسم العميل");
      return;
    }
    setSavingNew(true);
    setError("");
    try {
      const created = await wholesale.addCustomer(newName, newPhone || null);
      setCustomers((prev) => [created, ...prev]);
      setCustomer(created);
      setShowNew(false);
      setStep("items");
    } catch (e) {
      setError(opError(e));
    } finally {
      setSavingNew(false);
    }
  }

  async function save() {
    if (!customer || lines.length === 0) return;
    setSaving(true);
    setError("");
    try {
      const result = await wholesale.createDelivery({
        customerId: customer.id,
        items: lines.map((l) => ({
          product_id: l.product.id,
          quantity: l.quantity,
          line_discount: money(l.discount),
        })),
        invoiceDiscount: invDiscount,
        paid: paidNum,
        paymentMethod: paidNum > 0 ? method : null,
        note: note.trim() || null,
      });
      router.replace(`/wholesale/${customer.id}?delivery=${result.delivery_id}`);
    } catch (e) {
      setError(opError(e));
      setSaving(false);
    }
  }

  if (!supported) {
    return (
      <div>
        <PageHeader showBack fallbackHref="/wholesale" title={t("wholesale_new")} />
        <p className="p-6 text-center text-sm text-gray-400 dark:text-gray-500">
          الشاشة دي بتشتغل على النسخة الجديدة من قاعدة البيانات.
        </p>
      </div>
    );
  }

  return (
    <div className="pb-28">
      <PageHeader showBack fallbackHref="/wholesale" title={t("wholesale_new")} />

      {step === "customer" && (
        <div className="space-y-3 p-4">
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="بحث باسم العميل أو الرقم..."
            className="w-full rounded-xl border border-gray-200 px-4 py-3 text-sm dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100"
            autoFocus
          />

          <button
            onClick={() => setShowNew((v) => !v)}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-brand-300 bg-brand-50 py-3 text-sm font-bold text-brand-700 dark:border-brand-500/40 dark:bg-brand-500/10 dark:text-brand-300"
          >
            <UserPlus className="h-4 w-4" />
            عميل جديد
          </button>

          {showNew && (
            <div className="space-y-2 rounded-2xl bg-white p-3 shadow-sm dark:bg-gray-900">
              <input
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="اسم العميل"
                className="w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100"
              />
              <input
                value={newPhone}
                onChange={(e) => setNewPhone(e.target.value)}
                placeholder="الرقم (اختياري)"
                inputMode="tel"
                className="w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100"
              />
              <button
                onClick={saveNewCustomer}
                disabled={savingNew}
                className="w-full rounded-xl bg-brand-600 py-2.5 text-sm font-bold text-white disabled:opacity-50"
              >
                {savingNew ? "جارِ الحفظ..." : "حفظ واختيار"}
              </button>
            </div>
          )}

          {error && (
            <p className="rounded-xl bg-red-50 p-3 text-xs font-bold text-red-600 dark:bg-red-500/10 dark:text-red-400">
              {error}
            </p>
          )}

          <ul className="space-y-2">
            {filtered.map((c) => (
              <li key={c.id}>
                <button
                  onClick={() => {
                    setCustomer(c);
                    setStep("items");
                  }}
                  className="flex w-full items-center gap-3 rounded-xl bg-white p-3 text-right shadow-sm dark:bg-gray-900"
                >
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-gray-50 text-gray-400 dark:bg-gray-800 dark:text-gray-500">
                    <User className="h-4 w-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold text-gray-900 dark:text-gray-100">{c.name}</p>
                    {c.phone && <p className="text-xs text-gray-400 dark:text-gray-500">{c.phone}</p>}
                  </div>
                  <ChevronLeft className="h-4 w-4 shrink-0 text-gray-300 dark:text-gray-600" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {step === "items" && customer && (
        <div className="space-y-3 p-4">
          <div className="flex items-center justify-between rounded-2xl bg-white p-3 shadow-sm dark:bg-gray-900">
            <div className="min-w-0">
              <p className="text-xs text-gray-400 dark:text-gray-500">العميل</p>
              <p className="truncate font-bold text-gray-900 dark:text-gray-100">{customer.name}</p>
            </div>
            <button onClick={() => setStep("customer")} className="shrink-0 text-xs font-bold text-brand-600">
              تغيير
            </button>
          </div>

          {lines.length > 0 && (
            <ul className="space-y-2">
              {lines.map((l) => (
                <li key={l.product.id} className="rounded-xl bg-white p-3 shadow-sm dark:bg-gray-900">
                  <div className="flex items-center gap-3">
                    {l.product.image_url ? (
                      <img
                        src={l.product.image_url}
                        alt={l.product.name}
                        className="h-10 w-10 shrink-0 rounded-lg border border-gray-100 object-cover dark:border-gray-800"
                      />
                    ) : (
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-gray-50 text-gray-300 dark:bg-gray-800 dark:text-gray-600">
                        <Package className="h-4 w-4" />
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold text-gray-900 dark:text-gray-100">
                        {l.product.name}
                      </p>
                      <p className="text-xs text-gray-400 dark:text-gray-500">
                        {formatEGP(l.product.selling_price)} × {l.quantity} = {formatEGP(lineList(l))}
                      </p>
                    </div>
                    <button
                      onClick={() => setLines((prev) => prev.filter((x) => x.product.id !== l.product.id))}
                      className="shrink-0 text-red-500"
                      aria-label="حذف"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="mt-2 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => setQty(l.product.id, -1)}
                        className="h-8 w-8 rounded-lg bg-gray-100 text-lg font-bold text-gray-600 dark:bg-gray-800 dark:text-gray-400"
                      >
                        −
                      </button>
                      <span className="w-8 text-center font-bold">{l.quantity}</span>
                      <button
                        onClick={() => setQty(l.product.id, 1)}
                        disabled={l.quantity >= l.product.current_stock}
                        className="h-8 w-8 rounded-lg bg-gray-100 text-lg font-bold text-gray-600 disabled:opacity-40 dark:bg-gray-800 dark:text-gray-400"
                      >
                        +
                      </button>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-gray-400 dark:text-gray-500">خصم السطر</span>
                      <input
                        value={l.discount}
                        onChange={(e) =>
                          setLines((prev) =>
                            prev.map((x) => (x.product.id === l.product.id ? { ...x, discount: e.target.value } : x))
                          )
                        }
                        inputMode="decimal"
                        placeholder="0"
                        className="w-20 rounded-lg border border-gray-200 px-2 py-1.5 text-left text-sm dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100"
                      />
                      <span className="w-24 shrink-0 text-left text-sm font-bold text-gray-900 dark:text-gray-100">
                        {formatEGP(lineNet(l))}
                      </span>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}

          <div className="rounded-2xl bg-white p-3 shadow-sm dark:bg-gray-900">
            <p className="mb-2 text-xs font-bold text-gray-400 dark:text-gray-500">إضافة منتجات</p>
            <ProductPicker counts={counts} onPick={addProduct} />
          </div>

          <div className="space-y-2 rounded-2xl bg-white p-3 shadow-sm dark:bg-gray-900">
            <div className="flex items-center justify-between text-sm">
              <span className="text-gray-500 dark:text-gray-400">الإجمالي الفرعي</span>
              <span className="font-bold text-gray-900 dark:text-gray-100">{formatEGP(subtotal)}</span>
            </div>
            <div className="flex items-center justify-between gap-2 text-sm">
              <span className="text-gray-500 dark:text-gray-400">خصم إجمالي</span>
              <input
                value={invoiceDiscount}
                onChange={(e) => setInvoiceDiscount(e.target.value)}
                inputMode="decimal"
                placeholder="0"
                className="w-28 rounded-lg border border-gray-200 px-2 py-1.5 text-left text-sm dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100"
              />
            </div>
            <div className="flex items-center justify-between border-t border-gray-100 pt-2 text-base dark:border-gray-800">
              <span className="font-bold text-gray-900 dark:text-gray-100">الإجمالي</span>
              <span className="font-extrabold text-brand-700 dark:text-brand-300">{formatEGP(total)}</span>
            </div>
            <div className="flex items-center justify-between gap-2 text-sm">
              <span className="text-gray-500 dark:text-gray-400">مدفوع الآن</span>
              <input
                value={paid}
                onChange={(e) => setPaid(e.target.value)}
                inputMode="decimal"
                placeholder="0"
                className="w-28 rounded-lg border border-gray-200 px-2 py-1.5 text-left text-sm dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100"
              />
            </div>
            {paidNum > 0 && <PaymentMethodPicker value={method} onChange={setMethod} />}
            <div className="flex items-center justify-between border-t border-gray-100 pt-2 dark:border-gray-800">
              <span className="font-bold text-gray-900 dark:text-gray-100">الباقي</span>
              <span className="font-extrabold text-red-600">{formatEGP(remaining)}</span>
            </div>
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="ملاحظة (اختياري)"
              className="w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100"
            />
          </div>

          {error && (
            <p className="rounded-xl bg-red-50 p-3 text-xs font-bold text-red-600 dark:bg-red-500/10 dark:text-red-400">
              {error}
            </p>
          )}

          {lines.length > 0 && (
            <button
              onClick={save}
              disabled={saving || invDiscount > subtotal}
              className="fixed bottom-24 left-1/2 z-40 w-[calc(100%-2rem)] max-w-[336px] -translate-x-1/2 rounded-xl bg-brand-600 py-3.5 text-sm font-bold text-white shadow-lg disabled:opacity-50"
            >
              {saving ? "جارِ الحفظ..." : `حفظ التسليم · ${formatEGP(total)}`}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
