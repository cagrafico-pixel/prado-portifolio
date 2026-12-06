-- Execute no SQL Editor de um projeto Supabase novo, plano Free.
create table if not exists public.prado_objects (
 key text primary key,
 etag text not null,
 mime text not null,
 size bigint not null check (size >= 0),
 body text
);
alter table public.prado_objects enable row level security;
revoke all on table public.prado_objects from public, anon, authenticated;
grant select, insert, update, delete on table public.prado_objects to service_role;
insert into storage.buckets (id, name, public, file_size_limit)
values ('prado-media', 'prado-media', false, 50331648)
on conflict (id) do nothing;
