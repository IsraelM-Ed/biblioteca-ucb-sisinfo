create or replace function public.create_loan(
  p_user_id uuid,
  p_copy_ids uuid[],
  p_due_at timestamptz
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_librarian uuid := auth.uid();
  v_profile public.profiles%rowtype;
  v_copy public.copies%rowtype;
  v_loan_id uuid;
  v_first_reservation uuid;
  v_copy_id uuid;
begin
  if not public.is_librarian() then
    raise exception 'Solo el bibliotecario puede registrar préstamos';
  end if;

  select *
  into v_profile
  from public.profiles
  where id = p_user_id;

  if v_profile.id is null then
    raise exception 'El estudiante no existe';
  end if;
  if v_profile.role <> 'student' or not v_profile.enabled then
    raise exception 'El estudiante está inhabilitado';
  end if;
  if exists (
    select 1
    from public.fines
    where user_id = p_user_id
      and status = 'pendiente'
  ) then
    raise exception 'El estudiante tiene multas pendientes';
  end if;
  if p_copy_ids is null or coalesce(array_length(p_copy_ids, 1), 0) = 0 then
    raise exception 'Selecciona al menos un ejemplar';
  end if;
  if p_due_at is null or p_due_at <= now() then
    raise exception 'La fecha y hora de vencimiento deben ser posteriores a ahora';
  end if;

  insert into public.loans(user_id, librarian_id, loan_date, due_date, due_at, status)
  values (
    p_user_id,
    v_librarian,
    (now() at time zone 'America/La_Paz')::date,
    timezone('America/La_Paz', p_due_at)::date,
    p_due_at,
    'vigente'
  )
  returning id into v_loan_id;

  foreach v_copy_id in array p_copy_ids loop
    select *
    into v_copy
    from public.copies
    where id = v_copy_id
    for update;

    if v_copy.id is null then
      raise exception 'Ejemplar no encontrado';
    end if;
    if v_copy.status <> 'disponible' then
      raise exception 'El ejemplar % no está disponible', v_copy.inventory_code;
    end if;

    select id
    into v_first_reservation
    from public.reservations
    where book_id = v_copy.book_id
      and status = 'activa'
    order by created_at, id
    limit 1;

    if v_first_reservation is not null and not exists (
      select 1
      from public.reservations
      where id = v_first_reservation
        and user_id = p_user_id
    ) then
      raise exception 'El ejemplar % tiene una reserva prioritaria de otro estudiante', v_copy.inventory_code;
    end if;

    insert into public.loan_items(loan_id, copy_id)
    values (v_loan_id, v_copy.id);

    update public.copies
    set status = 'prestado'
    where id = v_copy.id;
  end loop;

  insert into public.movement_log(operation, actor_id, entity_type, entity_id, new_state)
  values ('Préstamo registrado', v_librarian, 'loan', v_loan_id, 'vigente');

  return v_loan_id;
end;
$$;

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
    (now() at time zone 'America/La_Paz')::date,
    timezone('America/La_Paz', p_due_at)::date,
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

create or replace function public.return_loan_item(p_loan_item_id uuid, p_condition text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor uuid := auth.uid();
  v_item public.loan_items%rowtype;
  v_loan public.loans%rowtype;
  v_days integer;
  v_amount numeric;
  v_fine_id uuid;
  v_fine_per_day numeric;
begin
  if not public.is_librarian() then
    raise exception 'Solo el bibliotecario puede registrar devoluciones';
  end if;
  if p_condition not in ('Bueno', 'Dañado') then
    raise exception 'Constancia de estado física inválida';
  end if;

  select *
  into v_item
  from public.loan_items
  where id = p_loan_item_id
  for update;

  if v_item.id is null then
    raise exception 'No existe el detalle del préstamo';
  end if;
  if v_item.status = 'devuelto' then
    raise exception 'El ejemplar ya fue devuelto';
  end if;

  select *
  into v_loan
  from public.loans
  where id = v_item.loan_id
  for update;

  v_days := greatest((now() at time zone 'America/La_Paz')::date - v_loan.due_date, 0);

  update public.loan_items
  set status = 'devuelto',
      returned_at = now(),
      physical_condition = p_condition
  where id = p_loan_item_id;

  update public.copies
  set status = case when p_condition = 'Dañado' then 'mantenimiento' else 'disponible' end
  where id = v_item.copy_id;

  if v_days > 0 then
    select value::numeric
    into v_fine_per_day
    from public.settings
    where key = 'fine_per_day';

    v_amount := v_days * coalesce(v_fine_per_day, 5);
    insert into public.fines(user_id, loan_id, loan_item_id, days_late, amount, librarian_id)
    values (v_loan.user_id, v_loan.id, p_loan_item_id, v_days, v_amount, v_actor)
    returning id into v_fine_id;
  end if;

  if not exists (
    select 1 from public.loan_items where loan_id = v_loan.id and status = 'vigente'
  ) then
    update public.loans
    set status = 'devuelto'
    where id = v_loan.id;
  end if;

  insert into public.movement_log(operation, actor_id, entity_type, entity_id, previous_state, new_state, metadata)
  values (
    'Devolución registrada',
    v_actor,
    'loan_item',
    p_loan_item_id,
    'vigente',
    'devuelto',
    jsonb_build_object('condition', p_condition, 'days_late', v_days, 'fine_id', v_fine_id)
  );
end;
$$;

revoke all on function public.create_loan(uuid, uuid[], timestamptz) from public, anon;
grant execute on function public.create_loan(uuid, uuid[], timestamptz) to authenticated;
revoke all on function public.attend_reservation_with_loan(uuid, uuid, timestamptz) from public, anon;
grant execute on function public.attend_reservation_with_loan(uuid, uuid, timestamptz) to authenticated;
revoke all on function public.return_loan_item(uuid, text) from public, anon;
grant execute on function public.return_loan_item(uuid, text) to authenticated;
