-- Only Mya's login can list the files in Storage. Before this, anyone with the
-- site's public key could list every bucket, clients' inspo photos included.
--
-- Photos still show on the site: public buckets serve a file by its link
-- without checking these. The server uses the service role, which skips them.
-- Deleting a file as Mya needs select as well as delete, so without
-- gallery_admin_select her deleted photos would stay in Storage.
drop policy if exists "Anyone can read images" on storage.objects;
drop policy if exists gallery_public_read on storage.objects;
drop policy if exists gallery_admin_select on storage.objects;
create policy gallery_admin_select on storage.objects for select to authenticated
  using (bucket_id = 'gallery' and is_admin(auth.uid()));
