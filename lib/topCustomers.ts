import { supabase } from "@/lib/supabase/client";

export interface TopCustomer {
  name: string;
  total: number;
  invoices: number;
}

// أكثر العملاء شراءً في آخر N يوم: صافي فواتير كل عميل مسجّل (بعد خصم مرتجعه).
// العملاء النقديين (بدون حساب) مستثنين لأن مفيش اسم يترتب عليه.
export async function fetchTopCustomers(days = 30, limit = 3): Promise<TopCustomer[]> {
  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);
  const since = new Date(startOfDay);
  since.setDate(since.getDate() - (days - 1));

  const [salesRes, returnsRes, customersRes] = await Promise.all([
    supabase
      .from("sales")
      .select("customer_id, customer_name_snapshot, total")
      .eq("status", "completed")
      .gte("created_at", since.toISOString()),
    supabase
      .from("sale_returns")
      .select("net_value, sales!inner(status, customer_id)")
      .eq("sales.status", "completed")
      .gte("created_at", since.toISOString())
      .then((r: any) => (r?.error ? { data: [] as any[] } : r)),
    supabase.from("customers").select("id, name"),
  ]);

  const nameById = new Map<string, string>();
  for (const c of ((customersRes as any)?.data ?? []) as any[]) {
    if (c?.id) nameById.set(String(c.id), String(c.name ?? ""));
  }

  const agg = new Map<string, TopCustomer>();
  for (const row of ((salesRes as any)?.data ?? []) as any[]) {
    const id = row.customer_id ? String(row.customer_id) : "";
    if (!id) continue;
    const cur =
      agg.get(id) ??
      {
        name: nameById.get(id) || String(row.customer_name_snapshot ?? "") || "—",
        total: 0,
        invoices: 0,
      };
    cur.total += Number(row.total);
    cur.invoices += 1;
    agg.set(id, cur);
  }
  for (const row of ((returnsRes as any)?.data ?? []) as any[]) {
    const rel = Array.isArray(row.sales) ? row.sales[0] : row.sales;
    const id = rel?.customer_id ? String(rel.customer_id) : "";
    if (!id) continue;
    const cur = agg.get(id);
    if (!cur) continue;
    cur.total -= Number(row.net_value);
  }

  return Array.from(agg.values())
    .filter((c) => c.total > 0)
    .sort((a, b) => b.total - a.total)
    .slice(0, limit);
}
