"use client";

// ============================================================
// طلبات الجملة: قراءة من الـviews وكتابة عبر دوال القاعدة (supabase/v2/wholesale/*.sql).
// الأرقام كلها محسوبة في القاعدة، والواجهة بتعرضها زي ما هي.
// ============================================================

import { supabase } from "@/lib/supabase/client";

export interface DeliveryStatus {
  delivery_id: string;
  delivery_number: number;
  customer_id: string;
  sale_id: string;
  status: "open" | "closed" | "cancelled";
  subtotal: number;
  line_discounts: number;
  invoice_discount: number;
  total: number;
  paid_now: number;
  collected: number;
  remaining: number;
  qty_delivered: number;
  qty_sold: number;
  qty_returned: number;
  qty_on_hand: number;
  net_total: number;
  sold_value: number;
  returned_value: number;
  goods_value: number;
  created_at: string;
  closed_at: string | null;
  note: string | null;
}

export interface ItemStatus {
  item_id: string;
  delivery_id: string;
  line_no: number;
  sale_item_id: string;
  product_id: string | null;
  product_name_snapshot: string;
  // صورة المنتج اللي بتتعرض جنب السطر (من products.image_url، ولو فاضية صورة المجموعة).
  image_url: string | null;
  quantity: number;
  unit_list_price: number;
  line_discount: number;
  line_total: number;
  disc_share: number;
  net_total: number;
  qty_sold: number;
  qty_returned: number;
  qty_on_hand: number;
  sold_value: number;
  returned_value: number;
  collected: number;
  remaining: number;
}

export interface Collection {
  id: string;
  collection_number: number;
  delivery_id: string;
  customer_id: string;
  payment_id: string | null;
  amount: number;
  method: string | null;
  item_id: string | null;
  balance_after: number;
  note: string | null;
  occurred_at: string;
}

export interface WholesaleCustomer {
  id: string;
  name: string;
  phone: string | null;
}

export interface CreateDeliveryResult {
  delivery_id: string;
  delivery_number: number;
  sale_id: string;
  invoice_number: number;
  subtotal: number;
  line_discounts: number;
  invoice_discount: number;
  total: number;
  paid: number;
  remaining: number;
}

export interface CollectResult {
  collection_id: string;
  collection_number: number;
  amount: number;
  method: string | null;
  balance_after: number;
  customer_id: string;
  sale_id: string;
  delivery_number: number;
}

const num = (v: unknown): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

function normalizeDelivery(raw: Record<string, unknown>): DeliveryStatus {
  return {
    delivery_id: String(raw.delivery_id),
    delivery_number: num(raw.delivery_number),
    customer_id: String(raw.customer_id),
    sale_id: String(raw.sale_id),
    status: (raw.status as DeliveryStatus["status"]) ?? "open",
    subtotal: num(raw.subtotal),
    line_discounts: num(raw.line_discounts),
    invoice_discount: num(raw.invoice_discount),
    total: num(raw.total),
    paid_now: num(raw.paid_now),
    collected: num(raw.collected),
    remaining: num(raw.remaining),
    qty_delivered: num(raw.qty_delivered),
    qty_sold: num(raw.qty_sold),
    qty_returned: num(raw.qty_returned),
    qty_on_hand: num(raw.qty_on_hand),
    net_total: num(raw.net_total),
    sold_value: num(raw.sold_value),
    returned_value: num(raw.returned_value),
    goods_value: num(raw.goods_value),
    created_at: String(raw.created_at),
    closed_at: (raw.closed_at as string | null) ?? null,
    note: (raw.note as string | null) ?? null,
  };
}

function normalizeItem(raw: Record<string, unknown>): ItemStatus {
  return {
    item_id: String(raw.item_id),
    delivery_id: String(raw.delivery_id),
    line_no: num(raw.line_no),
    sale_item_id: String(raw.sale_item_id),
    product_id: (raw.product_id as string | null) ?? null,
    product_name_snapshot: String(raw.product_name_snapshot ?? ""),
    image_url: (raw.image_url as string | null) ?? null,
    quantity: num(raw.quantity),
    unit_list_price: num(raw.unit_list_price),
    line_discount: num(raw.line_discount),
    line_total: num(raw.line_total),
    disc_share: num(raw.disc_share),
    net_total: num(raw.net_total),
    qty_sold: num(raw.qty_sold),
    qty_returned: num(raw.qty_returned),
    qty_on_hand: num(raw.qty_on_hand),
    sold_value: num(raw.sold_value),
    returned_value: num(raw.returned_value),
    collected: num(raw.collected),
    remaining: num(raw.remaining),
  };
}

async function rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw error;
  return data as T;
}

// ============================================================
// صور بنود التسليم
// البنود جاية من view wholesale_item_status وفيه product_id بس، فالصورة
// بتتجاب من نفس المكان اللي كل الشاشات بتجيب منه: products.image_url
// (لينك كامل من التخزين). ولو المنتج نوع جوه مجموعة وملهوش صورة، بنستعمل
// صورة المجموعة — نفس اللي كارت الاختيار بيعرضه. لو الاتنين فاضيين
// (أو الصورة مش راضية تتحمّل) الواجهة بتعرض أيقونة مكانها.
// فشل الصور مش بيمنع البنود من الظهور: بنرجّع البنود زي ما هي.
// ============================================================
async function fillItemImages(items: ItemStatus[]): Promise<ItemStatus[]> {
  const productIds = [...new Set(items.map((i) => i.product_id).filter((id): id is string => !!id))];
  if (productIds.length === 0) return items;

  const { data, error } = await supabase.from("products").select("id, image_url, group_id").in("id", productIds);
  if (error) return items;

  const rows = (data ?? []) as { id: string; image_url: string | null; group_id: string | null }[];
  const byProduct = new Map<string, { image_url: string | null; group_id: string | null }>();
  for (const r of rows) byProduct.set(String(r.id), r);

  // المنتجات اللي ملهاش صورة ومربوطة بمجموعة: صورة المجموعة.
  const groupIds = [...new Set(rows.filter((r) => !r.image_url && r.group_id).map((r) => String(r.group_id)))];
  const groupImage = new Map<string, string | null>();
  if (groupIds.length > 0) {
    const { data: groups } = await supabase.from("product_groups").select("id, image_url").in("id", groupIds);
    for (const g of (groups ?? []) as { id: string; image_url: string | null }[]) {
      groupImage.set(String(g.id), g.image_url);
    }
  }

  return items.map((item) => {
    if (item.image_url || !item.product_id) return item;
    const product = byProduct.get(item.product_id);
    const url = product?.image_url || (product?.group_id ? groupImage.get(product.group_id) : null) || null;
    return { ...item, image_url: url };
  });
}

export const wholesale = {
  /** كل التسليمات، الأحدث الأول. */
  async deliveries(): Promise<DeliveryStatus[]> {
    const { data, error } = await supabase
      .from("wholesale_delivery_status")
      .select("*")
      .order("created_at", { ascending: false });
    if (error) throw error;
    return (data ?? []).map((r) => normalizeDelivery(r as Record<string, unknown>));
  },

  /** تسليم واحد ببنوده وتحصيلاته. */
  async delivery(deliveryId: string): Promise<{
    delivery: DeliveryStatus | null;
    items: ItemStatus[];
    collections: Collection[];
  }> {
    const [d, items, colls] = await Promise.all([
      supabase.from("wholesale_delivery_status").select("*").eq("delivery_id", deliveryId).maybeSingle(),
      supabase.from("wholesale_item_status").select("*").eq("delivery_id", deliveryId).order("line_no"),
      supabase
        .from("wholesale_collections")
        .select("id, collection_number, delivery_id, customer_id, payment_id, amount, method, item_id, balance_after, note, occurred_at")
        .eq("delivery_id", deliveryId)
        .order("occurred_at"),
    ]);
    if (d.error) throw d.error;
    if (items.error) throw items.error;
    if (colls.error) throw colls.error;
    return {
      delivery: d.data ? normalizeDelivery(d.data as Record<string, unknown>) : null,
      items: await fillItemImages((items.data ?? []).map((r) => normalizeItem(r as Record<string, unknown>))),
      collections: ((colls.data ?? []) as Record<string, unknown>[]).map((r) => ({
        id: String(r.id),
        collection_number: num(r.collection_number),
        delivery_id: String(r.delivery_id),
        customer_id: String(r.customer_id),
        payment_id: (r.payment_id as string | null) ?? null,
        amount: num(r.amount),
        method: (r.method as string | null) ?? null,
        item_id: (r.item_id as string | null) ?? null,
        balance_after: num(r.balance_after),
        note: (r.note as string | null) ?? null,
        occurred_at: String(r.occurred_at),
      })),
    };
  },

  /** تسليمات عميل واحد + بنودها، الأحدث الأول. */
  async customerDeliveries(customerId: string): Promise<{ deliveries: DeliveryStatus[]; items: ItemStatus[] }> {
    const { data, error } = await supabase
      .from("wholesale_delivery_status")
      .select("*")
      .eq("customer_id", customerId)
      .order("created_at", { ascending: false });
    if (error) throw error;
    const deliveries = (data ?? []).map((r) => normalizeDelivery(r as Record<string, unknown>));
    if (deliveries.length === 0) return { deliveries, items: [] };
    const ids = deliveries.map((d) => d.delivery_id);
    const { data: rows, error: itemsError } = await supabase
      .from("wholesale_item_status")
      .select("*")
      .in("delivery_id", ids)
      .order("line_no");
    if (itemsError) throw itemsError;
    const itemList = (rows ?? []).map((r) => normalizeItem(r as Record<string, unknown>));
    return { deliveries, items: await fillItemImages(itemList) };
  },

  /** كل عملاء المتجر (لاختيار العميل في تسليم جديد). */
  async customers(): Promise<WholesaleCustomer[]> {
    const { data, error } = await supabase.from("customers").select("id, name, phone").order("name");
    if (error) throw error;
    return ((data ?? []) as Record<string, unknown>[]).map((r) => ({
      id: String(r.id),
      name: String(r.name ?? ""),
      phone: (r.phone as string | null) ?? null,
    }));
  },

  /** عميل جديد من غير فاتورة (الأرصدة بتتفتح صفر زي سياسة الكاشير). */
  async addCustomer(name: string, phone: string | null): Promise<WholesaleCustomer> {
    const { data, error } = await supabase
      .from("customers")
      .insert({ name: name.trim(), phone: phone?.trim() || null })
      .select("id, name, phone")
      .single();
    if (error) throw error;
    const r = data as Record<string, unknown>;
    return { id: String(r.id), name: String(r.name ?? ""), phone: (r.phone as string | null) ?? null };
  },

  createDelivery(a: {
    customerId: string;
    items: { product_id: string; quantity: number; line_discount: number }[];
    invoiceDiscount: number;
    paid: number;
    paymentMethod: string | null;
    note?: string | null;
  }): Promise<CreateDeliveryResult> {
    return rpc<CreateDeliveryResult>("create_wholesale_delivery", {
      p_customer_id: a.customerId,
      p_items: a.items,
      p_invoice_discount: a.invoiceDiscount,
      p_paid: a.paid,
      p_payment_method: a.paymentMethod ?? "cash",
      p_note: a.note ?? null,
      p_created_at: new Date().toISOString(),
    });
  },

  markSold(itemId: string, quantity: number, note: string | null = null) {
    return rpc<{ item_id: string; qty_sold: number; qty_on_hand: number }>("wholesale_mark_sold", {
      p_item_id: itemId,
      p_quantity: quantity,
      p_note: note,
    });
  },

  collect(a: { deliveryId: string; amount: number; method: string; itemId?: string | null; note?: string | null }) {
    return rpc<CollectResult>("wholesale_collect", {
      p_delivery_id: a.deliveryId,
      p_amount: a.amount,
      p_method: a.method,
      p_item_id: a.itemId ?? null,
      p_note: a.note ?? null,
    });
  },

  returnItem(itemId: string, quantity: number, note: string | null = null) {
    return rpc<{ return_id: string; quantity: number; net_value: number; debt_reduction: number; refund_amount: number }>(
      "wholesale_return",
      { p_item_id: itemId, p_quantity: quantity, p_note: note }
    );
  },

  cancelDelivery(deliveryId: string) {
    return rpc<void>("cancel_wholesale_delivery", { p_delivery_id: deliveryId });
  },
};
