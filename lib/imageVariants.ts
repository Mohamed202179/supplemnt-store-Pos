// ============================================================
// قواعد أسماء نسخ الصور وقرار "النسخة دي قديمة وغلط؟"
//
// ملف مستقل عن الواجهة عشان يبقى قابل للاختبار لوحده من غير متصفح:
//   node --test lib/imageVariants.test.mts
//
// الأصل ما بيتلمسش. النسخة بتتسمى جنبه في نفس الـbucket:
//   <الاسم بدون الامتداد>-w1200.webp  (صفحة المنتج)
//   <الاسم بدون الامتداد>-w600.webp   (الكارت)
// ============================================================

export type VariantFormat = "webp" | "jpg" | "png";

export type CopyInfo = {
  /** حجم النسخة بالبايت، أو null لو مش معروف. */
  size: number | null;
  /** نوع المحتوى اللي التخزين بيرجّعه، أو null لو مش معروف. */
  mime: string | null;
};

/** اسم النسخة عند مقاس معين. بيشيل امتداد الأصل بس. */
export const variantName = (path: string, width: number, format: VariantFormat) =>
  `${path.replace(/\.[^./]+$/, "")}-w${width}.${format}`;

/**
 * النسخة دي لازم تتشال؟
 *
 * بتتشال في حالتين بس:
 *   1. محتواها PNG — أول تشغيل على سفاري كتب PNG تحت اسم .webp،
 *      والموقع بيفضّل النسخة على الأصل فبيقدّم صورة أثقل.
 *   2. حجمها مش أصغر من الأصل — يعني مش نسخة مفيدة أصلًا.
 *
 * نسخة سليمة وأصغر من الأصل بتفضل مكانها. ولو الحجم مش معروف
 * ومش واضح إنها PNG، بنسيبها: مش بنشيل حاجة من غير ما نتأكد إنها غلط.
 */
export function isStaleCopy(info: CopyInfo, sourceSize: number): boolean {
  if (/png/i.test(info.mime ?? "")) return true;
  if (typeof info.size !== "number" || info.size <= 0) return false;
  return info.size >= sourceSize;
}

/**
 * الصيغة الحقيقية للملف من أول بايتاته، مش من اللي المتصفح بيقوله.
 *
 * سفاري بيرجّع PNG (أو نوع غلط) لما بنطلب منه WebP من الـcanvas،
 * فلو اعتمدنا على blob.type هنسمّي الملف غلط ونرفع صورة أثقل.
 * القراءة دي هي الفيصل: JPEG بتبدأ FF D8 FF، PNG بتبدأ 89 50 4E 47،
 * وWebP بتبدأ RIFF وبعدها WEBP.
 */
export type SniffedFormat = VariantFormat | "png" | "unknown";

export function sniffImageFormat(head: Uint8Array): SniffedFormat {
  if (head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return "jpg";
  if (head[0] === 0x89 && head[1] === 0x50 && head[2] === 0x4e && head[3] === 0x47) {
    return "png";
  }
  if (
    head[0] === 0x52 && head[1] === 0x49 && head[2] === 0x46 && head[3] === 0x46 &&
    head[8] === 0x57 && head[9] === 0x45 && head[10] === 0x42 && head[11] === 0x50
  ) {
    return "webp";
  }
  return "unknown";
}

/**
 * النسخة دي تتكتب؟
 *
 * بتتكتب بس لو البايتات بتقول إنها WebP أو JPEG (مش PNG)، وحجمها أصغر
 * من الأصل. غير كده الأصل هو اللي بيتعرض، ومفيش داعي نرفع صورة أثقل.
 */
export function shouldWriteCopy(
  copySize: number,
  sourceSize: number,
  format: SniffedFormat
): boolean {
  if (format !== "webp" && format !== "jpg") return false;
  if (!Number.isFinite(copySize) || !Number.isFinite(sourceSize)) return false;
  if (copySize <= 0 || sourceSize <= 0) return false;
  return copySize < sourceSize;
}
