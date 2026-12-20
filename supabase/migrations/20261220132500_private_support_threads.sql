-- Source candidate. Apply only through the protected FCR Supabase migration lane.
create table public.fcr_support_threads (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null unique references auth.users(id) on delete cascade,
  last_message_at timestamptz
);
create table public.fcr_support_messages (
  id uuid primary key default gen_random_uuid(),
  thread_id uuid not null references public.fcr_support_threads(id) on delete cascade,
  author text not null check (author in ('member', 'support')),
  body text not null check (char_length(btrim(body)) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index fcr_support_message_thread_time_idx
  on public.fcr_support_messages(thread_id, created_at desc, id desc);
create index fcr_support_thread_time_idx on public.fcr_support_threads(last_message_at desc)
  where last_message_at is not null;

alter table public.fcr_support_threads enable row level security;
alter table public.fcr_support_messages enable row level security;
revoke all on table public.fcr_support_threads, public.fcr_support_messages from public, anon, authenticated, service_role;
grant select, insert on table public.fcr_support_threads, public.fcr_support_messages to service_role;
grant update (last_message_at) on table public.fcr_support_threads to service_role;

create function public.fcr_support_set_last_message_at() returns trigger
  language plpgsql set search_path = '' as $$
begin
  update public.fcr_support_threads
    set last_message_at = greatest(last_message_at, new.created_at)
    where id = new.thread_id;
  return new;
end;
$$;
revoke all on function public.fcr_support_set_last_message_at() from public, anon, authenticated;
grant execute on function public.fcr_support_set_last_message_at() to service_role;
create trigger fcr_support_last_message after insert on public.fcr_support_messages
  for each row execute function public.fcr_support_set_last_message_at();

comment on table public.fcr_support_messages is
  'Private FCR support. The server owns routing and verified ownership. Do not export or add to realtime publications.';
