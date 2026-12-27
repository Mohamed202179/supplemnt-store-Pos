"use client";

// ============================================================
// الباكدجات: نفس الجداول اللي الموقع بيقرأ منها (web_bundles /
// web_bundle_items / web_bundle_images) ونفس دوال المالك اللي شاشة إدارة
// الموقع بتستخدمها (web_admin_bundles / web_admin_bundle_save /
// web_admin_bundle_delete / web_admin_bundle_images...).
//
// يعني: باكدج يتعمل من الـ POS بيظهر على الموقع في نفس اللحظة، وباكدج
// يتعدّل على الموقع بيظهر هنا — مفيش نسخة تانية ولا خطوة مزامنة.
//
// الأسماء دي بتتنفّذ في schema البراند (lib/brand.ts)، ونفس الـ schema
// اللي الموقع بيقرأ منها.
// ============================================================

import { supabase } from "@/lib/supabase/client";
import { isMissingFn } from "@/lib/supabaseErrors";

export type BundlePart = {
  product_id: string;
  name: string;
  qty: number;
  price: number;
  /** خصم المنتج جوه الباكدج بالجنيه (على السطر كله، زي شاشة البيع) */
  discount: number;
};

export type Bundle = {
  id: string;
  name_ar: string;
  name_en: string;
  description_ar: string;
  description_en: string;
  image_url: string;
  price: number;
  is_active: boolean;
  parts_value: number;
  items: BundlePart[];
};

export type BundleImage = {
  image_url: string;
  position: number;
  is_main: boolean;
};

export type PickerProduct = {
  id: string;
  label: string;
  price: number;
  stock: number;
  image_url: string | null;
  search: string;
};

export type SaveResult = {
  ok?: boolean;
  id?: string;
  items?: number;
  /** true = القاعدة لسه على نسخة الدالة القديمة من غير الوصف (محتاجة ملف sql/24) */
  noDescriptions?: boolean;
};

export const MAX_BUNDLE_IMAGES = 12;

// القاعدة لسه ما اشتغلتش عليها الدوال الجديدة (ملف sql/24_web_bundles_pos.sql).
// نفس الفحص مستخدم في صور المنتجات كمان.
export { isMissingFn } from "@/lib/supabaseErrors";

async function rpc<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw error;
  return data as T;
}

const num = (v: unknown): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

function normalizePart(raw: any): BundlePart {
  return {
    product_id: String(raw?.product_id ?? ""),
    name: String(raw?.name ?? ""),
    qty: num(raw?.qty) || 1,
    price: num(raw?.price),
    discount: num(raw?.discount),
  };
}

function normalizeBundle(raw: any): Bundle {
  const items: BundlePart[] = Array.isArray(raw?.items)
    ? (raw.items as unknown[]).map(normalizePart)
    : [];
  return {
    id: String(raw?.id ?? ""),
    name_ar: String(raw?.name_ar ?? ""),
    name_en: String(raw?.name_en ?? ""),
    description_ar: String(raw?.description_ar ?? ""),
    description_en: String(raw?.description_en ?? ""),
    image_url: String(raw?.image_url ?? ""),
    price: num(raw?.price),
    is_active: raw?.is_active !== false,
    parts_value: raw?.parts_value === undefined || raw?.parts_value === null
      ? items.reduce((s, i) => s + i.price * i.qty, 0)
      : num(raw.parts_value),
    items,
  };
}

function normalizeImage(raw: any): BundleImage {
  return {
    image_url: String(raw?.image_url ?? ""),
    position: num(raw?.position),
    is_main: !!raw?.is_main,
  };
}

export function bundleTitle(b: Pick<Bundle, "name_ar" | "name_en">): string {
  return b.name_ar.trim() || b.name_en.trim() || "باكدج من غير اسم";
}

export function partsValue(items: { price: number; qty: number }[]): number {
  return items.reduce((s, i) => s + num(i.price) * num(i.qty), 0);
}

export const bundles = {
  /** كل الباكدجات (المنشور والمسودة) — نفس اللي شاشة إدارة الموقع بتقراه. */
  async list(): Promise<Bundle[]> {
    const rows = await rpc<unknown[]>("web_admin_bundles");
    return (Array.isArray(rows) ? rows : []).map(normalizeBundle);
  },

  /** صور كل الباكدجات، مفتاحها id الباكدج. */
  async images(): Promise<Record<string, BundleImage[]>> {
    const rows = await rpc<unknown[]>("web_admin_bundle_images");
    const map: Record<string, BundleImage[]> = {};
    for (const raw of Array.isArray(rows) ? rows : []) {
      const id = String((raw as any)?.bundle_id ?? "");
      if (!id) continue;
      (map[id] ||= []).push(normalizeImage(raw));
    }
    for (const key of Object.keys(map)) {
      map[key].sort((a, b) => a.position - b.position);
    }
    return map;
  },

  /**
   * حفظ باكدج. p_id فاضي = باكدج جديد، وبيترجع id بتاعه.
   * الوصف بيتبعت زي ما هو لأن دالة القاعدة بتحل الوصف القديم بالجديد:
   * لو بعتنا وصف فاضي، وصف الموقع بيتمسح.
   */
  async save(b: {
    id: string | null;
    name_ar: string;
    name_en: string;
    description_ar: string;
    description_en: string;
    image_url: string;
    price: number;
    is_active: boolean;
    items: { product_id: string; qty: number; discount?: number }[];
  }): Promise<SaveResult> {
    const base = {
      p_id: b.id || null,
      p_name_ar: b.name_ar,
      p_name_en: b.name_en,
      p_image_url: b.image_url || "",
      p_price: num(b.price),
      p_is_active: b.is_active,
      p_items: b.items.map((i) => ({
        product_id: i.product_id,
        qty: num(i.qty),
        discount: Math.max(0, num(i.discount)),
      })),
    };

    try {
      return await rpc<SaveResult>("web_admin_bundle_save", {
        ...base,
        p_description_ar: b.description_ar,
        p_description_en: b.description_en,
      });
    } catch (e) {
      if (!isMissingFn(e)) throw e;
      // نسخة أقدم من الدالة (7 معاملات، من غير الوصف): بنحفظ الباقي.
      const r = await rpc<SaveResult>("web_admin_bundle_save", base);
      return { ...r, noDescriptions: true };
    }
  },

  async saveImages(bundleId: string, images: BundleImage[]): Promise<BundleImage[]> {
    const r = await rpc<{ images?: unknown[] }>("web_admin_bundle_images_save", {
      p_bundle_id: bundleId,
      p_images: images.map((img, i) => ({
        image_url: img.image_url,
        position: i + 1,
        is_main: img.is_main,
      })),
    });
    const saved = Array.isArray(r?.images) ? r.images.map(normalizeImage) : [];
    return saved.sort((a, b) => a.position - b.position);
  },

  async remove(id: string): Promise<void> {
    await rpc("web_admin_bundle_delete", { p_id: id });
  },

  /**
   * المنتجات اللي تتحط في الباكدج: من نفس جدول products اللي الـ POS شغال عليه،
   * والسعر بسعر الموقع (storefront_prices = بعد العرض لو فيه عرض ساري)، عشان
   * «قيمة المنتجات» اللي بتظهر هنا هي نفس اللي العميل بيشوفها.
   */
  async picker(): Promise<PickerProduct[]> {
    const [prodRes, priceRes, groupRes] = await Promise.all([
      (supabase as any)
        .from("products")
        .select("id, name, flavor, size, group_id, selling_price, current_stock, image_url")
        .eq("is_active", true)
        .order("name"),
      (supabase as any).from("storefront_prices").select("product_id, site_price"),
      (supabase as any).from("product_groups").select("id, name"),
    ]);

    if (prodRes.error) throw prodRes.error;

    const sitePrice = new Map<string, number>();
    for (const row of (priceRes?.data ?? []) as any[]) {
      sitePrice.set(String(row.product_id), num(row.site_price));
    }

    const groupName = new Map<string, string>();
    for (const row of (groupRes?.data ?? []) as any[]) {
      groupName.set(String(row.id), String(row.name ?? ""));
    }

    return ((prodRes.data ?? []) as any[]).map((p) => {
      const group = p.group_id ? groupName.get(String(p.group_id)) : "";
      const base = group || String(p.name ?? "");
      const variant = [p.flavor, p.size].filter(Boolean).join(" ");
      const label = variant ? `${base} — ${variant}` : base;
      const price = sitePrice.get(String(p.id));

      return {
        id: String(p.id),
        label,
        price: price === undefined ? num(p.selling_price) : price,
        stock: num(p.current_stock),
        image_url: (p.image_url as string | null) ?? null,
        search: `${label} ${p.name ?? ""}`.toLowerCase(),
      };
    });
  },
};
