"use client";

import { Crown } from "lucide-react";

// منصة التتويج: الأول في النص وأكبر وعليه تاج، التاني على يمينه، التالت على شماله.
// dir=ltr مثبّت عشان الترتيب الهندسي يفضل نفسه في العربي والإنجليزي.
const PODIUM_STYLES = [
  {
    ring: "h-[92px] w-[92px] border-[3px] border-brand-600 dark:border-brand-400",
    pod: "h-[112px] bg-gradient-to-b from-brand-500 to-brand-700",
    rank: "text-2xl",
    name: "text-[11px]",
    avatar: "text-2xl",
  },
  {
    ring: "h-16 w-16 border-2 border-brand-200 dark:border-brand-700",
    pod: "h-[92px] bg-gradient-to-b from-brand-400 to-brand-600",
    rank: "text-xl",
    name: "text-[10px]",
    avatar: "text-lg",
  },
  {
    ring: "h-16 w-16 border-2 border-brand-200 dark:border-brand-700",
    pod: "h-[78px] bg-gradient-to-b from-brand-300 to-brand-500",
    rank: "text-xl",
    name: "text-[10px]",
    avatar: "text-lg",
  },
];

export interface PodiumItem {
  name: string;
  value: string;
  image?: string | null;
}

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "؟";
  if (parts.length === 1) return parts[0].slice(0, 2);
  return `${parts[0][0]}${parts[1][0]}`;
}

export default function Podium({
  items,
  locale,
}: {
  items: PodiumItem[];
  locale: string;
}) {
  return (
    <div dir="ltr" className="mx-auto flex max-w-[420px] items-end justify-center gap-1.5">
      {[2, 0, 1].map((slot) => {
        const p = items[slot];
        if (!p) return <div key={`gap-${slot}`} className="min-w-0 flex-1" />;
        const st = PODIUM_STYLES[slot];
        return (
          <div key={p.name} className="flex min-w-0 flex-1 flex-col items-center justify-end">
            {slot === 0 ? (
              <Crown className="mb-1 h-4 w-4 text-brand-600 dark:text-brand-400" />
            ) : (
              <span className="mb-1 block h-4 w-4" />
            )}
            <div
              className={`flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-white shadow-sm dark:bg-gray-800 ${st.ring}`}
            >
              {p.image ? (
                <img
                  src={p.image}
                  alt={p.name}
                  className="h-full w-full object-contain p-1.5"
                />
              ) : (
                <span
                  className={`select-none font-black text-brand-600 dark:text-brand-300 ${st.avatar}`}
                >
                  {initials(p.name)}
                </span>
              )}
            </div>
            <div
              className={`mt-2 flex w-full flex-col items-center rounded-t-xl px-1 pb-2 pt-1.5 text-white ${st.pod}`}
            >
              <span className={`font-black leading-none ${st.rank}`}>
                {(slot + 1).toLocaleString(locale)}
              </span>
              <span
                className={`mt-1 h-7 w-full overflow-hidden text-center font-extrabold leading-tight ${st.name}`}
              >
                {p.name}
              </span>
              <span className="mt-0.5 w-full truncate text-center text-[10px] font-bold text-white/85">
                {p.value}
              </span>
            </div>
          </div>
        );
      })}
    </div>
  );
}
