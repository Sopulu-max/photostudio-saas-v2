-- A studio can publish a gallery without booking a job first. Its uploads
-- still belong to the studio and enter the same gallery membership relation.
alter table weave.files alter column booking_id drop not null;

create or replace function weave.attach_gallery_upload(
  p_studio_id uuid, p_gallery_id uuid, p_section_id uuid, p_person_id uuid,
  p_path text, p_name text, p_mime text, p_bytes bigint
) returns uuid language plpgsql set search_path = '' as $$
declare
  v_booking_id uuid;
  v_file_id uuid;
begin
  select booking_id into v_booking_id from weave.galleries
    where id = p_gallery_id and studio_id = p_studio_id for update;
  if not found then raise exception 'Gallery not found'; end if;
  if not exists (select 1 from weave.gallery_sections
    where id = p_section_id and gallery_id = p_gallery_id and studio_id = p_studio_id)
  then raise exception 'Gallery section not found'; end if;
  if split_part(p_path, '/', 1) <> p_studio_id::text
    or split_part(p_path, '/', 2) <> 'galleries'
    or split_part(p_path, '/', 3) <> p_gallery_id::text
  then raise exception 'Upload does not belong to this gallery'; end if;

  select id into v_file_id from weave.files where studio_id = p_studio_id and storage_path = p_path;
  if found then return v_file_id; end if;

  insert into weave.files (studio_id, booking_id, storage_path, name, mime_type, size_bytes, added_by)
    values (p_studio_id, v_booking_id, p_path, p_name, p_mime, p_bytes, p_person_id)
    returning id into v_file_id;
  insert into weave.gallery_files (studio_id, gallery_id, section_id, file_id, position)
    select p_studio_id, p_gallery_id, p_section_id, v_file_id, coalesce(max(position) + 1, 0)
    from weave.gallery_files where studio_id = p_studio_id and gallery_id = p_gallery_id;
  return v_file_id;
end;
$$;

revoke execute on function weave.attach_gallery_upload(uuid, uuid, uuid, uuid, text, text, text, bigint) from public, anon, authenticated;
grant execute on function weave.attach_gallery_upload(uuid, uuid, uuid, uuid, text, text, text, bigint) to service_role;

notify pgrst, 'reload schema';
