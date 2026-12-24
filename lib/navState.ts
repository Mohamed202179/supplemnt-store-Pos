"use client";

import { useEffect, useRef } from "react";

// أدوات التنقل: رجوع آمن + حفظ حالة الشاشات + وجهة ما بعد تسجيل الدخول.

type NavRouter = {
  back: () => void;
  replace: (href: string, options?: { scroll?: boolean }) => void;
};

const POST_LOGIN_KEY = "pos:post-login";

// عمق التنقل جوه التطبيق في التاب الحالي. بيبدأ من صفر مع كل تحميل جديد
// (ريفريش / لينك مباشر / تاب جديد)، فبنعرف نفرّق بين «فيه صفحة ورايا جوه
// التطبيق» و«أنا أول صفحة» — والتانية دي اللي زر الرجوع كان بيطلّع فيها بره التطبيق.
let navDepth = 0;

export function noteNavigation() {
  navDepth += 1;
}

export function hasInternalHistory(): boolean {
  return navDepth > 1;
}

// رجوع موحّد: لو فيه تاريخ جوه التطبيق نرجع خطوة، وإلا نروح للصفحة الأب.
export function goBack(router: NavRouter, fallbackHref?: string) {
  if (fallbackHref && !hasInternalHistory()) {
    router.replace(fallbackHref, { scroll: false });
    return;
  }
  router.back();
}

export function loadState<T>(key: string): T | null {
  try {
    const raw = sessionStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

export function saveState(key: string, value: unknown) {
  try {
    sessionStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* التخزين المؤقت اختياري. */
  }
}

export function rememberPostLogin(href: string) {
  try {
    sessionStorage.setItem(POST_LOGIN_KEY, href);
  } catch {
    /* اختياري. */
  }
}

export function takePostLogin(): string | null {
  try {
    const href = sessionStorage.getItem(POST_LOGIN_KEY);
    sessionStorage.removeItem(POST_LOGIN_KEY);
    return href && href.startsWith("/") && href !== "/login" ? href : null;
  } catch {
    return null;
  }
}

// بتحفظ مكان السكرول وترجّعه لما الشاشة تتحمّل تاني (الرجوع من التفاصيل).
export function usePersistedScroll(key: string, ready: boolean) {
  const pos = useRef(0);
  const restored = useRef(false);

  useEffect(() => {
    const saved = loadState<{ scroll?: number }>(key)?.scroll;
    if (typeof saved === "number") pos.current = saved;
    const onScroll = () => {
      pos.current = window.scrollY;
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      const prev = loadState<Record<string, unknown>>(key) ?? {};
      saveState(key, { ...prev, scroll: pos.current });
    };
  }, [key]);

  useEffect(() => {
    if (!ready || restored.current) return;
    restored.current = true;
    const top = pos.current;
    if (top > 0) {
      requestAnimationFrame(() => window.scrollTo({ top, behavior: "instant" as ScrollBehavior }));
    }
  }, [ready]);
}
