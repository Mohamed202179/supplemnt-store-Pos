"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { supabase } from "@/lib/supabase/client";
import { PRODUCT_COLS } from "@/lib/cols";
import { brand } from "@/lib/brand";
import { ops, opError } from "@/lib/ops";
import { formatEGP, getStockStatus, CartLine, Customer, Product, ProductGroup, PAYMENT_METHODS, PaymentMethod } from "@/lib/types";
import { ChevronLeft, ChevronUp, ChevronDown, ShoppingBag, Package, User, UserPlus } from "lucide-react";
import PaymentMethodIcon from "@/components/PaymentMethodIcon";

type Step = "customer" | "products" | "cart";

// Formats a Date as "YYYY-MM-DDTHH:mm" in LOCAL time (what <input type="datetime-local">
// expects) — using toISOString() directly would show UTC time and confuse the date.
function toLocalDatetimeInputValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}`;
}

export default function SalesPage() {
  const router = useRouter();
  const [step, setStep] = useState<Step>("customer");

  const [customers, setCustomers] = useState<Customer[]>([]);
  const [customerSearch, setCustomerSearch] = useState("");
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [walkIn, setWalkIn] = useState(false);
  const [walkInName, setWalkInName] = useState("");

  const [showNewCustomerForm, setShowNewCustomerForm] = useState(false);
  const [newCustomerName, setNewCustomerName] = useState("");
  const [newCustomerPhone, setNewCustomerPhone] = useState("");
  const [savingNewCustomer, setSavingNewCustomer] = useState(false);
  const [newCustomerError, setNewCustomerError] = useState("");

  const [products, setProducts] = useState<Product[]>([]);
  const [groups, setGroups] = useState<ProductGroup[]>([]);
  const [expandedGroupId, setExpandedGroupId] = useState<string | null>(null);
  const [productSearch, setProductSearch] = useState("");
  const [cart, setCart] = useState<CartLine[]>([]);

  const [discount, setDiscount] = useState("0");
  const [paidAmount, setPaidAmount] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("cash");
  const [saleDate, setSaleDate] = useState(() => toLocalDatetimeInputValue(new Date()));
  const [completing, setCompleting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    supabase
      .from("customers")
      .select("*")
      .order("name")
      .then(({ data }) => setCustomers((data ?? []) as Customer[]));
    (supabase as any)
      .from("products")
      .select(`${PRODUCT_COLS}, categories(name)`)
      .eq("is_active", true)
      .order("name")
      .then(({ data }: any) => setProducts((data ?? []) as unknown as Product[]));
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

  function productDisplayName(p: Product): string {
    const group = p.group_id ? groupsById.get(p.group_id) : null;
    if (!group) return p.name;
    const variantLabel = [p.flavor, p.size].filter(Boolean).join(" ");
    return variantLabel ? `${group.name} — ${variantLabel}` : group.name;
  }

  const filteredCustomers = useMemo(
    () =>
      customers.filter(
        (c) =>
          !customerSearch ||
          c.name.toLowerCase().includes(customerSearch.toLowerCase()) ||
          (c.phone ?? "").includes(customerSearch)
      ),
    [customers, customerSearch]
  );

  const filteredProducts = useMemo(
    () =>
      products.filter(
        (p) =>
          !p.group_id &&
          (!productSearch ||
            p.name.toLowerCase().includes(productSearch.toLowerCase()) ||
            (p.barcode ?? "").includes(productSearch))
      ),
    [products, productSearch]
  );

  const filteredGroups = useMemo(() => {
    return groups
      .map((g) => {
        const variants = products.filter((p) => p.group_id === g.id);
        const matches =
          !productSearch ||
          g.name.toLowerCase().includes(productSearch.toLowerCase()) ||
          variants.some(
            (v) =>
              v.name.toLowerCase().includes(productSearch.toLowerCase()) ||
              (v.barcode ?? "").includes(productSearch)
          );
        return { group: g, variants, matches };
      })
      .filter((entry) => entry.variants.length > 0 && entry.matches);
  }, [groups, products, productSearch]);

  const subtotal = useMemo(
    () => cart.reduce((sum, line) => sum + line.product.selling_price * line.quantity, 0),
    [cart]
  );
  // خصم كل سطر: بالجنيه، ومش بيعدّي إجمالي السطر نفسه.
  const round2 = (n: number) => Math.round(n * 100) / 100;
  const lineGross = (l: CartLine) => round2(l.product.selling_price * l.quantity);
  const lineDiscountOf = (l: CartLine) => Math.min(Math.max(Number(l.discount ?? 0) || 0, 0), lineGross(l));
  const lineNetOf = (l: CartLine) => round2(lineGross(l) - lineDiscountOf(l));
  // مجموع خصومات المنتجات + الخصم الإضافي على الفاتورة = إجمالي الخصم.
  const itemsDiscount = round2(cart.reduce((sum, l) => sum + lineDiscountOf(l), 0));
  const invoiceDiscount = Math.max(0, Number(discount || 0) || 0);
  const totalDiscount = round2(itemsDiscount + invoiceDiscount);
  const total = Math.max(0, round2(subtotal - totalDiscount));
  const paid = Number(paidAmount || 0);
  const remaining = Math.max(0, total - paid);

  function addToCart(product: Product) {
    setCart((prev) => {
      const existing = prev.find((l) => l.product.id === product.id);
      if (existing) {
        if (existing.quantity + 1 > product.current_stock) return prev;
        return prev.map((l) =>
          l.product.id === product.id ? { ...l, quantity: l.quantity + 1 } : l
        );
      }
      if (product.current_stock < 1) return prev;
      return [...prev, { product, quantity: 1 }];
    });
  }

  function changeQty(productId: string, delta: number) {
    setCart((prev) =>
      prev
        .map((l) => {
          if (l.product.id !== productId) return l;
          const newQty = l.quantity + delta;
          if (newQty > l.product.current_stock) return l;
          return { ...l, quantity: newQty };
        })
        .filter((l) => l.quantity > 0)
    );
  }

  function removeLine(productId: string) {
    setCart((prev) => prev.filter((l) => l.product.id !== productId));
  }

  // خصم على منتج واحد في الفاتورة. بيتخزّن على السطر، وبيتقصّ لو أكبر من
  // إجمالي السطر، ولو الكمية قلت بعد كده الحساب بيقصّه تاني وقت الجمع.
  function setLineDiscount(productId: string, value: string) {
    const raw = Number(value);
    setCart((prev) =>
      prev.map((l) => {
        if (l.product.id !== productId) return l;
        const gross = l.product.selling_price * l.quantity;
        const v = Number.isFinite(raw) ? Math.min(Math.max(raw, 0), gross) : 0;
        return { ...l, discount: v };
      })
    );
  }

  async function createNewCustomer(e: React.FormEvent) {
    e.preventDefault();
    setNewCustomerError("");

    if (!newCustomerName.trim()) {
      setNewCustomerError("اسم العميل مطلوب");
      return;
    }

    setSavingNewCustomer(true);
    const { data: customer, error: insertErr } = await supabase
      .from("customers")
      .insert({
        name: newCustomerName.trim(),
        phone: newCustomerPhone.trim() || null,
        current_debt: 0,
        total_purchases: 0,
      })
      .select()
      .single();
    setSavingNewCustomer(false);

    if (insertErr || !customer) {
      setNewCustomerError("حدث خطأ أثناء حفظ العميل، حاول مرة أخرى");
      return;
    }

    const newCustomer = customer as Customer;
    setCustomers((prev) => [...prev, newCustomer]);
    setSelectedCustomer(newCustomer);
    setWalkIn(false);
    setShowNewCustomerForm(false);
    setNewCustomerName("");
    setNewCustomerPhone("");
    setStep("products");
  }

  async function completeSale() {
    setError("");

    if (cart.length === 0) {
      setError("أضف منتجًا واحدًا على الأقل");
      return;
    }
    if (!selectedCustomer && !walkIn) {
      setError("اختر عميلًا أو بيع نقدي");
      return;
    }
    if (walkIn && selectedCustomer) {
      setError("اختر إما عميل مسجل أو بيع نقدي، وليس الاثنين");
      return;
    }

    for (const line of cart) {
      if (line.quantity > line.product.current_stock) {
        setError(`الكمية المطلوبة من "${productDisplayName(line.product)}" غير متوفرة في المخزون.`);
        return;
      }
    }

    const chosenDate = new Date(saleDate);
    if (Number.isNaN(chosenDate.getTime())) {
      setError("تاريخ العملية غير صحيح");
      return;
    }
    if (chosenDate.getTime() > Date.now() + 60000) {
      setError("لا يمكن اختيار تاريخ في المستقبل");
      return;
    }
    const saleTimestamp = chosenDate.toISOString();

    if (brand.mode === "v2") {
      setCompleting(true);
      try {
        await ops.createSale({
          customerId: selectedCustomer?.id ?? null,
          walkInName: walkInName.trim(),
          items: cart.map((l) => ({ product_id: l.product.id, quantity: l.quantity })),
          discount: totalDiscount,
          paid,
          createdAt: saleTimestamp,
          paymentMethod: paid > 0 ? paymentMethod : null,
        });
        setCompleting(false);
        router.replace("/");
        router.refresh();
      } catch (e) {
        setCompleting(false);
        setError(opError(e));
      }
      return;
    }

    setCompleting(true);

    // Gross line profit (selling - cost per item), then subtract the
    // whole-invoice discount — a discount reduces revenue without reducing
    // cost, so it must come off profit too, not just off the customer's total.
    const grossLineProfit = cart.reduce(
      (sum, l) => sum + (l.product.selling_price - l.product.purchase_price) * l.quantity,
      0
    );
    const profit = grossLineProfit - totalDiscount;

    const paymentStatus = remaining <= 0 ? "paid" : paid <= 0 ? "unpaid" : "partial";

    const { data: sale, error: saleErr } = await supabase
      .from("sales")
      .insert({
        customer_id: selectedCustomer?.id ?? null,
        customer_name_snapshot: selectedCustomer ? null : walkInName.trim() || "عميل نقدي",
        subtotal,
        discount: totalDiscount,
        total,
        paid_amount: paid,
        remaining_amount: remaining,
        payment_status: paymentStatus,
        profit,
        created_at: saleTimestamp,
      })
      .select()
      .single();

    if (saleErr || !sale) {
      setCompleting(false);
      setError("حدث خطأ أثناء إنشاء الفاتورة، حاول مرة أخرى");
      return;
    }

    for (const line of cart) {
      await supabase.from("sale_items").insert({
        sale_id: sale.id,
        product_id: line.product.id,
        product_name_snapshot: productDisplayName(line.product),
        quantity: line.quantity,
        unit_price: line.product.selling_price,
        unit_cost: line.product.purchase_price,
        // إجمالي السطر بعد خصمه هو اللي بيتسجل، وسعر الوحدة بيفضل سعر القايمة،
        // فخصم كل منتج يبقى مستخرج من الفاتورة نفسها (unit_price × الكمية − line_total).
        line_total: lineNetOf(line),
      });

      const newStock = line.product.current_stock - line.quantity;
      await supabase.from("products").update({ current_stock: newStock }).eq("id", line.product.id);

      await supabase.from("stock_movements").insert({
        product_id: line.product.id,
        type: "sale",
        quantity: -line.quantity,
        reference: `فاتورة رقم ${sale.invoice_number}`,
        previous_stock: line.product.current_stock,
        new_stock: newStock,
        created_at: saleTimestamp,
      });
    }

    if (selectedCustomer) {
      await supabase
        .from("customers")
        .update({
          current_debt: selectedCustomer.current_debt + remaining,
          total_purchases: selectedCustomer.total_purchases + total,
          last_transaction_at: new Date().toISOString(),
        })
        .eq("id", selectedCustomer.id);
    }

    setCompleting(false);
    router.replace("/");
    router.refresh();
  }

  return (
    <div>
      <div className="sticky top-0 z-30 border-b border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-4 py-3">
        <div className="flex items-center justify-between">
          <h1 className="text-lg font-bold text-gray-900 dark:text-gray-100">بيع جديد</h1>
          <Link href="/sales/history" className="flex items-center gap-0.5 text-xs font-semibold text-brand-600 dark:text-brand-300">
            سجل المبيعات
            <ChevronLeft className="h-3.5 w-3.5" />
          </Link>
        </div>
        <div className="mt-2 flex gap-2 text-xs font-semibold">
          <StepPill active={step === "customer"} done={!!selectedCustomer || walkIn} onClick={() => setStep("customer")}>
            1. العميل
          </StepPill>
          <StepPill active={step === "products"} done={cart.length > 0} onClick={() => setStep("products")}>
            2. المنتجات
          </StepPill>
          <StepPill active={step === "cart"} done={false} onClick={() => setStep("cart")}>
            3. الدفع
          </StepPill>
        </div>
      </div>

      {step === "customer" && (
        <div className="space-y-3 p-4">
          <button
            onClick={() => {
              setWalkIn(true);
              setSelectedCustomer(null);
              setStep("products");
            }}
            className="w-full rounded-xl border-2 border-dashed border-gray-300 bg-white dark:bg-gray-900 py-3 text-sm font-bold text-gray-600 dark:text-gray-400"
          >
            <User className="mx-auto mb-1 h-5 w-5" />
            بيع نقدي (عميل بدون حساب)
          </button>

          <button
            onClick={() => setShowNewCustomerForm((s) => !s)}
            className="w-full rounded-xl border-2 border-dashed border-brand-300 bg-brand-50 dark:bg-brand-500/10 py-3 text-sm font-bold text-brand-700 dark:text-brand-300"
          >
            <UserPlus className="mx-auto mb-1 h-5 w-5" />
            {showNewCustomerForm ? "إغلاق" : "+ عميل جديد (يُحفظ تلقائيًا)"}
          </button>

          {showNewCustomerForm && (
            <form
              onSubmit={createNewCustomer}
              className="space-y-2 rounded-xl border border-brand-200 dark:border-brand-800 bg-white dark:bg-gray-900 p-3"
            >
              {newCustomerError && <p className="text-xs text-red-600">{newCustomerError}</p>}
              <input
                value={newCustomerName}
                onChange={(e) => setNewCustomerName(e.target.value)}
                placeholder="اسم العميل *"
                className="w-full rounded-xl border border-gray-200 dark:border-gray-700 px-4 py-3 text-sm dark:bg-gray-800 dark:text-gray-100"
              />
              <input
                value={newCustomerPhone}
                onChange={(e) => setNewCustomerPhone(e.target.value)}
                placeholder="رقم الهاتف (اختياري)"
                inputMode="tel"
                className="w-full rounded-xl border border-gray-200 dark:border-gray-700 px-4 py-3 text-sm dark:bg-gray-800 dark:text-gray-100"
              />
              <button
                type="submit"
                disabled={savingNewCustomer}
                className="w-full rounded-xl bg-brand-600 py-3 text-sm font-bold text-white disabled:opacity-60"
              >
                {savingNewCustomer ? "جارِ الحفظ..." : "حفظ واختيار العميل"}
              </button>
            </form>
          )}

          {walkIn && (
            <input
              value={walkInName}
              onChange={(e) => setWalkInName(e.target.value)}
              placeholder="اسم العميل (اختياري)"
              className="w-full rounded-xl border border-gray-200 dark:border-gray-700 px-4 py-3 text-sm dark:bg-gray-800 dark:text-gray-100"
            />
          )}

          <input
            value={customerSearch}
            onChange={(e) => setCustomerSearch(e.target.value)}
            placeholder="بحث عن عميل مسجل..."
            className="w-full rounded-xl border border-gray-200 dark:border-gray-700 px-4 py-3 text-sm dark:bg-gray-800 dark:text-gray-100"
          />

          <ul className="space-y-2">
            {filteredCustomers.map((c) => (
              <li key={c.id}>
                <button
                  onClick={() => {
                    setSelectedCustomer(c);
                    setWalkIn(false);
                    setStep("products");
                  }}
                  className={`w-full rounded-xl border p-3 text-right text-sm ${
                    selectedCustomer?.id === c.id ? "border-brand-500 bg-brand-50" : "border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900"
                  }`}
                >
                  <p className="font-bold text-gray-900 dark:text-gray-100">{c.name}</p>
                  <p className="text-xs text-gray-400 dark:text-gray-500">{c.phone || "-"}</p>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {step === "products" && (
        <div className="space-y-3 p-4">
          <input
            value={productSearch}
            onChange={(e) => setProductSearch(e.target.value)}
            placeholder="بحث بالاسم أو الباركود..."
            className="w-full rounded-xl border border-gray-200 dark:border-gray-700 px-4 py-3 text-sm dark:bg-gray-800 dark:text-gray-100"
            autoFocus
          />

          <ul className="space-y-2">
            {filteredGroups.map(({ group, variants }) => {
              const expanded = expandedGroupId === group.id;
              return (
                <li key={group.id} className="rounded-xl bg-white dark:bg-gray-900 shadow-sm">
                  <button
                    onClick={() => setExpandedGroupId(expanded ? null : group.id)}
                    className="flex w-full items-center gap-3 p-3 text-right"
                  >
                    {group.image_url ? (
                      <img
                        src={group.image_url}
                        alt={group.name}
                        className="h-10 w-10 shrink-0 rounded-lg border border-gray-100 dark:border-gray-800 object-cover"
                      />
                    ) : (
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-gray-50 dark:bg-gray-800 text-gray-300 dark:text-gray-600">
                        <ShoppingBag className="h-5 w-5" />
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold text-gray-900 dark:text-gray-100">{group.name}</p>
                      <p className="text-xs text-gray-400 dark:text-gray-500">{variants.length} طعم/حجم — اضغط للاختيار</p>
                    </div>
                    <span className="shrink-0 text-gray-300 dark:text-gray-600">
                      {expanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                    </span>
                  </button>

                  {expanded && (
                    <div className="space-y-2 border-t border-gray-100 dark:border-gray-800 p-3">
                      {variants.map((v) => {
                        const status = getStockStatus(v);
                        const inCart = cart.find((l) => l.product.id === v.id);
                        return (
                          <div
                            key={v.id}
                            className="flex items-center gap-2.5 rounded-lg bg-gray-50 dark:bg-gray-800 p-2.5"
                          >
                            {v.image_url ? (
                              <img
                                src={v.image_url}
                                alt={v.flavor ?? ""}
                                className="h-9 w-9 shrink-0 rounded-lg border border-gray-100 dark:border-gray-700 object-cover"
                              />
                            ) : (
                              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white dark:bg-gray-900 text-gray-300 dark:text-gray-600">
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
                              onClick={() => addToCart(v)}
                              className="mr-2 shrink-0 rounded-lg bg-brand-600 px-3 py-2 text-xs font-bold text-white disabled:bg-gray-200 disabled:text-gray-400 dark:text-gray-500"
                            >
                              {inCart ? `+ (${inCart.quantity})` : "إضافة"}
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
              const inCart = cart.find((l) => l.product.id === p.id);
              return (
                <li
                  key={p.id}
                  className="flex items-center gap-3 rounded-xl bg-white dark:bg-gray-900 p-3 shadow-sm"
                >
                  {p.image_url ? (
                    <img
                      src={p.image_url}
                      alt={p.name}
                      className="h-11 w-11 shrink-0 rounded-lg border border-gray-100 dark:border-gray-800 object-cover"
                    />
                  ) : (
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-gray-50 dark:bg-gray-800 text-gray-300 dark:text-gray-600">
                      <Package className="h-5 w-5" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold text-gray-900 dark:text-gray-100">{p.name}</p>
                    <p className="text-xs text-gray-400 dark:text-gray-500">
                      {formatEGP(p.selling_price)} · متاح {p.current_stock}
                    </p>
                  </div>
                  <button
                    disabled={status === "out"}
                    onClick={() => addToCart(p)}
                    className="mr-2 shrink-0 rounded-lg bg-brand-600 px-3 py-2 text-xs font-bold text-white disabled:bg-gray-200 disabled:text-gray-400 dark:text-gray-500"
                  >
                    {inCart ? `+ (${inCart.quantity})` : "إضافة"}
                  </button>
                </li>
              );
            })}
          </ul>

          {cart.length > 0 && (
            <button
              onClick={() => setStep("cart")}
              className="fixed bottom-24 left-1/2 z-40 w-[calc(100%-2rem)] max-w-[336px] -translate-x-1/2 rounded-xl bg-brand-600 py-3.5 text-sm font-bold text-white shadow-lg"
            >
              عرض السلة ({cart.reduce((s, l) => s + l.quantity, 0)}) · {formatEGP(subtotal)}
            </button>
          )}
        </div>
      )}

      {step === "cart" && (
        <div className="space-y-3 p-4">
          {cart.length === 0 ? (
            <p className="py-10 text-center text-sm text-gray-400 dark:text-gray-500">السلة فارغة</p>
          ) : (
            <ul className="space-y-2">
              {cart.map((line) => (
                <li key={line.product.id} className="rounded-xl bg-white dark:bg-gray-900 p-3 shadow-sm">
                  <div className="flex items-center gap-3">
                    {line.product.image_url ? (
                      <img
                        src={line.product.image_url}
                        alt={productDisplayName(line.product)}
                        className="h-10 w-10 shrink-0 rounded-lg border border-gray-100 dark:border-gray-800 object-cover"
                      />
                    ) : (
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-gray-50 dark:bg-gray-800 text-gray-300 dark:text-gray-600">
                        <Package className="h-4 w-4" />
                      </div>
                    )}
                    <p className="min-w-0 flex-1 truncate text-sm font-bold text-gray-900 dark:text-gray-100">{productDisplayName(line.product)}</p>
                    <button onClick={() => removeLine(line.product.id)} className="shrink-0 text-xs text-red-500">
                      حذف
                    </button>
                  </div>
                  <div className="mt-2 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => changeQty(line.product.id, -1)}
                        className="h-8 w-8 rounded-lg bg-gray-100 dark:bg-gray-800 text-lg font-bold text-gray-600 dark:text-gray-400 dark:text-gray-500"
                      >
                        −
                      </button>
                      <span className="w-8 text-center font-bold">{line.quantity}</span>
                      <button
                        onClick={() => changeQty(line.product.id, 1)}
                        disabled={line.quantity >= line.product.current_stock}
                        className="h-8 w-8 rounded-lg bg-gray-100 dark:bg-gray-800 text-lg font-bold text-gray-600 dark:text-gray-400 dark:text-gray-500 disabled:opacity-40"
                      >
                        +
                      </button>
                    </div>
                    <div className="shrink-0 text-end leading-tight">
                      {lineDiscountOf(line) > 0 && (
                        <div className="text-[11px] text-gray-400 dark:text-gray-500">
                          قبل الخصم {formatEGP(lineGross(line))}
                        </div>
                      )}
                      <span className="font-bold text-brand-700 dark:text-brand-300">
                        {formatEGP(lineNetOf(line))}
                      </span>
                    </div>
                  </div>
                  {/* خصم المنتج نفسه: بيتخصم من السطر، ومجموعه بيظهر في «خصم المنتجات»
                      تحت في صندوق الحساب. */}
                  <div className="mt-2 flex items-center justify-between gap-2 border-t border-gray-100 dark:border-gray-800 pt-2">
                    <label className="flex min-w-0 items-center gap-2 text-xs font-semibold text-gray-500 dark:text-gray-400">
                      <span className="shrink-0">خصم المنتج</span>
                      <input
                        value={line.discount ? String(line.discount) : ""}
                        onChange={(e) => setLineDiscount(line.product.id, e.target.value)}
                        type="number"
                        inputMode="decimal"
                        min={0}
                        max={lineGross(line)}
                        placeholder="0"
                        className="w-20 rounded-lg border border-gray-200 dark:border-gray-700 px-2 py-1 text-left dark:bg-gray-800 dark:text-gray-100"
                      />
                    </label>
                    {lineDiscountOf(line) > 0 && (
                      <span className="shrink-0 whitespace-nowrap text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                        توفير {formatEGP(lineDiscountOf(line))}
                      </span>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}

          <div className="rounded-xl bg-white dark:bg-gray-900 p-4 shadow-sm">
            <label className="block">
              <span className="mb-1.5 block text-xs font-semibold text-gray-600 dark:text-gray-400 dark:text-gray-500">
                تاريخ ووقت العملية (لتسجيل مبيعات قديمة بأثر رجعي)
              </span>
              <input
                value={saleDate}
                onChange={(e) => setSaleDate(e.target.value)}
                type="datetime-local"
                max={toLocalDatetimeInputValue(new Date())}
                className="w-full rounded-xl border border-gray-200 dark:border-gray-700 px-4 py-3 text-sm dark:bg-gray-800 dark:text-gray-100"
              />
            </label>
          </div>

          <div className="space-y-2 rounded-xl bg-white dark:bg-gray-900 p-4 shadow-sm">
            <Row label="الإجمالي قبل الخصم" value={formatEGP(subtotal)} />
            <Row label="خصم المنتجات" value={formatEGP(itemsDiscount)} />
            <label className="flex items-center justify-between text-sm">
              <span className="text-gray-500 dark:text-gray-400 dark:text-gray-500">خصم إضافي على الفاتورة</span>
              <input
                value={discount}
                onChange={(e) => setDiscount(e.target.value)}
                type="number"
                inputMode="decimal"
                min={0}
                className="w-24 rounded-lg border border-gray-200 dark:border-gray-700 px-2 py-1 text-left"
              />
            </label>
            <Row label="إجمالي الخصم" value={formatEGP(totalDiscount)} />
            <Row label="الإجمالي بعد الخصم" value={formatEGP(total)} bold />
            <label className="flex items-center justify-between text-sm">
              <span className="text-gray-500 dark:text-gray-400 dark:text-gray-500">المبلغ المدفوع</span>
              <input
                value={paidAmount}
                onChange={(e) => setPaidAmount(e.target.value)}
                type="number"
                inputMode="decimal"
                min={0}
                placeholder={String(total)}
                className="w-24 rounded-lg border border-gray-200 dark:border-gray-700 px-2 py-1 text-left"
              />
            </label>
            <Row label="المتبقي (دين)" value={formatEGP(remaining)} tone={remaining > 0 ? "danger" : "default"} />
          </div>

          {/* طريقة الدفع (بتتسجل في البراندات الجديدة) — مش بتظهر لو الفاتورة آجلة بالكامل */}
          {brand.mode === "v2" && paid <= 0 && cart.length > 0 && (
            <p className="rounded-xl bg-amber-50 p-3 text-xs text-amber-700 dark:bg-amber-900/20 dark:text-amber-300">
              الفاتورة آجلة بالكامل (دين) — مفيش طريقة دفع دلوقتي، هتتسجل لما العميل يدفع.
            </p>
          )}
          {brand.mode === "v2" && paid > 0 && (
            <div className="space-y-2 rounded-xl bg-white p-4 shadow-sm dark:bg-gray-900">
              <p className="text-sm text-gray-500 dark:text-gray-400">طريقة الدفع</p>
              <div className="grid grid-cols-3 gap-2">
                {PAYMENT_METHODS.map((m) => {
                  const active = paymentMethod === m.value;
                  return (
                    <button
                      key={m.value}
                      type="button"
                      onClick={() => setPaymentMethod(m.value)}
                      aria-pressed={active}
                      className={`flex min-w-0 flex-col items-center justify-center gap-1 rounded-xl border-2 px-1 py-3 text-xs font-bold ${
                        active
                          ? "border-brand-600 bg-brand-600 text-white"
                          : "border-gray-200 bg-white text-gray-700 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200"
                      }`}
                    >
                      <PaymentMethodIcon method={m.value} className="h-8 w-8" />
                      <span className="max-w-full truncate">{m.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {error && <div className="rounded-xl bg-red-50 p-3 text-sm text-red-600">{error}</div>}

          <button
            onClick={completeSale}
            disabled={completing || cart.length === 0}
            className="w-full rounded-xl bg-brand-600 py-4 text-base font-bold text-white shadow-sm disabled:opacity-60"
          >
            {completing ? "جارِ الحفظ..." : "إتمام البيع"}
          </button>
        </div>
      )}
    </div>
  );
}

function StepPill({
  active,
  done,
  onClick,
  children,
}: {
  active: boolean;
  done: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      className={`flex-1 rounded-full py-1.5 ${
        active ? "bg-brand-600 text-white" : done ? "bg-brand-50 text-brand-700" : "bg-gray-100 dark:bg-gray-800 text-gray-400 dark:text-gray-500"
      }`}
    >
      {children}
    </button>
  );
}

function Row({
  label,
  value,
  bold,
  tone,
}: {
  label: string;
  value: string;
  bold?: boolean;
  tone?: "default" | "danger";
}) {
  return (
    <div className="flex items-center justify-between text-sm">
      <span className="text-gray-500 dark:text-gray-400 dark:text-gray-500">{label}</span>
      <span
        className={`${bold ? "text-base font-bold" : "font-semibold"} ${
          tone === "danger" ? "text-red-600" : "text-gray-900 dark:text-gray-100"
        }`}
      >
        {value}
      </span>
    </div>
  );
}
