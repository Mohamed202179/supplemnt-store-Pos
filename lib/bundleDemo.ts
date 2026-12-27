// بيانات معاينة شاشة الباكدج — منتجات وأسعار حقيقية من المتجر، عشان الشكل
// يبان زي اللي هيبقى في الشاشة الحقيقية. مفيش أي اتصال بقاعدة البيانات.

import type { Bundle, BundleImage, PickerProduct } from "@/lib/bundles";

const pick = (id: string, label: string, price: number, stock = 24): PickerProduct => ({
  id,
  label,
  price,
  stock,
  image_url: null,
  search: label.toLowerCase(),
});

export const DEMO_PICKER: PickerProduct[] = [
  pick("p-whey-elite", "Whey yava elite — Chocolate", 2950),
  pick("p-iso-fit", "Iso fit protein — Banana", 3100),
  pick("p-pre-yava", "Pre workout yava labs — Blue raspberry", 1850),
  pick("p-creatine-pure", "PureGanic creatine", 450),
  pick("p-eaa", "EAA yava labs — Watermelon", 1200),
  pick("p-iso-yava", "Pure iso yava labs — Chocolate", 3550),
  pick("p-pre-premium", "Pre workout premium", 1500),
  pick("p-crea-redrex", "Creatine Red Rex", 750),
];

export const DEMO_BUNDLE: Bundle = {
  id: "demo-bundle",
  name_ar: "باكدج التأسيس — واي وأيزوليت وبري ورك أوت وكرياتين",
  name_en: "Foundation bundle",
  description_ar: "واي + أيزوليت + بري ورك أوت + كرياتين — أول شهر كامل.",
  description_en: "",
  image_url: "",
  price: 8100,
  is_active: true,
  parts_value: 8800,
  items: [
    { product_id: "p-whey-elite", name: "Whey yava elite — Chocolate", qty: 1, price: 2950, discount: 150 },
    { product_id: "p-iso-fit", name: "Iso fit protein — Banana", qty: 1, price: 3100, discount: 200 },
    { product_id: "p-pre-yava", name: "Pre workout yava labs — Blue raspberry", qty: 1, price: 1850, discount: 0 },
    { product_id: "p-creatine-pure", name: "PureGanic creatine", qty: 2, price: 450, discount: 100 },
  ],
};

export const DEMO_IMAGES: BundleImage[] = [];
