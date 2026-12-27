"use client";

// ============================================================
// محرّر الباكدج جوه الـ POS (جديد أو تعديل).
// الشاشة نفسها في components/BundleEditor.tsx — الصفحة دي بتركّبها على
// الـ POS بعد فحص المالك. /bundles/new = باكدج جديد، /bundles/<id> = تعديل.
// ============================================================

import { useParams } from "next/navigation";
import OwnerGate from "@/components/OwnerGate";
import BundleEditor from "@/components/BundleEditor";

export default function BundlePage() {
  const params = useParams();
  const id = String(params?.id ?? "new");

  return (
    <OwnerGate>
      <BundleEditor id={id} />
    </OwnerGate>
  );
}
