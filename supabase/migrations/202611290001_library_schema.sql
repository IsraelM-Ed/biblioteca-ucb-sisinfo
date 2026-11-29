create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  registration_code text unique,
  role text not null default 'student' check (role in ('student','librarian')),
  enabled boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.settings (
  key text primary key,
  value text not null,
  description text
);

insert into public.settings(key,value,description) values
  ('loan_period_days','14','Plazo de préstamo configurable'),
  ('fine_per_day','5','Importe de multa por día de retraso')
on conflict (key) do nothing;

create table if not exists public.books (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  author text not null,
  isbn text,
  category text,
  publisher text,
  publication_year integer,
  is_demo boolean not null default false,
  created_at timestamptz not null default now()
);
create unique index if not exists books_isbn_unique on public.books(isbn) where isbn is not null;

create table if not exists public.copies (
  id uuid primary key default gen_random_uuid(),
  book_id uuid not null references public.books(id) on delete restrict,
  inventory_code text not null unique,
  status text not null default 'disponible' check (status in ('disponible','prestado','reservado','mantenimiento')),
  is_demo boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.reservations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id),
  book_id uuid not null references public.books(id),
  status text not null default 'activa' check (status in ('activa','atendida','cancelada','expirada')),
  created_at timestamptz not null default now(),
  expires_at timestamptz,
  attended_at timestamptz
);
create index reservations_user_status_idx on public.reservations(user_id,status);
create index reservations_book_status_idx on public.reservations(book_id,status);

create table if not exists public.loans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id),
  librarian_id uuid not null references public.profiles(id),
  loan_date date not null default current_date,
  due_date date not null,
  status text not null default 'vigente' check (status in ('vigente','devuelto','vencido')),
  created_at timestamptz not null default now()
);
create index loans_user_status_idx on public.loans(user_id,status);

create table if not exists public.loan_items (
  id uuid primary key default gen_random_uuid(),
  loan_id uuid not null references public.loans(id) on delete cascade,
  copy_id uuid not null references public.copies(id),
  status text not null default 'vigente' check (status in ('vigente','devuelto')),
  returned_at timestamptz,
  physical_condition text check (physical_condition in ('Bueno','Dañado')),
  unique(loan_id,copy_id)
);
create index loan_items_copy_status_idx on public.loan_items(copy_id,status);

create table if not exists public.fines (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id),
  loan_id uuid not null references public.loans(id),
  loan_item_id uuid not null references public.loan_items(id),
  days_late integer not null check (days_late > 0),
  amount numeric(12,2) not null check (amount >= 0),
  status text not null default 'pendiente' check (status in ('pendiente','saldada')),
  generated_at timestamptz not null default now(),
  regularized_at timestamptz,
  librarian_id uuid references public.profiles(id),
  receipt text
);
create index fines_user_status_idx on public.fines(user_id,status);

create table if not exists public.movement_log (
  id uuid primary key default gen_random_uuid(),
  operation text not null,
  actor_id uuid references public.profiles(id),
  entity_type text not null,
  entity_id uuid,
  previous_state text,
  new_state text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index movement_log_created_idx on public.movement_log(created_at desc);

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path=public as $$
begin
  insert into public.profiles(id,full_name,role)
  values (new.id, coalesce(new.raw_user_meta_data->>'full_name','Estudiante'), 'student')
  on conflict(id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
for each row execute function public.handle_new_user();

create or replace function public.is_librarian()
returns boolean language sql stable security definer set search_path=public as $$
  select exists(select 1 from public.profiles where id=auth.uid() and role='librarian');
$$;
