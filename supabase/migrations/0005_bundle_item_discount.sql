-- ============================================================
-- 0005 — خصم على كل منتج جوه الباكدج (كل البراندات اللي عندها متجر)
--
-- __S__ = اسم schema البراند، بيتبدّل وقت التشغيل من scripts/db-migrate.sh.
--
-- الموديل الجديد: الباكدج مالوش خصم إجمالي. سعره = قيمة المنتجات − خصم كل
-- منتج (خصم المنتج بالجنيه على السطر كله، زي «خصم المنتج» في شاشة البيع).
--
-- اللي بيعمله:
--   1) web_bundle_items.discount.
--   2) نقل خصم الباكدجات القديمة: أي باكدج سعره أقل من قيمة منتجاته بيتوزّع
--      الفرق على المنتجات بالنسبة (pro-rata)، بالقرش، والباقي على أكبر سطر.
--      النتيجة: مجموع الخصومات = الفرق بالظبط، وسعر الباكدج ما بيتغيّرش.
--   3) web_admin_bundles: كل منتج بيرجع discount، والباكدج بيرجع items_discount.
--   4) web_admin_bundle_save: بتحفظ خصم كل منتج، وبتحسب السعر بنفسها
--      (قيمة المنتجات − الخصومات) لو فيه أي خصم. منتج من غير خصم في الطلب
--      (شاشة إدارة الموقع القديمة) خصمه المحفوظ بيفضل زي ما هو.
--   5) storefront_bundles: كل منتج فيه discount و net، والباكدج فيه
--      parts_value و items_discount، عشان الموقع يوري قبل/بعد.
--
-- آمن لو اشتغل أكتر من مرة: عمود if not exists، والنقل بيشتغل بس على
-- الباكدجات اللي خصوماتها كلها صفر.
-- ============================================================

alter table __S__.web_bundle_items
  add column if not exists discount numeric(12,2) not null default 0;

-- ---------- 2) نقل خصم الباكدجات القديمة على المنتجات ----------
do $backfill$
declare
  b          record;
  it         jsonb;
  v_parts    numeric;
  v_saving   numeric;
  v_sum      numeric;
  v_d        numeric;
  v_max_line numeric;
  v_max_pid  uuid;
  v_lines    jsonb;
begin
  for b in
    select wb.id,
           wb.price,
           coalesce(sum(coalesce(sp.site_price, p.selling_price) * bi.qty), 0) as parts
      from __S__.web_bundles wb
      join __S__.web_bundle_items bi on bi.bundle_id = wb.id
      join __S__.products p on p.id = bi.product_id
      left join __S__.storefront_prices sp on sp.product_id = bi.product_id
     group by wb.id, wb.price
  loop
    v_parts  := round(b.parts, 2);
    v_saving := round(v_parts - b.price, 2);

    -- مفيش توفير، أو الخصومات متوزعة خلاص: مفيش حاجة نعملها.
    continue when b.price is null or v_parts <= 0 or v_saving is null or v_saving <= 0;
    continue when exists (
      select 1 from __S__.web_bundle_items
       where bundle_id = b.id and discount <> 0
    );

    v_sum := 0;
    v_max_line := -1;
    v_max_pid := null;

    -- بنقرا سطور الباكدج مرة واحدة الأول، وبعدين بنكتب — عشان ما نعدّلش
    -- الجدول واحنا لسه بنقرا منه.
    select coalesce(jsonb_agg(jsonb_build_object(
             'product_id', bi.product_id,
             'line', coalesce(sp.site_price, p.selling_price) * bi.qty)), '[]'::jsonb)
      into v_lines
      from __S__.web_bundle_items bi
      join __S__.products p on p.id = bi.product_id
      left join __S__.storefront_prices sp on sp.product_id = bi.product_id
     where bi.bundle_id = b.id;

    for it in select value from jsonb_array_elements(v_lines) loop
      v_d := floor(v_saving * (it->>'line')::numeric / v_parts * 100) / 100;
      update __S__.web_bundle_items
         set discount = v_d
       where bundle_id = b.id and product_id = (it->>'product_id')::uuid;
      v_sum := v_sum + v_d;
      if (it->>'line')::numeric > v_max_line then
        v_max_line := (it->>'line')::numeric;
        v_max_pid := (it->>'product_id')::uuid;
      end if;
    end loop;

    -- الباقي (كسور القرش) على أكبر سطر، عشان المجموع يطلع بالظبط.
    if v_max_pid is not null then
      update __S__.web_bundle_items
         set discount = discount + round(v_saving - v_sum, 2)
       where bundle_id = b.id and product_id = v_max_pid;
    end if;
  end loop;
end
$backfill$;

-- ---------- 3) قراءة الباكدجات لشاشة المالك ----------
create or replace function __S__.web_admin_bundles()
returns jsonb
language plpgsql security definer set search_path = __S__, pg_temp
as $$
begin
  if not platform.is_owner('__S__') then raise exception 'غير مصرح'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', b.id, 'name_ar', b.name_ar, 'name_en', b.name_en,
             'description_ar', b.description_ar, 'description_en', b.description_en,
             'image_url', coalesce(b.image_url, ''), 'price', b.price, 'is_active', b.is_active,
             'parts_value', coalesce((
                select sum(coalesce(sp.site_price, p.selling_price) * bi.qty)
                  from web_bundle_items bi
                  join products p on p.id = bi.product_id
                  left join storefront_prices sp on sp.product_id = bi.product_id
                 where bi.bundle_id = b.id), 0),
             'items_discount', coalesce((
                select sum(least(bi.discount, coalesce(sp.site_price, p.selling_price) * bi.qty))
                  from web_bundle_items bi
                  join products p on p.id = bi.product_id
                  left join storefront_prices sp on sp.product_id = bi.product_id
                 where bi.bundle_id = b.id), 0),
             'items', coalesce((
                select jsonb_agg(jsonb_build_object(
                         'product_id', bi.product_id,
                         'name', coalesce(g.name, p.name),
                         'qty', bi.qty,
                         'price', coalesce(sp.site_price, p.selling_price),
                         'discount', bi.discount) order by coalesce(g.name, p.name))
                  from web_bundle_items bi
                  join products p on p.id = bi.product_id
                  left join product_groups g on g.id = p.group_id
                  left join storefront_prices sp on sp.product_id = bi.product_id
                 where bi.bundle_id = b.id), '[]'::jsonb)) order by b.created_at desc)
      from web_bundles b), '[]'::jsonb);
end;
$$;

-- ---------- 4) حفظ الباكدج ----------
-- السعر اللي بيتحفظ: لو فيه أي خصم على منتج، بيتحسب هنا (قيمة المنتجات −
-- الخصومات) ومش بيتاخد من p_price. مفيش خصومات = p_price زي الأول بالظبط.
create or replace function __S__.web_admin_bundle_save(
  p_id uuid, p_name_ar text, p_name_en text, p_image_url text, p_price numeric,
  p_is_active boolean, p_items jsonb, p_description_ar text default '', p_description_en text default ''
) returns jsonb
language plpgsql security definer set search_path = __S__, pg_temp
as $$
declare
  v_item      jsonb;
  v_n         int := 0;
  v_old       jsonb := '{}'::jsonb;   -- خصومات المنتجات المحفوظة قبل الحفظ
  v_discount  numeric;
  v_has       boolean;
  v_pid       uuid;
  v_parts     numeric := 0;
  v_disc_sum  numeric := 0;
  v_price     numeric;
begin
  if not platform.is_owner('__S__') then raise exception 'غير مصرح'; end if;
  if coalesce(btrim(p_name_ar), '') = '' and coalesce(btrim(p_name_en), '') = '' then
    raise exception 'اكتب اسم الباكدج';
  end if;
  if coalesce(btrim(p_image_url), '') <> '' and p_image_url !~* '^https?://' and p_image_url !~ '^/' then
    raise exception 'لينك الصورة لازم يبدأ بـ https:// أو /';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'الباكدج لازم يكون فيه منتج واحد على الأقل';
  end if;

  if p_id is null then
    insert into web_bundles (name_ar, name_en, image_url, price, is_active, description_ar, description_en)
    values (coalesce(btrim(p_name_ar), ''), coalesce(btrim(p_name_en), ''), nullif(btrim(p_image_url), ''),
            coalesce(p_price, 0), coalesce(p_is_active, true), coalesce(p_description_ar, ''), coalesce(p_description_en, ''))
    returning id into p_id;
  else
    -- الخصومات المحفوظة: بتتنقل للمنتجات اللي الشاشة مش باعتة خصمها.
    select coalesce(jsonb_object_agg(product_id::text, discount), '{}'::jsonb)
      into v_old
      from web_bundle_items where bundle_id = p_id;

    update web_bundles
       set name_ar = coalesce(btrim(p_name_ar), ''), name_en = coalesce(btrim(p_name_en), ''),
           image_url = nullif(btrim(p_image_url), ''), is_active = coalesce(p_is_active, true),
           description_ar = coalesce(p_description_ar, ''), description_en = coalesce(p_description_en, '')
     where id = p_id;
    if not found then raise exception 'الباكدج غير موجود'; end if;
    delete from web_bundle_items where bundle_id = p_id;
  end if;

  for v_item in select * from jsonb_array_elements(p_items) loop
    if coalesce((v_item->>'qty')::numeric, 0) <= 0 then raise exception 'كمية غلط في الباكدج'; end if;
    v_pid := (v_item->>'product_id')::uuid;
    v_has := v_item ? 'discount';
    v_discount := case when v_has then coalesce((v_item->>'discount')::numeric, 0)
                       else coalesce((v_old->>v_pid::text)::numeric, 0) end;
    if v_discount < 0 then v_discount := 0; end if;

    insert into web_bundle_items (bundle_id, product_id, qty, discount)
    values (p_id, v_pid, (v_item->>'qty')::numeric, v_discount)
    on conflict (bundle_id, product_id)
      do update set qty = excluded.qty, discount = excluded.discount;
    v_n := v_n + 1;
  end loop;

  -- السعر: من المنتجات نفسها لو فيه خصم، وإلا اللي جاي من الشاشة.
  select coalesce(sum(coalesce(sp.site_price, p.selling_price) * bi.qty), 0),
         coalesce(sum(least(bi.discount, coalesce(sp.site_price, p.selling_price) * bi.qty)), 0)
    into v_parts, v_disc_sum
    from web_bundle_items bi
    join products p on p.id = bi.product_id
    left join storefront_prices sp on sp.product_id = bi.product_id
   where bi.bundle_id = p_id;

  v_parts := round(v_parts, 2);
  v_disc_sum := round(v_disc_sum, 2);

  if v_disc_sum > 0 then
    v_price := greatest(0.01, round(v_parts - v_disc_sum, 2));
  else
    v_price := coalesce(p_price, 0);
  end if;

  if v_price is null or v_price <= 0 then raise exception 'سعر الباكدج لازم يكون أكبر من صفر'; end if;

  update web_bundles set price = v_price where id = p_id;

  return jsonb_build_object('ok', true, 'id', p_id, 'items', v_n, 'price', v_price);
end;
$$;

-- ---------- 5) الباكدجات للقراءة العامة: قبل/بعد لكل منتج ----------
drop view if exists __S__.storefront_bundles;

create view __S__.storefront_bundles as
select b.id, b.name_ar, b.name_en, b.description_ar, b.description_en, b.price,
       coalesce((
         select i.image_url from __S__.web_bundle_images i
          where i.bundle_id = b.id and i.is_main
          order by i.position, i.image_url limit 1), b.image_url) as image_url,
       coalesce((
         select jsonb_agg(jsonb_build_object('image_url', i.image_url, 'is_main', i.is_main)
                          order by i.position, i.image_url)
           from __S__.web_bundle_images i
          where i.bundle_id = b.id), '[]'::jsonb) as images,
       coalesce((
         select jsonb_agg(jsonb_build_object(
                  'product_id', bi.product_id,
                  'name', coalesce(g.name, p.name),
                  'qty', bi.qty,
                  'price', coalesce(sp.site_price, p.selling_price),
                  'discount', least(bi.discount, coalesce(sp.site_price, p.selling_price) * bi.qty),
                  'net', coalesce(sp.site_price, p.selling_price) * bi.qty
                         - least(bi.discount, coalesce(sp.site_price, p.selling_price) * bi.qty),
                  'image_url', coalesce(p.image_url, g.image_url))
                order by coalesce(g.name, p.name))
           from __S__.web_bundle_items bi
           join __S__.products p on p.id = bi.product_id
           left join __S__.product_groups g on g.id = p.group_id
           left join __S__.storefront_prices sp on sp.product_id = bi.product_id
          where bi.bundle_id = b.id), '[]'::jsonb) as items,
       coalesce((
         select sum(coalesce(sp.site_price, p.selling_price) * bi.qty)
           from __S__.web_bundle_items bi
           join __S__.products p on p.id = bi.product_id
           left join __S__.storefront_prices sp on sp.product_id = bi.product_id
          where bi.bundle_id = b.id), 0) as parts_value,
       coalesce((
         select sum(least(bi.discount, coalesce(sp.site_price, p.selling_price) * bi.qty))
           from __S__.web_bundle_items bi
           join __S__.products p on p.id = bi.product_id
           left join __S__.storefront_prices sp on sp.product_id = bi.product_id
          where bi.bundle_id = b.id), 0) as items_discount,
       case
         when exists (
           select 1 from __S__.web_bundle_items bi
             join __S__.products p on p.id = bi.product_id
            where bi.bundle_id = b.id and not p.is_active) then 0
         else greatest(0, coalesce((
           select floor(min(p.current_stock / bi.qty))
             from __S__.web_bundle_items bi
             join __S__.products p on p.id = bi.product_id
            where bi.bundle_id = b.id), 0))
       end as max_bundles
  from __S__.web_bundles b
 where b.is_active;

grant select on __S__.storefront_bundles to anon, authenticated;

do $$
declare f text;
begin
  foreach f in array array[
    'web_admin_bundles()',
    'web_admin_bundle_save(uuid, text, text, text, numeric, boolean, jsonb, text, text)'
  ] loop
    execute format('revoke all on function __S__.%s from public, anon', f);
    execute format('grant execute on function __S__.%s to authenticated', f);
  end loop;
end $$;
