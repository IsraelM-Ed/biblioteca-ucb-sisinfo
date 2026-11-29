drop function if exists public.create_loan(uuid, uuid[], date);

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
  values (p_user_id, v_librarian, current_date, p_due_at::date, p_due_at, 'vigente')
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

revoke all on function public.create_loan(uuid, uuid[], timestamptz) from public, anon;
grant execute on function public.create_loan(uuid, uuid[], timestamptz) to authenticated;
