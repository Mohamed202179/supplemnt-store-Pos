-- ============================================================
-- 0005 — خصم على كل منتج جوه الباكدج (كل البراندات اللي عندها متجر)
--
-- __S__ = اسم schema البراند، بيتبدّل وقت التشغيل من scripts/db-migrate.sh.
--
-- اللي بيعمله:
--   1) web_bundle_items.discount — خصم المنتج بالجنيه على السطر كله
--      (نفس منطق «خصم المنتج» في شاشة البيع: مش بيتعدّى سعر السطر).
--   2) web_admin_bundles بترجّع discount مع كل منتج، وخصم المنتجات مجموع.
--   3) web_admin_bundle_save بتحفظ discount، ولو الشاشة بعتت منتج من غير
--      الخصم (شاشة إدارة الموقع القديمة) الخصم المحفوظ بيفضل زي ما هو.
--   4) storefront_bundles: كل منتج فيه discount و net، والباكدج فيه
--      parts_value (قبل) و items_discount، عشان الموقع يوري قبل وبعد.
--
-- آمن لو اشتغل أكتر من مرة. مابيمسحش ولا بيعدّل أي سعر محفوظ:
-- كل الباكدجات القديمة خصم منتجاتها = 0، وسعر الباكدج زي ما هو.
-- ============================================================

alter table __S__.web_bundle_items
  add column if not exists discount numeric(12,2) not null default 0;

-- ---------- 2) قراءة الباكدجات لشاشة المالك ----------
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

-- ---------- 3) حفظ الباكدج (بنفس التوقيع: الخصم جوه p_items) ----------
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
begin
  if not platform.is_owner('__S__') then raise exception 'غير مصرح'; end if;
  if coalesce(btrim(p_name_ar), '') = '' and coalesce(btrim(p_name_en), '') = '' then
    raise exception 'اكتب اسم الباكدج';
  end if;
  if p_price is null or p_price <= 0 then raise exception 'سعر الباكدج لازم يكون أكبر من صفر'; end if;
  if coalesce(btrim(p_image_url), '') <> '' and p_image_url !~* '^https?://' and p_image_url !~ '^/' then
    raise exception 'لينك الصورة لازم يبدأ بـ https:// أو /';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'الباكدج لازم يكون فيه منتج واحد على الأقل';
  end if;

  if p_id is null then
    insert into web_bundles (name_ar, name_en, image_url, price, is_active, description_ar, description_en)
    values (coalesce(btrim(p_name_ar), ''), coalesce(btrim(p_name_en), ''), nullif(btrim(p_image_url), ''),
            p_price, coalesce(p_is_active, true), coalesce(p_description_ar, ''), coalesce(p_description_en, ''))
    returning id into p_id;
  else
    -- الخصومات المحفوظة: بتتنقل للمنتجات اللي الشاشة مش باعتة خصمها.
    select coalesce(jsonb_object_agg(product_id::text, discount), '{}'::jsonb)
      into v_old
      from web_bundle_items where bundle_id = p_id;

    update web_bundles
       set name_ar = coalesce(btrim(p_name_ar), ''), name_en = coalesce(btrim(p_name_en), ''),
           image_url = nullif(btrim(p_image_url), ''), price = p_price, is_active = coalesce(p_is_active, true),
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

  return jsonb_build_object('ok', true, 'id', p_id, 'items', v_n);
end;
$$;

-- ---------- 4) الباكدجات للقراءة العامة: قبل/بعد لكل منتج ----------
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
