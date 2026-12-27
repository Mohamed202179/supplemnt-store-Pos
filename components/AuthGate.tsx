"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase/client";
import BottomNav from "@/components/BottomNav";
import DesktopNav from "@/components/DesktopNav";
import { useRole } from "@/components/RoleProvider";
import { noteNavigation, rememberPostLogin, takePostLogin } from "@/lib/navState";

export default function AuthGate({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [checked, setChecked] = useState(false);
  const [authed, setAuthed] = useState(false);
  const { hasAccess } = useRole();
  // صفحات المعاينة (تطوير بس) مش محتاجة تسجيل دخول.
  const isDemo = pathname.startsWith("/demo");

  useEffect(() => {
    let mounted = true;

    if (isDemo) {
      setAuthed(true);
      setChecked(true);
      return () => {
        mounted = false;
      };
    }

    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      setAuthed(!!data.session);
      setChecked(true);
    });

    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      setAuthed(!!session);
    });

    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, [isDemo]);

  // كل تغيير في المسار = خطوة تنقّل جوه التطبيق (بيستخدمها زر الرجوع)
  useEffect(() => {
    noteNavigation();
  }, [pathname]);

  useEffect(() => {
    if (!checked || isDemo) return;
    if (!authed && pathname !== "/login" && pathname !== "/reset-password") {
      // نتذكر الصفحة اللي كان عايزها عشان نرجّعه لها بعد الدخول
      rememberPostLogin(pathname + window.location.search);
      router.replace("/login");
    }
    if (authed && pathname === "/login") {
      router.replace(takePostLogin() ?? "/");
    }
  }, [checked, authed, pathname, router, isDemo]);

  if (pathname === "/login" || pathname === "/reset-password") return <>{children}</>;

  // فحص الجلسة بياخد لحظة، فبنعرض الهيكل والتنقل على طول والمحتوى بيتحمّل
  // بعده — بدل شاشة «جارِ التحقق» اللي كانت بتحبس الشاشة كلها.
  if (!checked) {
    return (
      <>
        <DesktopNav />
        <div className="mx-auto min-h-screen max-w-md bg-gray-50 pb-24 dark:bg-gray-950 md:max-w-5xl md:pb-6">
          <main className="safe-top">
            <div className="space-y-3 p-4">
              <div className="h-8 w-40 animate-pulse rounded-lg bg-gray-200 dark:bg-gray-800" />
              <div className="h-24 w-full animate-pulse rounded-2xl bg-gray-200 dark:bg-gray-800" />
              <div className="h-24 w-full animate-pulse rounded-2xl bg-gray-200 dark:bg-gray-800" />
            </div>
          </main>
        </div>
        <BottomNav />
      </>
    );
  }

  if (!authed) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gray-50 dark:bg-gray-950">
        <p className="text-sm text-gray-400">جارِ التحويل لتسجيل الدخول...</p>
      </div>
    );
  }

  if (!hasAccess) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-gray-50 p-6 text-center dark:bg-gray-950">
        <p className="text-base font-bold text-gray-900 dark:text-gray-100">ليس لديك صلاحية على هذا المتجر</p>
        <p className="text-sm text-gray-500 dark:text-gray-400">تواصل مع صاحب المتجر لإضافتك.</p>
        <button
          onClick={async () => {
            await supabase.auth.signOut();
            router.replace("/login");
          }}
          className="rounded-xl bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white"
        >
          تسجيل الخروج
        </button>
      </div>
    );
  }

  return (
    <>
      <DesktopNav />
      <div className="mx-auto min-h-screen max-w-md bg-gray-50 pb-24 dark:bg-gray-950 md:max-w-5xl md:pb-6">
        <main className="safe-top">{children}</main>
      </div>
      <BottomNav />
    </>
  );
}
