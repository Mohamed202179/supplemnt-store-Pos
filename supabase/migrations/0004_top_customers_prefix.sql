-- ============================================================
-- 0004) إعداد «ترتيب العملاء» لكل نظام لوحده
--
-- بيضيف عمود واحد لجدول الإعدادات في كل schema براند:
--   top_customers_prefix = بداية اسم العميل اللي يتحصر بيها ترتيب
--   «أكثر العملاء شراءً» في صفحة العملاء. فاضي/null = كل العملاء.
--
-- كل براند ليه schema وعمود مستقل، فقيمة براند ما بتأثرش على التاني.
-- آمن لو اتشغّل أكتر من مرة. مفيش أي جداول جديدة ولا حذف بيانات.
-- التراجع: alter table <schema>.app_settings drop column if exists top_customers_prefix;
-- ============================================================

alter table daily_dose.app_settings   add column if not exists top_customers_prefix text;
alter table bfit.app_settings         add column if not exists top_customers_prefix text;
alter table mr_supplement.app_settings add column if not exists top_customers_prefix text;

-- تأكيد بعد التشغيل (اختياري):
-- select 'daily_dose' as brand, top_customers_prefix from daily_dose.app_settings
-- union all select 'bfit', top_customers_prefix from bfit.app_settings
-- union all select 'mr_supplement', top_customers_prefix from mr_supplement.app_settings;
