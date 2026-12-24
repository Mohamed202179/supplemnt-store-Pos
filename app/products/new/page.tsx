import PageHeader from "@/components/PageHeader";
import ProductForm from "@/components/ProductForm";
import OwnerGate from "@/components/OwnerGate";

export default function NewProductPage({ searchParams }: { searchParams: { group?: string; category?: string } }) {
  // بعد الحفظ بنرجع لنفس عرض التصنيف اللي جيت منه، وبنعمل replace عشان
  // الرجوع ما يرجعش للفورم الفاضي تاني.
  const returnHref = searchParams.category
    ? `/products?category=${encodeURIComponent(searchParams.category)}`
    : "/products";
  return (
    <OwnerGate>
      <div>
        <PageHeader showBack fallbackHref={returnHref} title="إضافة منتج جديد" />
        <ProductForm presetGroupId={searchParams.group} afterSaveHref={returnHref} />
      </div>
    </OwnerGate>
  );
}
