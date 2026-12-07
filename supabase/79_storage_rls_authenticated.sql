-- 79_storage_rls_authenticated.sql
-- Зорилго: Storage (org-plans, task-uploads, media) bucket-ууд дээр нэвтрээгүй (anon)
--          хэрэглэгч файл байршуулах (INSERT), өөрчлөх (UPDATE), устгах (DELETE) эрхийг хаах.
--
-- Өмнө: 15_storage.sql, 16_org_plans.sql, 19_messages.sql дээр `storage.objects`-ийн
--       INSERT/UPDATE/DELETE бодлогууд `to public` буюу нэвтрээгүй хүнд ч нээлттэй байсан.
-- Одоо: Бичих/засах/устгах үйлдлийг зөвхөн `authenticated` (нэвтэрсэн) хэрэглэгчид зөвшөөрнө.
--       Унших (SELECT) бодлогыг одоогийн зураг/файл харагдах ажиллагааг эвдэхгүйн тулд
--       хэвээр үлдээсэн; дараагийн шатанд bucket-уудыг `private` болгож signed URL ашиглана.

-- 1) task-uploads
drop policy if exists "task uploads public write"  on storage.objects;
drop policy if exists "task uploads public update" on storage.objects;
drop policy if exists "task uploads public delete" on storage.objects;
drop policy if exists "task uploads auth write"    on storage.objects;
drop policy if exists "task uploads auth update"   on storage.objects;
drop policy if exists "task uploads auth delete"   on storage.objects;

create policy "task uploads auth write"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'task-uploads');

create policy "task uploads auth update"
  on storage.objects for update to authenticated
  using (bucket_id = 'task-uploads')
  with check (bucket_id = 'task-uploads');

create policy "task uploads auth delete"
  on storage.objects for delete to authenticated
  using (bucket_id = 'task-uploads');

-- 2) org-plans
drop policy if exists "org plans public write"  on storage.objects;
drop policy if exists "org plans public update" on storage.objects;
drop policy if exists "org plans public delete" on storage.objects;
drop policy if exists "org plans auth write"    on storage.objects;
drop policy if exists "org plans auth update"   on storage.objects;
drop policy if exists "org plans auth delete"   on storage.objects;

create policy "org plans auth write"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'org-plans');

create policy "org plans auth update"
  on storage.objects for update to authenticated
  using (bucket_id = 'org-plans')
  with check (bucket_id = 'org-plans');

create policy "org plans auth delete"
  on storage.objects for delete to authenticated
  using (bucket_id = 'org-plans');

-- 3) media
drop policy if exists "chat media public write"  on storage.objects;
drop policy if exists "chat media public delete" on storage.objects;
drop policy if exists "chat media auth write"    on storage.objects;
drop policy if exists "chat media auth delete"   on storage.objects;

create policy "chat media auth write"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'media');

create policy "chat media auth delete"
  on storage.objects for delete to authenticated
  using (bucket_id = 'media');
