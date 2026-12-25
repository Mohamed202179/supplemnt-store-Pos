"use client";

import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { supabase } from "@/lib/supabase/client";
import { Product } from "@/lib/types";
import PageHeader from "@/components/PageHeader";
import ProductForm from "@/components/ProductForm";
import OwnerGate from "@/components/OwnerGate";
import { PRODUCT_COLS } from "@/lib/cols";
import { withProductCosts } from "@/lib/ownerCosts";

function EditProductPageContent({ params }: { params: { id: string } }) {
  const router = useRouter();
  const searchParamsObj = useSearchParams();
  const category = searchParamsObj.get("category");
  // فتحنا المنتج من نتائج البحث: الرجوع بيرجع لنفس النتائج بنفس الكلمة.
  const fromSearch = searchParamsObj.get("from") === "search";
  const searchQuery = searchParamsObj.get("q") ?? "";
  const returnHref = fromSearch
    ? searchQuery
      ? `/products?q=${encodeURIComponent(searchQuery)}`
      : "/products"
    : category
      ? `/products?category=${encodeURIComponent(category)}`
      : "/products";
  function returnToProducts() {
    try {
      const key = "pos:products:edit-origin";
      const saved = JSON.parse(sessionStorage.getItem(key) ?? "null");
      if (category && saved?.category === category && saved?.productId === params.id && history.length > 1) {
        sessionStorage.removeItem(key);
        router.back();
        return;
      }
    } catch { /* Use the internal fallback. */ }
    router.replace(returnHref, { scroll: false });
  }

  const [product, setProduct] = useState<Product | null>(null);
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    (supabase as any)
      .from("products")
      .select(PRODUCT_COLS)
      .eq("id", params.id)
      .single()
      .then(async ({ data, error }: any) => {
        if (error || !data) {
          setNotFound(true);
        } else {
          setProduct((await withProductCosts([data as unknown as Product]))[0]);
        }
      });
  }, [params.id]);

  return (
    <div>
      <PageHeader showBack onBack={returnToProducts} title="تعديل المنتج" />
      {!notFound && !product && <p role="status" className="p-6 text-center text-sm text-gray-500">جارِ تحميل المنتج…</p>}
      {notFound && <p className="p-6 text-center text-sm text-gray-400 dark:text-gray-500">المنتج غير موجود</p>}
      {product && <ProductForm initial={product} onSaved={returnToProducts} />}
    </div>
  );
}

export default function EditProductPage({ params }: { params: { id: string } }) {
  return (
    <OwnerGate>
      <Suspense fallback={<PageHeader title="تعديل المنتج" />}><EditProductPageContent params={params} /></Suspense>
    </OwnerGate>
  );
}
