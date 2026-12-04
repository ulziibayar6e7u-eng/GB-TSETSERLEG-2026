-- ==========================================
-- 78: Хүүхэд хамгаалал v2
--   * баримтад он сар (doc_date), холбоос (links), файлын жинхэнэ нэр (files_meta) нэмнэ
--   * ангиллыг өргөтгөнө: law, plan, report, training, material
-- АНХААР: Энэ нь ХҮЧИН ТӨГӨЛДӨР өөрчлөлт биш, зөвхөн багана/ангилал НЭМНЭ (өгөгдөл устгахгүй).
-- Ажиллуулахаас өмнө Supabase дээр backup хийнэ. Сайтыг шинэчлэхээс ӨМНӨ ажиллуулна,
-- эс бөгөөс шинэ хуудас хадгалахад алдаа өгнө.
-- ==========================================

alter table safety_docs       add column if not exists doc_date   date;
alter table safety_docs       add column if not exists links      jsonb default '[]'::jsonb;
alter table safety_docs       add column if not exists files_meta jsonb default '[]'::jsonb;

alter table safety_activities add column if not exists links      jsonb default '[]'::jsonb;
alter table safety_activities add column if not exists files_meta jsonb default '[]'::jsonb;

alter table safety_docs drop constraint if exists safety_docs_category_check;
alter table safety_docs add constraint safety_docs_category_check
  check (category in ('law','policy','camera','hand_to_hand','ethics','plan','report','training','material'));

create index if not exists idx_sd_date on safety_docs(doc_date);

-- Шалгалт (үр дүн нь шинэ 3 багана байх ёстой):
-- select column_name from information_schema.columns
--  where table_name in ('safety_docs','safety_activities') and column_name in ('doc_date','links','files_meta');
