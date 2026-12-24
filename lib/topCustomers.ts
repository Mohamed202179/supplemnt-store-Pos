import { supabase } from "@/lib/supabase/client";

// القيمة الافتراضية لو الإعداد لسه ما اتظبطش أو العمود لسه ما اتعملش في القاعدة.
const DEFAULT_PREFIX = "كابتن";

// بداية اسم العميل من إعدادات النظام (POS → الإعدادات → ترتيب العملاء).
// كل براند بيقرا من schema بتاعه، فالقيمة مستقلة لكل نظام.
async function loadNamePrefix(): Promise<string> {
  const { data, error } = await supabase
    .from("app_settings")
    .select("*")
    .eq("id", 1)
    .single();
  if (error || !data) return DEFAULT_PREFIX;
  const v = (data as any).top_customers_prefix;
  // العمود لسه ما اتعملش (الـSQL ما اتشغّلش) → نرجع للافتراضي بدل ما نكسر الشاشة
  if (v === undefined) return DEFAULT_PREFIX;
  return String(v ?? "").trim();
}

export interface TopCustomer {
  name: string;
  units: number;
  invoices: number;
}

// أكثر العملاء شراءً في آخر N يوم بعدد القطع اللي اشتراها (مش بالمبلغ).
// المرتجع بيتخصم من نفس العدّاد، والعملاء النقديين (بدون حساب) مستثنين
// لأن مفيش اسم يترتب عليه.
export async function fetchTopCustomers(limit = 3): Promise<TopCustomer[]> {
  // الفترة: الشهر الميلادي الحالي (من أول يوم لآخر يوم فيه) — نفس فترة كارت
  // الأكثر مبيعًا في الداشبورد.
  const now = new Date();
  const since = new Date(now.getFullYear(), now.getMonth(), 1);
  const until = new Date(now.getFullYear(), now.getMonth() + 1, 1);

  const [itemsRes, returnsRes, customersRes, prefix] = await Promise.all([
    supabase
      .from("sale_items")
      .select("quantity, sales!inner(status, created_at, customer_id)")
      .eq("sales.status", "completed")
      .gte("sales.created_at", since.toISOString())
      .lt("sales.created_at", until.toISOString()),
    supabase
      .from("sale_return_items")
      .select("quantity, sale_returns!inner(created_at, sales!inner(status, customer_id))")
      .eq("sale_returns.sales.status", "completed")
      .gte("sale_returns.created_at", since.toISOString())
      .lt("sale_returns.created_at", until.toISOString())
      .then((r: any) => (r?.error ? { data: [] as any[] } : r)),
    supabase.from("customers").select("id, name"),
    loadNamePrefix(),
  ]);

  const nameById = new Map<string, string>();
  for (const c of ((customersRes as any)?.data ?? []) as any[]) {
    if (c?.id) nameById.set(String(c.id), String(c.name ?? ""));
  }

  const agg = new Map<string, TopCustomer & { sales: Set<string> }>();
  for (const row of ((itemsRes as any)?.data ?? []) as any[]) {
    const sale = Array.isArray(row.sales) ? row.sales[0] : row.sales;
    const id = sale?.customer_id ? String(sale.customer_id) : "";
    if (!id) continue;
    const cur =
      agg.get(id) ??
      { name: nameById.get(id) || "—", units: 0, invoices: 0, sales: new Set<string>() };
    cur.units += Number(row.quantity);
    cur.invoices += 1;
    agg.set(id, cur);
  }
  for (const row of ((returnsRes as any)?.data ?? []) as any[]) {
    const ret = Array.isArray(row.sale_returns) ? row.sale_returns[0] : row.sale_returns;
    const sale = ret && (Array.isArray(ret.sales) ? ret.sales[0] : ret.sales);
    const id = sale?.customer_id ? String(sale.customer_id) : "";
    if (!id) continue;
    const cur = agg.get(id);
    if (!cur) continue;
    cur.units -= Number(row.quantity);
  }

  return Array.from(agg.values())
    .filter((c) => !prefix || c.name.trim().toLowerCase().startsWith(prefix.toLowerCase()))
    .filter((c) => c.units > 0)
    .sort((a, b) => b.units - a.units)
    .slice(0, limit)
    .map(({ name, units, invoices }) => ({ name, units, invoices }));
}
