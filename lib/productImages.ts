"use client";

// ============================================================
// صور المنتجات الزيادة (جاليري صفحة المنتج على الموقع).
// نفس جدول الموقع web_product_images ونفس دوال المالك اللي شاشة إدارة الموقع
// بتستخدمها (sql/17_web_product_images.sql):
//   web_admin_product_images()                 كل الصور
//   web_admin_product_images_save(id, images) حفظ صور منتج واحد
//
// المفتاح (p_product_id) هو نفسه اللي الموقع بيستخدمه: مجموعة المنتج
// (group_id) لو المنتج ليه أطعمة/أحجام، وإلا المنتج نفسه. عشان كده صور
// المنتج الواحد بتتشارك بين كل الأنواع بتاعته على الموقع.
//
// الصورة الواحدة القديمة (products.image_url) مش بتتغيّر من هنا: دي صورة
// الـ POS والكاشير، والموقع بيعرضها لو مفيش جاليري.
// ============================================================

import { supabase } from "@/lib/supabase/client";
import { brand } from "@/lib/brand";
import type { GalleryImage } from "@/components/ImageGallery";

export const MAX_PRODUCT_IMAGES = 12;

// الدوال بتاعت الموقع عايشة في schema البراند على الموقع (daily_dose / bfit /
// mr_supplement) مش في schema الـPOS (public بالنسبة لـDaily Dose). النداء على
// الـschema الصح، وإلا الدالة مش بتتلاقى والصور ما بتتحفظش خالص.
async function rpc<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await supabase.schema(brand.webSchema).rpc(fn, args);
  if (error) throw error;
  return data as T;
}

const num = (v: unknown): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

function normalize(raw: any): GalleryImage {
  return {
    image_url: String(raw?.image_url ?? ""),
    position: num(raw?.position),
    is_main: !!raw?.is_main,
  };
}

export const productImages = {
  /** كل صور كل المنتجات، مفتاحها product_id (أو group_id). */
  async all(): Promise<Record<string, GalleryImage[]>> {
    const rows = await rpc<unknown[]>("web_admin_product_images");
    const map: Record<string, GalleryImage[]> = {};
    for (const raw of Array.isArray(rows) ? rows : []) {
      const id = String((raw as any)?.product_id ?? "");
      if (!id) continue;
      (map[id] ||= []).push(normalize(raw));
    }
    for (const key of Object.keys(map)) {
      map[key].sort((a, b) => a.position - b.position);
    }
    return map;
  },

  /** حفظ صور منتج واحد: القايمة بتحل مكان اللي موجودة (زي شاشة الموقع). */
  async save(productKey: string, images: GalleryImage[]): Promise<GalleryImage[]> {
    const r = await rpc<{ images?: unknown[] }>("web_admin_product_images_save", {
      p_product_id: productKey,
      p_images: images.map((img, i) => ({
        image_url: img.image_url,
        position: i + 1,
        is_main: img.is_main,
      })),
    });
    const saved = Array.isArray(r?.images) ? r.images.map(normalize) : [];
    return saved.sort((a, b) => a.position - b.position);
  },
};

// ============================================================
// صورة المنتج الواحدة اللي في الـPOS (products.image_url) مش كفاية لوحدها:
// المتجر بيعرض صورة المنتج من جدول صور الموقع (web_product_images) الأول،
// وصورة الـPOS بتبقى بس احتياطي لما مفيش صور في الجدول. فمن غير الدالة دي،
// أي صورة بتتغيّر من الـPOS بتتحفظ صح وبرضه المتجر بيفضل يعرض القديمة.
// ============================================================

/**
 * بتخلي الصورة دي هي الأساسية في صور الموقع لنفس المفتاح (مجموعة أو منتج).
 * باقي صور الجاليري بتفضل مكانها ورا الصورة الجديدة، والصور الزيادة عن الحد
 * بتتشال من آخر القايمة.
 */
export async function setSiteMainImage(productKey: string, url: string, existing?: GalleryImage[]): Promise<void> {
  if (!productKey || !url) return;
  const rest = (existing ?? (await productImages.all())[productKey] ?? []).filter(
    (img) => img.image_url !== url
  );
  const next: GalleryImage[] = [
    { image_url: url, position: 1, is_main: true },
    ...rest.slice(0, MAX_PRODUCT_IMAGES - 1).map((img, i) => ({
      ...img,
      position: i + 2,
      is_main: false,
    })),
  ];
  await productImages.save(productKey, next);
}

// ============================================================
// صور النوع الواحد (نكهة/حجم) — نفس جدول الموقع web_product_variant_images
// ونفس دوال المالك اللي شاشة إدارة الموقع بتستخدمها (sql/22_web_variant_images.sql):
//   web_admin_variant_images()                كل صور الأنواع
//   web_admin_variant_images_save(id, imgs)   حفظ صور نوع واحد
// الفرق عن اللي فوق: ده مفتاحه variant_id (المنتج نفسه)، مش مجموعة المنتج.
// يعني الصور هنا بتظهر لنوع واحد بس على المتجر، واللي فوق بتظهر لكل الأنواع.
// ============================================================

export const variantImages = {
  /** كل صور الأنواع، مفتاحها variant_id. */
  async all(): Promise<Record<string, GalleryImage[]>> {
    const rows = await rpc<unknown[]>("web_admin_variant_images");
    const map: Record<string, GalleryImage[]> = {};
    for (const raw of Array.isArray(rows) ? rows : []) {
      const id = String((raw as any)?.variant_id ?? "");
      if (!id) continue;
      (map[id] ||= []).push(normalize(raw));
    }
    for (const key of Object.keys(map)) {
      map[key].sort((a, b) => a.position - b.position);
    }
    return map;
  },

  /** حفظ صور نوع واحد: القايمة بتحل مكان اللي موجودة. */
  async save(variantId: string, images: GalleryImage[]): Promise<GalleryImage[]> {
    const r = await rpc<unknown[] | { images?: unknown[] }>("web_admin_variant_images_save", {
      p_variant_id: variantId,
      p_images: images.map((img, i) => ({
        image_url: img.image_url,
        position: i + 1,
        is_main: img.is_main,
      })),
    });
    const rows = Array.isArray(r) ? r : r?.images;
    if (!Array.isArray(rows)) throw new Error("رد حفظ صور النوع غير متوقع. افتح التعديل من جديد للتأكد من الصور.");
    const saved = rows.map(normalize);
    return saved.sort((a, b) => a.position - b.position);
  },
};
