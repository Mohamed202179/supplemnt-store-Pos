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

// ميداليات المراكز: دهبي / فضي / برونزي — بتستخدم لما الكارت يعرض رقم المركز
// بدل أول حرف من الاسم (زي كارت أكثر العملاء شراءً).
// وسام معلّق في شريط: دهبي / فضي / برونزي (الشكل المعتمد لكارت أكثر العملاء شراءً)
const MEDAL = [
  {
    size: 92,
    medal: "linear-gradient(160deg,#fff3c4 0%,#f2c94c 45%,#a9740a 100%)",
    ribbon: "#b5810f",
    text: "#5c3a00",
  },
  {
    size: 64,
    medal: "linear-gradient(160deg,#ffffff 0%,#d5dae1 45%,#8b939f 100%)",
    ribbon: "#8b939f",
    text: "#3b434d",
  },
  {
    size: 64,
    medal: "linear-gradient(160deg,#ffe3c9 0%,#d2915c 45%,#7d4519 100%)",
    ribbon: "#8d5527",
    text: "#4b2a0d",
  },
];

const MEDAL_SHADOW =
  "inset 0 2px 6px rgba(255,255,255,.75), inset 0 -5px 10px rgba(0,0,0,.25), inset 0 0 0 4px rgba(255,255,255,.32), 0 3px 8px rgba(0,0,0,.18)";

// الميدالية نفسها: شريط + حلقة تعليق + دايرة معدنية والرقم جواها
function RibbonMedal({ slot, rank }: { slot: number; rank: string }) {
  const m = MEDAL[slot];
  return (
    <div className="relative flex items-center justify-center" style={{ width: m.size, height: m.size }}>
      <div className="absolute left-1/2 -translate-x-1/2" style={{ top: -18, width: 44, height: 26 }}>
        <span
          className="absolute rounded-[2px]"
          style={{ left: 2, top: 0, width: 20, height: 26, background: m.ribbon, transform: "rotate(14deg) skewX(-8deg)" }}
        />
        <span
          className="absolute rounded-[2px]"
          style={{ right: 2, top: 0, width: 20, height: 26, background: m.ribbon, transform: "rotate(-14deg) skewX(8deg)" }}
        />
      </div>
      <span
        className="absolute left-1/2 -translate-x-1/2 rounded-full border-[3px] border-gray-300 bg-white"
        style={{ top: -7, width: 12, height: 12 }}
      />
      <div
        className="relative flex items-center justify-center overflow-hidden rounded-full"
        style={{
          width: m.size,
          height: m.size,
          background: m.medal,
          border: "2px solid rgba(255,255,255,.6)",
          boxShadow: MEDAL_SHADOW,
        }}
      >
        <span
          className="select-none font-black leading-none"
          style={{ fontSize: Math.round(m.size * 0.39), color: m.text }}
        >
          {rank}
        </span>
      </div>
    </div>
  );
}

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
  avatarMode = "initials",
}: {
  items: PodiumItem[];
  locale: string;
  /** "initials" = أول حرفين من الاسم، "rank" = رقم المركز بميدالية دهبي/فضي/برونزي */
  avatarMode?: "initials" | "rank";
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
              <Crown
                className={`h-4 w-4 text-brand-600 dark:text-brand-400 ${
                  avatarMode === "rank" && !p.image ? "mb-6" : "mb-1"
                }`}
              />
            ) : (
              <span className={`block h-4 w-4 ${avatarMode === "rank" && !p.image ? "mb-6" : "mb-1"}`} />
            )}
            {!p.image && avatarMode === "rank" ? (
              <RibbonMedal slot={slot} rank={(slot + 1).toLocaleString(locale)} />
            ) : (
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
            )}
            <div
              className={`mt-2 flex w-full flex-col items-center rounded-t-xl px-1 pb-2 pt-1.5 text-white ${st.pod}`}
            >
              {avatarMode !== "rank" && (
                <span className={`font-black leading-none ${st.rank}`}>
                  {(slot + 1).toLocaleString(locale)}
                </span>
              )}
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
