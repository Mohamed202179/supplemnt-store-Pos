"use client";

// معاينة شاشة الباكدج بالخصم على كل منتج — من غير تسجيل دخول ومن غير
// قاعدة بيانات. الصفحة دي للعرض بس (مش بتتحفظ ومش بتتنشر على الموقع).

import BundleEditor from "@/components/BundleEditor";
import { DEMO_BUNDLE, DEMO_IMAGES, DEMO_PICKER } from "@/lib/bundleDemo";

export default function BundleEditorDemoPage() {
  return (
    <BundleEditor
      id={DEMO_BUNDLE.id}
      demo={{ bundle: DEMO_BUNDLE, images: DEMO_IMAGES, picker: DEMO_PICKER }}
    />
  );
}
