alter table public.books
  add column if not exists catalog_code text;

update public.books
set catalog_code = isbn
where catalog_code is null
  and isbn ~ '^LIB-[0-9]{3}$';

create unique index if not exists books_catalog_code_unique
  on public.books(catalog_code)
  where catalog_code is not null;

alter table public.profiles
  add column if not exists is_demo boolean not null default false,
  add column if not exists demo_key text;

alter table public.reservations
  add column if not exists is_demo boolean not null default false,
  add column if not exists demo_key text;

alter table public.loans
  add column if not exists is_demo boolean not null default false,
  add column if not exists demo_key text;

alter table public.loan_items
  add column if not exists is_demo boolean not null default false,
  add column if not exists demo_key text;

alter table public.fines
  add column if not exists is_demo boolean not null default false,
  add column if not exists demo_key text;

alter table public.movement_log
  add column if not exists is_demo boolean not null default false,
  add column if not exists demo_key text;

create unique index if not exists profiles_demo_key_unique
  on public.profiles(demo_key);
create unique index if not exists reservations_demo_key_unique
  on public.reservations(demo_key);
create unique index if not exists loans_demo_key_unique
  on public.loans(demo_key);
create unique index if not exists loan_items_demo_key_unique
  on public.loan_items(demo_key);
create unique index if not exists fines_demo_key_unique
  on public.fines(demo_key);
create unique index if not exists movement_log_demo_key_unique
  on public.movement_log(demo_key);

create or replace function public.inherit_demo_flag()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_parent_is_demo boolean := false;
begin
  if tg_table_name = 'reservations' or tg_table_name = 'loans' then
    select is_demo
    into v_parent_is_demo
    from public.profiles
    where id = new.user_id;
  elsif tg_table_name = 'loan_items' then
    select is_demo
    into v_parent_is_demo
    from public.loans
    where id = new.loan_id;
  elsif tg_table_name = 'fines' then
    select is_demo
    into v_parent_is_demo
    from public.loans
    where id = new.loan_id;
  elsif tg_table_name = 'movement_log' then
    select is_demo
    into v_parent_is_demo
    from public.profiles
    where id = new.actor_id;
  end if;

  new.is_demo := coalesce(new.is_demo, false) or coalesce(v_parent_is_demo, false);
  return new;
end;
$$;

drop trigger if exists reservations_inherit_demo_flag on public.reservations;
create trigger reservations_inherit_demo_flag
before insert or update on public.reservations
for each row execute function public.inherit_demo_flag();

drop trigger if exists loans_inherit_demo_flag on public.loans;
create trigger loans_inherit_demo_flag
before insert or update on public.loans
for each row execute function public.inherit_demo_flag();

drop trigger if exists loan_items_inherit_demo_flag on public.loan_items;
create trigger loan_items_inherit_demo_flag
before insert or update on public.loan_items
for each row execute function public.inherit_demo_flag();

drop trigger if exists fines_inherit_demo_flag on public.fines;
create trigger fines_inherit_demo_flag
before insert or update on public.fines
for each row execute function public.inherit_demo_flag();

drop trigger if exists movement_log_inherit_demo_flag on public.movement_log;
create trigger movement_log_inherit_demo_flag
before insert or update on public.movement_log
for each row execute function public.inherit_demo_flag();
