"use client";

// ============================================================
// رفع صورة من الـ POS — مكان واحد للرفع كله (المنتجات والباكدجات).
// الصورة الرئيسية (1200px) هي اللي بيتحفظ لينكها في القاعدة، وجنبها نسختين
// WebP بنفس الاسم، والموقع بيشتق اسمهم من لينك الأصل (lib/images.ts في
// المستودع التاني):
//   <الاسم>-w1200.webp   صفحة المنتج
//   <الاسم>-w600.webp    الكارت في القوايم
// الأصل ما بيتلمسش، ولو نسخة مش موجودة الموقع بيرجع للصورة الرئيسية.
//
// النوع بيتحدد من بايتات الملف نفسه (sniffImageFormat) مش من الاسم، ولو
// المتصفح رجّع حاجة غير WebP/JPEG بنجرب JPEG، ولو الاتنين مش أصغر من الأصل
// مفيش نسخة خالص.
// ============================================================

import { supabase } from "@/lib/supabase/client";
import { brand } from "@/lib/brand";
import {
  sniffImageFormat,
  shouldWriteCopy,
  variantName,
  type SniffedFormat,
  type VariantFormat,
} from "@/lib/imageVariants";

export const SUPPORTED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];

// نفس الحد اللي في شاشة المنتجات.
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

type Copy = { blob: Blob; format: VariantFormat };

type ImageSet = {
  main: File;
  mainFormat: VariantFormat | null;
  hero: Copy | null;
  card: Copy | null;
};

// الشفافية بتتقاس من بكسلات الصورة نفسها، مش من نوع الملف. صورة PNG شفافة
// بيقول عليها منتقي الملفات image/jpeg عادي، وكانت بتتحول JPEG على أسود.
function bitmapHasAlpha(bitmap: ImageBitmap): boolean {
  const scale = Math.min(1, 256 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext("2d");
  if (!context) return false;
  context.clearRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  try {
    const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
    for (let i = 3; i < data.length; i += 4) if (data[i] < 250) return true;
  } catch {
    return false;
  }
  return false;
}

function drawToBlob(
  bitmap: ImageBitmap,
  maxDimension: number,
  quality: number,
  type: "image/webp" | "image/png" | "image/jpeg",
  flattenWhite = false
): Promise<Blob | null> {
  const scale = Math.min(
    1,
    maxDimension / Math.max(bitmap.width, bitmap.height)
  );

  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));

  const context = canvas.getContext("2d");

  if (!context) return Promise.resolve(null);

  // الصورة اللي فيها شفافية ولازم تتحول JPEG: خلفية بيضا الأول، عشان الشفاف
  // يتحول أبيض مش أسود (JPEG مفيش فيه شفافية، والكانفاس الفاضي بيتحول أسود).
  if (flattenWhite) {
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
  }

  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);

  return new Promise((resolve) => {
    canvas.toBlob(resolve, type, quality);
  });
}

async function sniffBlob(blob: Blob): Promise<SniffedFormat> {
  try {
    return sniffImageFormat(new Uint8Array(await blob.slice(0, 16).arrayBuffer()));
  } catch {
    return "unknown";
  }
}

// بنجرب WebP الأول. المتصفح اللي مش بيعمل WebP (سفاري بيرجّع PNG) بنجرب معاه
// JPEG. النسخة بتتقبل بس لو البايتات نفسها بتقول إنها WebP أو JPEG، وحجمها
// أصغر من الأصل. غير كده مفيش نسخة، والأصل هو اللي بيتعرض.
async function makeCopy(
  bitmap: ImageBitmap,
  width: number,
  quality: number,
  sourceSize: number,
  alpha: boolean,
  allowPng = false
): Promise<Copy | null> {
  // الصورة الشفافة: WebP بس (بيحفظ الشفافية). لو WebP مش متاح أو مش أصغر،
  // بنعمل JPEG على خلفية **بيضا** — مش JPEG على الشفافية (وده اللي كان بيعمل
  // المربع الأسود تحت المنتجات).
  // السلسلة: WebP، وبعده PNG، وبعدهم JPEG على أبيض.
  // PNG مهم جدًا: سفاري على iPhone بيرجّع PNG لما نطلب WebP من الـcanvas،
  // وكان الكود بيرفضه (لأنه كان بيقبل webp/jpg بس) فيروح على JPEG على أبيض —
  // وده اللي كان بيعمل مستطيل أبيض حوالين المنتج. PNG بيحفظ الشفافية في أي متصفح.
  // صورة شفافة:
  //   الأصل (allowPng) → WebP، وبعده PNG شفاف، وآخر حل JPEG على أبيض.
  //   النسخ (allowPng=false) → WebP بس. لو WebP مش متاح (سفاري) مفيش نسخة
  //   خالص، والموقع بيرجع للأصل الـPNG الشفاف. مهم: ممنوع نكتب نسخة JPEG
  //   بيضا للصورة الشفافة، لأن الموقع بيفضّل النسخة على الأصل، والمستطيل
  //   الأبيض هيرجع تاني.
  const attempts: { type: "image/webp" | "image/png" | "image/jpeg"; flatten: boolean }[] = alpha
    ? allowPng
      ? [
          { type: "image/webp", flatten: false },
          { type: "image/png", flatten: false },
          { type: "image/jpeg", flatten: true },
        ]
      : [{ type: "image/webp", flatten: false }]
    : [
        { type: "image/webp", flatten: false },
        { type: "image/jpeg", flatten: false },
      ];
  for (const attempt of attempts) {
    const blob = await drawToBlob(bitmap, width, quality, attempt.type, attempt.flatten);
    if (!blob) continue;
    const format = await sniffBlob(blob);
    // الصورة الشفافة: بنقبل PNG مهما كان حجمه — الشفافية أهم من بايتات.
    // غير كده نفس القاعدة القديمة (لازم أصغر من الأصل).
    const ok = alpha
      ? (allowPng && format === "png") || (format !== "unknown" && shouldWriteCopy(blob.size, sourceSize, format))
      : shouldWriteCopy(blob.size, sourceSize, format);
    if (ok) return { blob, format: format as VariantFormat };
  }
  return null;
}

// مصدّرة عشان تتختبر لوحدها من غير رفع فعلي (التحويل هو اللي بيتفحص).
export async function buildImages(file: File): Promise<ImageSet> {
  const fallback: ImageSet = {
    main: file,
    mainFormat: null,
    hero: null,
    card: null,
  };

  if (!SUPPORTED_IMAGE_TYPES.includes(file.type)) return fallback;

  try {
    const bitmap = await createImageBitmap(file);
    const alpha = bitmapHasAlpha(bitmap);
    const hero = await makeCopy(bitmap, 1200, 0.82, file.size, alpha);
    const card = await makeCopy(bitmap, 600, 0.78, file.size, alpha);
    // الأصل هو الوحيد اللي مسموح يبقى PNG (شفاف) — النسخ تفضل WebP/JPEG،
    // والموقع بيرجع للأصل لو النسخة مش موجودة.
    const mainCopy = await makeCopy(bitmap, 1200, 0.85, file.size, alpha, true);
    bitmap.close();

    if (!mainCopy) return { ...fallback, hero, card };

    const baseName = file.name.replace(/\.[^.]+$/, "") || "product-image";
    const main = new File([mainCopy.blob], `${baseName}.${mainCopy.format}`, {
      type: `image/${mainCopy.format}`,
      lastModified: Date.now(),
    });

    return { main, mainFormat: mainCopy.format, hero, card };
  } catch {
    return fallback;
  }
}

/**
 * بيرفع الصورة (وثلاث نسخ) على bucket البراند ويرجّع لينكها العام.
 * failed = true يعني الصورة ما اترفعتش، والمستخدم يقدر يعيد المحاولة.
 */
export async function uploadImageFile(
  file: File
): Promise<{ url: string | null; failed: boolean }> {
  try {
    const { main, mainFormat, hero, card } = await buildImages(file);
    const originalExt = file.name.split(".").pop()?.toLowerCase() || "jpg";
    const ext = mainFormat ?? originalExt;
    const mainType = mainFormat ? `image/${mainFormat}` : main.type || file.type;

    const path = `${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`;
    const base = path.replace(/\.[^.]+$/, "");
    const bucket = supabase.storage.from(brand.imageBucket);

    const { error: uploadErr } = await bucket.upload(path, main, {
      upsert: false,
      contentType: mainType,
      cacheControl: "2592000",
    });

    if (uploadErr) return { url: null, failed: true };

    // النسخ بتترفع بعد الأصل. لو واحدة فيهم فشلت، الصورة الرئيسية موجودة
    // والموقع بيعرضها زي ما هو. الاسم والامتداد على حسب البايتات الحقيقية،
    // ولو مفيش نسخة (مش أصغر من الأصل) بنشيل أي نسخة قديمة عند نفس العرض.
    for (const [copy, width] of [
      [hero, 1200],
      [card, 600],
    ] as const) {
      if (copy) {
        await bucket.upload(variantName(base, width, copy.format), copy.blob, {
          upsert: true,
          contentType: `image/${copy.format}`,
          cacheControl: "2592000",
        });
      } else {
        await bucket.remove([`${base}-w${width}.webp`, `${base}-w${width}.jpg`]);
      }
    }

    const { data } = supabase.storage.from(brand.imageBucket).getPublicUrl(path);

    return { url: data.publicUrl, failed: false };
  } catch {
    return { url: null, failed: true };
  }
}
