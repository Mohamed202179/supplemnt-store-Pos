"use client";

import { useEffect, useState } from "react";
import { ops, opError } from "@/lib/ops";
import { staffApi, StaffApiError, Member } from "@/lib/staffApi";
import { formatDate } from "@/lib/types";
import { brand } from "@/lib/brand";
import PageHeader from "@/components/PageHeader";
import OwnerGate from "@/components/OwnerGate";
import { Copy, KeyRound, Pencil, Plus, ShieldCheck, UserCheck, UserX, X } from "lucide-react";

type Role = "owner" | "cashier";

// كلمة مرور عشوائية سهلة القراءة (من غير حروف متشابهة)
function generatePassword(): string {
  const chars = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const arr = new Uint32Array(10);
  crypto.getRandomValues(arr);
  return Array.from(arr, (n) => chars[n % chars.length]).join("");
}

const inputCls =
  "w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100";

function StaffPageContent() {
  const [members, setMembers] = useState<Member[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [creds, setCreds] = useState<{ email: string; password: string; title: string } | null>(null);

  // إضافة
  const [showAdd, setShowAdd] = useState(false);
  const [mode, setMode] = useState<"new" | "existing">("new");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<Role>("cashier");
  const [saving, setSaving] = useState(false);

  // تعديل / كلمة مرور
  const [editId, setEditId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editRole, setEditRole] = useState<Role>("cashier");
  const [pwId, setPwId] = useState<string | null>(null);
  const [pwValue, setPwValue] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    load();
  }, []);

  async function load() {
    setLoading(true);
    try {
      setMembers(await ops.listMembers());
      setError("");
    } catch (e) {
      setError(opError(e));
    }
    setLoading(false);
  }

  function flash(msg: string) {
    setNotice(msg);
    setTimeout(() => setNotice(""), 4000);
  }

  function errMsg(e: unknown): string {
    if (e instanceof StaffApiError) return e.message;
    return opError(e);
  }

  function resetAddForm() {
    setName("");
    setEmail("");
    setPassword("");
    setRole("cashier");
    setMode("new");
  }

  async function submitAdd(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const cleanEmail = email.trim().toLowerCase();
    if (!name.trim()) return setError("اكتب اسم الموظف");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) return setError("اكتب إيميل صحيح");
    if (mode === "new" && password.length < 8) return setError("كلمة المرور لازم تكون 8 حروف على الأقل");

    setSaving(true);
    try {
      if (mode === "new") {
        const res = await staffApi<{ ok: boolean; existing: boolean }>("/api/staff", {
          email: cleanEmail,
          password,
          fullName: name.trim(),
          role,
        });
        if (res.existing) {
          flash("الحساب كان موجود واتضاف للمتجر (كلمة مروره زي ما هي)");
        } else {
          setCreds({ email: cleanEmail, password, title: "تم إنشاء الحساب" });
        }
      } else {
        await ops.addMember(cleanEmail, role, name.trim());
        flash("تمت إضافة الموظف");
      }
      resetAddForm();
      setShowAdd(false);
      await load();
    } catch (err) {
      setError(errMsg(err));
    } finally {
      setSaving(false);
    }
  }

  function startEdit(m: Member) {
    setEditId(m.user_id);
    setEditName(m.full_name ?? "");
    setEditRole(m.role);
    setPwId(null);
  }

  async function saveEdit(m: Member) {
    setBusyId(m.user_id);
    setError("");
    try {
      await ops.updateMember(m.user_id, editRole, editName.trim() || null, m.active);
      setEditId(null);
      flash("تم الحفظ");
      await load();
    } catch (err) {
      setError(errMsg(err));
    }
    setBusyId(null);
  }

  async function toggleActive(m: Member) {
    const msg = m.active
      ? `تعطيل ${m.full_name || m.email}؟ مش هيقدر يدخل التطبيق، وسجل عملياته بيفضل زي ما هو.`
      : `تفعيل ${m.full_name || m.email} تاني؟`;
    if (!window.confirm(msg)) return;
    setBusyId(m.user_id);
    setError("");
    try {
      await ops.updateMember(m.user_id, m.role, m.full_name, !m.active);
      flash(m.active ? "تم التعطيل" : "تم التفعيل");
      await load();
    } catch (err) {
      setError(errMsg(err));
    }
    setBusyId(null);
  }

  async function savePassword(m: Member) {
    if (pwValue.length < 8) return setError("كلمة المرور لازم تكون 8 حروف على الأقل");
    setBusyId(m.user_id);
    setError("");
    try {
      await staffApi("/api/staff/password", { userId: m.user_id, password: pwValue });
      setCreds({ email: m.email, password: pwValue, title: "تم تغيير كلمة المرور" });
      setPwId(null);
      setPwValue("");
    } catch (err) {
      setError(errMsg(err));
    }
    setBusyId(null);
  }

  async function copyCreds() {
    if (!creds) return;
    const text = `${brand.name}\nالإيميل: ${creds.email}\nكلمة المرور: ${creds.password}`;
    try {
      if (navigator.share) {
        await navigator.share({ text });
      } else {
        await navigator.clipboard.writeText(text);
        flash("تم النسخ");
      }
    } catch (e) {
      if ((e as { name?: string } | null)?.name !== "AbortError") flash("تعذّر النسخ");
    }
  }

  return (
    <div>
      <PageHeader
        showBack
        fallbackHref={"/more"}
        title="الموظفين"
        action={
          <button
            onClick={() => {
              setShowAdd((s) => !s);
              setError("");
            }}
            className="flex items-center gap-1 rounded-full bg-brand-600 px-3 py-1.5 text-sm font-bold text-white"
          >
            <Plus className="h-4 w-4" />
            إضافة
          </button>
        }
      />

      <div className="space-y-3 p-4">
        {creds && (
          <div className="space-y-2 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm dark:border-emerald-500/30 dark:bg-emerald-500/10">
            <div className="flex items-start justify-between gap-2">
              <p className="font-bold text-emerald-800 dark:text-emerald-200">{creds.title}</p>
              <button onClick={() => setCreds(null)} aria-label="إغلاق" className="text-emerald-700 dark:text-emerald-300">
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-emerald-900 dark:text-emerald-100">
              الإيميل: <span dir="ltr">{creds.email}</span>
            </p>
            <p className="text-emerald-900 dark:text-emerald-100">
              كلمة المرور: <span dir="ltr" className="font-mono font-bold">{creds.password}</span>
            </p>
            <p className="text-xs text-emerald-700 dark:text-emerald-300">
              اكتبها أو ابعتها للموظف دلوقتي، كلمة المرور مش هتظهر تاني.
            </p>
            <button
              onClick={copyCreds}
              className="flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-bold text-white"
            >
              <Copy className="h-3.5 w-3.5" />
              مشاركة / نسخ
            </button>
          </div>
        )}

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

        {showAdd && (
          <form
            onSubmit={submitAdd}
            className="space-y-3 rounded-2xl border border-gray-100 bg-white p-4 shadow-sm dark:border-gray-800 dark:bg-gray-900"
          >
            <div className="grid grid-cols-2 gap-2">
              {(["new", "existing"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMode(m)}
                  className={`rounded-xl border-2 py-2 text-xs font-bold ${
                    mode === m
                      ? "border-brand-600 bg-brand-600 text-white"
                      : "border-gray-200 text-gray-700 dark:border-gray-700 dark:text-gray-200"
                  }`}
                >
                  {m === "new" ? "حساب جديد" : "حساب موجود"}
                </button>
              ))}
            </div>
            <input className={inputCls} placeholder="اسم الموظف" value={name} onChange={(e) => setName(e.target.value)} />
            <input
              className={inputCls}
              dir="ltr"
              type="email"
              inputMode="email"
              autoCapitalize="none"
              placeholder="email@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
            {mode === "new" && (
              <div className="flex gap-2">
                <input
                  className={`${inputCls} font-mono`}
                  dir="ltr"
                  placeholder="كلمة المرور (8 حروف على الأقل)"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
                <button
                  type="button"
                  onClick={() => setPassword(generatePassword())}
                  className="shrink-0 rounded-xl border border-gray-200 px-3 text-xs font-bold text-brand-700 dark:border-gray-700 dark:text-brand-300"
                >
                  توليد
                </button>
              </div>
            )}
            <div className="grid grid-cols-2 gap-2">
              {(["cashier", "owner"] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setRole(r)}
                  className={`rounded-xl border-2 py-2 text-xs font-bold ${
                    role === r
                      ? "border-brand-600 bg-brand-50 text-brand-700 dark:bg-brand-600/20 dark:text-brand-200"
                      : "border-gray-200 text-gray-700 dark:border-gray-700 dark:text-gray-200"
                  }`}
                >
                  {r === "cashier" ? "كاشير (بيع وتحصيل)" : "مالك (كل الصلاحيات)"}
                </button>
              ))}
            </div>
            <p className="text-[11px] text-gray-400 dark:text-gray-500">
              {mode === "new"
                ? "هيتعمل حساب جديد ويقدر الموظف يدخل بالإيميل وكلمة المرور دول."
                : "للإيميل اللي متسجّل بالفعل (من Supabase أو حساب قديم): بنضيفه للمتجر من غير ما نغيّر كلمة مروره."}
            </p>
            <button
              type="submit"
              disabled={saving}
              className="w-full rounded-xl bg-brand-600 py-3 text-sm font-bold text-white disabled:opacity-60"
            >
              {saving ? "جارِ الحفظ..." : "إضافة الموظف"}
            </button>
          </form>
        )}

        {loading ? (
          <p className="p-6 text-center text-sm text-gray-400 dark:text-gray-500">جارِ التحميل...</p>
        ) : (
          <ul className="space-y-2">
            {members.map((m) => {
              const display = m.full_name || m.email.split("@")[0];
              const busy = busyId === m.user_id;
              return (
                <li
                  key={m.user_id}
                  className={`space-y-2 rounded-2xl border border-gray-100 bg-white p-3 shadow-sm dark:border-gray-800 dark:bg-gray-900 ${
                    m.active ? "" : "opacity-60"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-gray-900 dark:text-gray-100">{display}</p>
                      <p dir="ltr" className="truncate text-start text-xs text-gray-500 dark:text-gray-400">
                        {m.email}
                      </p>
                      <p className="text-[11px] text-gray-400 dark:text-gray-500">
                        {m.last_sign_in_at ? `آخر دخول: ${formatDate(m.last_sign_in_at)}` : "لسه ماسجّلش دخول"}
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-wrap justify-end gap-1">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                          m.role === "owner"
                            ? "bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300"
                            : "bg-sky-100 text-sky-700 dark:bg-sky-500/20 dark:text-sky-300"
                        }`}
                      >
                        {m.role === "owner" && <ShieldCheck className="h-3 w-3" />}
                        {m.role === "owner" ? "مالك" : "كاشير"}
                      </span>
                      {m.is_me && (
                        <span className="rounded-full bg-gray-100 px-2 py-0.5 text-[11px] font-semibold text-gray-600 dark:bg-gray-800 dark:text-gray-300">
                          أنت
                        </span>
                      )}
                      {!m.active && (
                        <span className="rounded-full bg-red-100 px-2 py-0.5 text-[11px] font-semibold text-red-600 dark:bg-red-500/20 dark:text-red-300">
                          معطّل
                        </span>
                      )}
                    </div>
                  </div>

                  {editId === m.user_id ? (
                    <div className="space-y-2 rounded-xl bg-gray-50 p-3 dark:bg-gray-800">
                      <input className={inputCls} placeholder="الاسم" value={editName} onChange={(e) => setEditName(e.target.value)} />
                      {!m.is_me && (
                        <div className="grid grid-cols-2 gap-2">
                          {(["cashier", "owner"] as const).map((r) => (
                            <button
                              key={r}
                              type="button"
                              onClick={() => setEditRole(r)}
                              className={`rounded-xl border-2 py-2 text-xs font-bold ${
                                editRole === r
                                  ? "border-brand-600 bg-brand-600 text-white"
                                  : "border-gray-200 text-gray-700 dark:border-gray-700 dark:text-gray-200"
                              }`}
                            >
                              {r === "cashier" ? "كاشير" : "مالك"}
                            </button>
                          ))}
                        </div>
                      )}
                      <div className="flex gap-2">
                        <button
                          onClick={() => saveEdit(m)}
                          disabled={busy}
                          className="flex-1 rounded-xl bg-brand-600 py-2 text-xs font-bold text-white disabled:opacity-60"
                        >
                          حفظ
                        </button>
                        <button
                          onClick={() => setEditId(null)}
                          className="flex-1 rounded-xl border border-gray-200 py-2 text-xs font-bold text-gray-600 dark:border-gray-700 dark:text-gray-300"
                        >
                          إلغاء
                        </button>
                      </div>
                    </div>
                  ) : pwId === m.user_id ? (
                    <div className="space-y-2 rounded-xl bg-gray-50 p-3 dark:bg-gray-800">
                      <div className="flex gap-2">
                        <input
                          className={`${inputCls} font-mono`}
                          dir="ltr"
                          placeholder="كلمة المرور الجديدة (8 حروف على الأقل)"
                          value={pwValue}
                          onChange={(e) => setPwValue(e.target.value)}
                        />
                        <button
                          type="button"
                          onClick={() => setPwValue(generatePassword())}
                          className="shrink-0 rounded-xl border border-gray-200 px-3 text-xs font-bold text-brand-700 dark:border-gray-700 dark:text-brand-300"
                        >
                          توليد
                        </button>
                      </div>
                      <div className="flex gap-2">
                        <button
                          onClick={() => savePassword(m)}
                          disabled={busy}
                          className="flex-1 rounded-xl bg-brand-600 py-2 text-xs font-bold text-white disabled:opacity-60"
                        >
                          تغيير كلمة المرور
                        </button>
                        <button
                          onClick={() => {
                            setPwId(null);
                            setPwValue("");
                          }}
                          className="flex-1 rounded-xl border border-gray-200 py-2 text-xs font-bold text-gray-600 dark:border-gray-700 dark:text-gray-300"
                        >
                          إلغاء
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      <button
                        onClick={() => startEdit(m)}
                        className="flex items-center gap-1 rounded-lg border border-gray-200 px-2.5 py-1.5 text-xs font-bold text-gray-700 dark:border-gray-700 dark:text-gray-200"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        تعديل
                      </button>
                      <button
                        onClick={() => {
                          setPwId(m.user_id);
                          setPwValue("");
                          setEditId(null);
                        }}
                        className="flex items-center gap-1 rounded-lg border border-gray-200 px-2.5 py-1.5 text-xs font-bold text-gray-700 dark:border-gray-700 dark:text-gray-200"
                      >
                        <KeyRound className="h-3.5 w-3.5" />
                        كلمة مرور
                      </button>
                      {!m.is_me && (
                        <button
                          onClick={() => toggleActive(m)}
                          disabled={busy}
                          className={`flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-bold disabled:opacity-60 ${
                            m.active
                              ? "border-red-200 text-red-600 dark:border-red-500/30 dark:text-red-300"
                              : "border-emerald-200 text-emerald-700 dark:border-emerald-500/30 dark:text-emerald-300"
                          }`}
                        >
                          {m.active ? <UserX className="h-3.5 w-3.5" /> : <UserCheck className="h-3.5 w-3.5" />}
                          {m.active ? "تعطيل" : "تفعيل"}
                        </button>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}

export default function StaffPage() {
  return (
    <OwnerGate>
      <StaffPageContent />
    </OwnerGate>
  );
}
