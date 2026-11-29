alter table public.loans
  add column if not exists due_at timestamptz;

create or replace function public.attend_reservation_with_loan(
  p_reservation_id uuid,
  p_copy_id uuid,
  p_due_at timestamptz
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor uuid := auth.uid();
  v_reservation public.reservations%rowtype;
  v_profile public.profiles%rowtype;
  v_copy public.copies%rowtype;
  v_first_reservation uuid;
  v_loan_id uuid;
begin
  if not public.is_librarian() then
    raise exception 'Solo el bibliotecario puede atender reservas';
  end if;

  if p_due_at is null or p_due_at <= now() then
    raise exception 'La fecha y hora de vencimiento deben ser posteriores a ahora';
  end if;

  select *
  into v_reservation
  from public.reservations
  where id = p_reservation_id
  for update;

  if v_reservation.id is null then
    raise exception 'Reserva no encontrada';
  end if;
  if v_reservation.status <> 'activa' then
    raise exception 'La reserva ya no está activa';
  end if;

  select *
  into v_profile
  from public.profiles
  where id = v_reservation.user_id;

  if v_profile.role <> 'student' or not v_profile.enabled then
    raise exception 'El estudiante no está habilitado para recibir préstamos';
  end if;
  if exists (
    select 1
    from public.fines
    where user_id = v_reservation.user_id
      and status = 'pendiente'
  ) then
    raise exception 'El estudiante tiene multas pendientes';
  end if;

  select id
  into v_first_reservation
  from public.reservations
  where book_id = v_reservation.book_id
    and status = 'activa'
  order by created_at, id
  limit 1
  for update;

  if v_first_reservation is distinct from p_reservation_id then
    raise exception 'Hay otra reserva prioritaria para este libro';
  end if;

  select *
  into v_copy
  from public.copies
  where id = p_copy_id
  for update;

  if v_copy.id is null or v_copy.book_id <> v_reservation.book_id then
    raise exception 'El ejemplar seleccionado no corresponde a este libro';
  end if;
  if v_copy.status <> 'disponible' then
    raise exception 'El ejemplar seleccionado ya no está disponible';
  end if;

  insert into public.loans(user_id, librarian_id, loan_date, due_date, due_at, status)
  values (
    v_reservation.user_id,
    v_actor,
    current_date,
    p_due_at::date,
    p_due_at,
    'vigente'
  )
  returning id into v_loan_id;

  insert into public.loan_items(loan_id, copy_id)
  values (v_loan_id, v_copy.id);

  update public.copies
  set status = 'prestado'
  where id = v_copy.id;

  update public.reservations
  set status = 'atendida',
      attended_at = now()
  where id = v_reservation.id;

  insert into public.movement_log(operation, actor_id, entity_type, entity_id, new_state)
  values ('Préstamo por reserva', v_actor, 'loan', v_loan_id, 'vigente');

  insert into public.movement_log(operation, actor_id, entity_type, entity_id, previous_state, new_state)
  values ('Reserva atendida', v_actor, 'reservation', v_reservation.id, 'activa', 'atendida');

  return v_loan_id;
end;
$$;

revoke all on function public.attend_reservation_with_loan(uuid, uuid, timestamptz) from public, anon;
grant execute on function public.attend_reservation_with_loan(uuid, uuid, timestamptz) to authenticated;
