"use client";

import { useEffect, useMemo, useState } from "react";
import { ops, opError } from "@/lib/ops";
import { formatEGP } from "@/lib/types";
import {
  addDays,
  ClosingLine,
  CLOSING_METHODS,
  ClosingMethod,
  DayClosing,
  loadClosingOn,
  loadPeriod,
  loadPreviousClosing,
  loadRecentClosings,
  parseNum,
  PeriodData,
  r2,
  todayKey,
} from "@/lib/dayClosing";
import PageHeader from "@/components/PageHeader";
import OwnerGate from "@/components/OwnerGate";
import PaymentMethodIcon from "@/components/PaymentMethodIcon";
import { brand } from "@/lib/brand";
import { CheckCircle2, ChevronDown, Share2 } from "lucide-react";

const inputCls =
  "w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100";

const longDay = (key: string) =>
  new Date(key + "T12:00:00").toLocaleDateString("ar-EG", { weekday: "long", day: "numeric", month: "long", year: "numeric" });

function DiffBadge({ diff }: { diff: number }) {
  if (Math.abs(diff) < 0.005) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-bold text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300">
        <CheckCircle2 className="h-3.5 w-3.5" />
        مظبوط
      </span>
    );
  }
  return diff > 0 ? (
    <span className="rounded-full bg-amber-100 px-2.5 py-1 text-xs font-bold text-amber-700 dark:bg-amber-500/20 dark:text-amber-300">
      زيادة {formatEGP(diff)}
    </span>
  ) : (
    <span className="rounded-full bg-red-100 px-2.5 py-1 text-xs font-bold text-red-600 dark:bg-red-500/20 dark:text-red-300">
      عجز {formatEGP(Math.abs(diff))}
    </span>
  );
}

function Row({ label, value, tone, bold }: { label: string; value: string; tone?: "danger"; bold?: boolean }) {
  return (
    <div className="flex items-center justify-between text-sm">
      <span className="text-gray-500 dark:text-gray-400">{label}</span>
      <span className={`${bold ? "font-bold" : "font-medium"} ${tone === "danger" ? "text-red-600 dark:text-red-300" : "text-gray-900 dark:text-gray-100"}`}>
        {value}
      </span>
    </div>
  );
}

function ClosingPageContent() {
  const [date, setDate] = useState(todayKey());
  const [loading, setLoading] = useState(true);
  const [prev, setPrev] = useState<DayClosing | null>(null);
  const [fromKey, setFromKey] = useState(todayKey());
  const [data, setData] = useState<PeriodData | null>(null);
  const [existing, setExisting] = useState<DayClosing | null>(null);
  const [history, setHistory] = useState<DayClosing[]>([]);
  const [openId, setOpenId] = useState<string | null>(null);

  const [openings, setOpenings] = useState<Record<ClosingMethod, string>>({ cash: "0", instapay: "0", wallet: "0" });
  const [counted, setCounted] = useState<Record<ClosingMethod, string>>({ cash: "", instapay: "", wallet: "" });
  const [includeExpenses, setIncludeExpenses] = useState(true);
  const [includePurchases, setIncludePurchases] = useState(true);
  const [note, setNote] = useState("");

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date]);

  async function load() {
    setLoading(true);
    setError("");
    try {
      const p = await loadPreviousClosing(date);
      const from = p ? addDays(p.closing_date, 1) : date;
      const [d, ex, hist] = await Promise.all([loadPeriod(from, date), loadClosingOn(date), loadRecentClosings()]);
      setPrev(p);
      setFromKey(from);
      setData(d);
      setExisting(ex);
      setHistory(hist);
      if (ex) {
        const byMethod = (m: ClosingMethod) => ex.lines.find((l) => l.method === m);
        setCounted({
          cash: String(byMethod("cash")?.counted ?? ""),
          instapay: String(byMethod("instapay")?.counted ?? ""),
          wallet: String(byMethod("wallet")?.counted ?? ""),
        });
        setOpenings({
          cash: String(byMethod("cash")?.opening ?? 0),
          instapay: String(byMethod("instapay")?.opening ?? 0),
          wallet: String(byMethod("wallet")?.opening ?? 0),
        });
        const cash = byMethod("cash");
        setIncludeExpenses(!(cash && cash.expenses === 0 && d.expenses > 0));
        setIncludePurchases(!(cash && cash.purchases === 0 && d.purchasesPaid > 0));
        setNote(ex.note ?? "");
      } else {
        setCounted({ cash: "", instapay: "", wallet: "" });
        setOpenings({ cash: "0", instapay: "0", wallet: "0" });
        setIncludeExpenses(true);
        setIncludePurchases(true);
        setNote("");
      }
    } catch (e) {
      setError(opError(e));
    }
    setLoading(false);
  }

  function flash(msg: string) {
    setNotice(msg);
    setTimeout(() => setNotice(""), 4000);
  }

  // سطور الحساب لكل طريقة دفع
  const rows = useMemo(() => {
    if (!data) return [];
    return CLOSING_METHODS.map((m) => {
      const f = data.flows[m.key];
      const opening = prev
        ? Number(prev.lines.find((l) => l.method === m.key)?.counted ?? 0)
        : parseNum(openings[m.key]) || 0;
      const expenses = m.key === "cash" && includeExpenses ? data.expenses : 0;
      const purchases = m.key === "cash" && includePurchases ? data.purchasesPaid : 0;
      const expected = r2(opening + f.sales + f.collections - f.refunds - f.suppliers - expenses - purchases);
      const raw = counted[m.key];
      const hasActivity = opening !== 0 || f.sales > 0 || f.collections > 0 || f.refunds > 0 || f.suppliers > 0 || expenses > 0 || purchases > 0;
      // طريقة مفيهاش أي حركة ولا رصيد: مش لازم تتعدّ
      const countedNum = raw.trim() === "" ? (hasActivity ? NaN : 0) : parseNum(raw);
      return { ...m, f, opening, expenses, purchases, expected, countedNum, hasActivity };
    });
  }, [data, prev, openings, counted, includeExpenses, includePurchases]);

  const totalDiff = r2(rows.reduce((sum, r) => sum + (Number.isNaN(r.countedNum) ? 0 : r.countedNum - r.expected), 0));
  const missing = rows.filter((r) => Number.isNaN(r.countedNum));

  async function save() {
    setError("");
    if (missing.length > 0) {
      setError(`اكتب المبلغ المعدود لـ: ${missing.map((r) => r.label).join("، ")}`);
      return;
    }
    if (!window.confirm(`تثبيت إقفال ${longDay(date)}؟${existing ? " (هيحدّث الإقفال الموجود لنفس اليوم)" : ""}`)) return;
    const lines: Omit<ClosingLine, "difference">[] = rows.map((r) => ({
      method: r.key,
      opening: r.opening,
      sales: r2(r.f.sales),
      collections: r2(r.f.collections),
      refunds: r2(r.f.refunds),
      suppliers: r2(r.f.suppliers),
      expenses: r.expenses,
      purchases: r.purchases,
      expected: r.expected,
      counted: r2(r.countedNum),
    }));
    setSaving(true);
    try {
      await ops.saveDayClosing(date, lines, note.trim() || null);
      flash("تم تثبيت الإقفال");
      await load();
    } catch (e) {
      setError(opError(e));
    }
    setSaving(false);
  }

  async function shareSummary() {
    const lines = [`🧾 ${brand.name}`, `إقفال يوم ${longDay(date)}`, "────────────"];
    for (const r of rows) {
      const diff = Number.isNaN(r.countedNum) ? null : r2(r.countedNum - r.expected);
      lines.push(
        `${r.label}: المتوقع ${formatEGP(r.expected)}` +
          (diff === null ? "" : ` | المعدود ${formatEGP(r.countedNum)} | ${diff === 0 ? "مظبوط" : diff > 0 ? `زيادة ${formatEGP(diff)}` : `عجز ${formatEGP(Math.abs(diff))}`}`)
      );
    }
    if (note.trim()) lines.push(`ملاحظة: ${note.trim()}`);
    const text = lines.join("\n");
    try {
      if (navigator.share) await navigator.share({ title: "إقفال اليوم", text });
      else {
        await navigator.clipboard.writeText(text);
        flash("تم نسخ الملخص");
      }
    } catch (e) {
      if ((e as { name?: string } | null)?.name !== "AbortError") flash("تعذّرت المشاركة");
    }
  }

  return (
    <div>
      <PageHeader showBack fallbackHref="/more" title="إقفال اليوم" />
      <div className="space-y-3 p-4">
        <label className="block text-xs font-semibold text-gray-600 dark:text-gray-300">
          تاريخ الإقفال
          <input
            type="date"
            value={date}
            max={todayKey()}
            onChange={(e) => e.target.value && setDate(e.target.value)}
            className={`${inputCls} mt-1`}
          />
        </label>

        {notice && (
          <div className="rounded-xl bg-emerald-50 p-3 text-center text-sm font-semibold text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300">
            {notice}
          </div>
        )}
        {error && (
          <div className="rounded-xl bg-red-50 p-3 text-center text-sm font-semibold text-red-600 dark:bg-red-500/10 dark:text-red-300">
            {error}
          </div>
        )}

        {loading || !data ? (
          <p className="p-8 text-center text-sm text-gray-400 dark:text-gray-500">جارِ التحميل...</p>
        ) : (
          <>
            {existing && (
              <div className="rounded-xl bg-sky-50 p-3 text-xs text-sky-800 dark:bg-sky-500/10 dark:text-sky-200">
                اليوم ده اتقفل قبل كده. لو ثبّت تاني هيتحدّث بالأرقام الجديدة.
              </div>
            )}
            <div className="rounded-xl bg-gray-50 p-3 text-xs text-gray-600 dark:bg-gray-800 dark:text-gray-300">
              {prev ? (
                <>
                  رصيد أول المدة من إقفال {longDay(prev.closing_date)}.
                  {fromKey < date && (
                    <>
                      {" "}
                      الحركات محسوبة من {longDay(fromKey)} لحد {longDay(date)} (فيه أيام ما اتقفلتش).
                    </>
                  )}
                </>
              ) : (
                "ده أول إقفال: اكتب رصيد أول المدة (اللي كان في الدرج والمحافظ قبل ما تبدأ)."
              )}
            </div>
            {data.unknownMoved > 0 && (
              <div className="rounded-xl bg-amber-50 p-3 text-xs text-amber-800 dark:bg-amber-500/10 dark:text-amber-200">
                فيه {formatEGP(data.unknownMoved)} من فواتير قديمة من غير طريقة دفع، اتحسبت كاش.
              </div>
            )}

            {rows.map((r) => {
              const diff = Number.isNaN(r.countedNum) ? null : r2(r.countedNum - r.expected);
              return (
                <section
                  key={r.key}
                  className="space-y-2 rounded-2xl border border-gray-100 bg-white p-4 shadow-sm dark:border-gray-800 dark:bg-gray-900"
                >
                  <h2 className="flex items-center gap-2 text-sm font-bold text-gray-900 dark:text-gray-100">
                    <PaymentMethodIcon method={r.key} className="h-5 w-5" />
                    {r.label}
                  </h2>

                  {prev ? (
                    <Row label="رصيد أول المدة" value={formatEGP(r.opening)} />
                  ) : (
                    <label className="flex items-center justify-between gap-3 text-sm text-gray-500 dark:text-gray-400">
                      رصيد أول المدة
                      <input
                        className={`${inputCls} max-w-[9rem] text-end`}
                        inputMode="decimal"
                        value={openings[r.key]}
                        onChange={(e) => setOpenings((o) => ({ ...o, [r.key]: e.target.value }))}
                      />
                    </label>
                  )}
                  {r.f.sales > 0 && <Row label="+ مبيعات" value={formatEGP(r.f.sales)} />}
                  {r.f.collections > 0 && <Row label="+ تحصيل ديون" value={formatEGP(r.f.collections)} />}
                  {r.f.refunds > 0 && <Row label="− مرتجعات مردودة" value={formatEGP(r.f.refunds)} tone="danger" />}
                  {r.f.suppliers > 0 && <Row label="− سداد موردين" value={formatEGP(r.f.suppliers)} tone="danger" />}
                  {r.key === "cash" && (
                    <>
                      <label className="flex items-center justify-between gap-2 text-sm">
                        <span className="flex items-center gap-2 text-gray-500 dark:text-gray-400">
                          <input type="checkbox" checked={includeExpenses} onChange={(e) => setIncludeExpenses(e.target.checked)} />
                          − مصروفات
                        </span>
                        <span className={includeExpenses ? "font-medium text-red-600 dark:text-red-300" : "text-gray-400 line-through"}>
                          {formatEGP(data.expenses)}
                        </span>
                      </label>
                      <label className="flex items-center justify-between gap-2 text-sm">
                        <span className="flex items-center gap-2 text-gray-500 dark:text-gray-400">
                          <input type="checkbox" checked={includePurchases} onChange={(e) => setIncludePurchases(e.target.checked)} />
                          − مشتريات مدفوعة
                        </span>
                        <span className={includePurchases ? "font-medium text-red-600 dark:text-red-300" : "text-gray-400 line-through"}>
                          {formatEGP(data.purchasesPaid)}
                        </span>
                      </label>
                      <p className="text-[11px] text-gray-400 dark:text-gray-500">
                        المصروفات والمشتريات مفيهاش طريقة دفع، فبنحسبها من الدرج. شيل العلامة لو اتدفعت من محفظة.
                      </p>
                    </>
                  )}

                  <div className="border-t border-gray-100 pt-2 dark:border-gray-800">
                    <Row label="المتوقع" value={formatEGP(r.expected)} bold />
                  </div>
                  <label className="flex items-center justify-between gap-3 text-sm font-semibold text-gray-700 dark:text-gray-200">
                    المعدود فعليًا
                    <input
                      className={`${inputCls} max-w-[9rem] text-end`}
                      inputMode="decimal"
                      placeholder={r.hasActivity ? "اكتب المبلغ" : "0"}
                      value={counted[r.key]}
                      onChange={(e) => setCounted((c) => ({ ...c, [r.key]: e.target.value }))}
                    />
                  </label>
                  {diff !== null && (
                    <div className="flex justify-end">
                      <DiffBadge diff={diff} />
                    </div>
                  )}
                </section>
              );
            })}

            <textarea
              className={inputCls}
              rows={2}
              placeholder="ملاحظة (اختياري): سبب فرق، مصروف طارئ..."
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />

            <div className="flex items-center justify-between rounded-2xl bg-white p-3 shadow-sm dark:bg-gray-900">
              <span className="text-sm font-bold text-gray-900 dark:text-gray-100">إجمالي الفرق</span>
              {missing.length > 0 ? (
                <span className="text-xs text-gray-400 dark:text-gray-500">اكتب المعدود لكل الطرق</span>
              ) : (
                <DiffBadge diff={totalDiff} />
              )}
            </div>

            <div className="grid grid-cols-3 gap-2">
              <button
                onClick={save}
                disabled={saving}
                className="col-span-2 rounded-xl bg-brand-600 py-3 text-sm font-bold text-white active:opacity-90 disabled:opacity-60"
              >
                {saving ? "جارِ التثبيت..." : existing ? "تحديث الإقفال" : "تثبيت الإقفال"}
              </button>
              <button
                onClick={shareSummary}
                aria-label="مشاركة الملخص"
                className="flex items-center justify-center rounded-xl border border-gray-200 bg-white text-gray-700 active:bg-gray-50 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200"
              >
                <Share2 className="h-4 w-4" />
              </button>
            </div>

            {/* سجل الإقفالات */}
            {history.length > 0 && (
              <section className="space-y-2 pt-2">
                <h2 className="text-sm font-bold text-gray-900 dark:text-gray-100">آخر الإقفالات</h2>
                <ul className="space-y-2">
                  {history.map((h) => {
                    const total = r2(h.lines.reduce((sum, l) => sum + Number(l.difference ?? 0), 0));
                    const open = openId === h.id;
                    return (
                      <li key={h.id} className="rounded-2xl border border-gray-100 bg-white p-3 shadow-sm dark:border-gray-800 dark:bg-gray-900">
                        <button
                          onClick={() => setOpenId(open ? null : h.id)}
                          className="flex w-full items-center justify-between gap-2 text-sm"
                          aria-expanded={open}
                        >
                          <span className="font-semibold text-gray-900 dark:text-gray-100">{longDay(h.closing_date)}</span>
                          <span className="flex items-center gap-2">
                            <DiffBadge diff={total} />
                            <ChevronDown className={`h-4 w-4 text-gray-400 transition-transform ${open ? "rotate-180" : ""}`} />
                          </span>
                        </button>
                        {open && (
                          <div className="mt-2 space-y-2 border-t border-gray-100 pt-2 dark:border-gray-800">
                            {h.lines.map((l) => (
                              <div key={l.method} className="space-y-0.5 text-xs">
                                <p className="font-bold text-gray-800 dark:text-gray-200">
                                  {CLOSING_METHODS.find((m) => m.key === l.method)?.label}
                                </p>
                                <Row label="المتوقع" value={formatEGP(l.expected)} />
                                <Row label="المعدود" value={formatEGP(l.counted)} />
                                <Row label="الفرق" value={formatEGP(l.difference)} tone={l.difference < 0 ? "danger" : undefined} bold />
                              </div>
                            ))}
                            {h.note && <p className="text-xs text-gray-500 dark:text-gray-400">ملاحظة: {h.note}</p>}
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}
          </>
        )}
      </div>
    </div>
  );
}

export default function ClosingPage() {
  return (
    <OwnerGate>
      <ClosingPageContent />
    </OwnerGate>
  );
}
