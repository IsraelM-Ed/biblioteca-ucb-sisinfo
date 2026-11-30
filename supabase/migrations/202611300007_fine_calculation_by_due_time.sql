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

  if v_loan.due_at is not null then
    v_days := greatest(
      ceil(extract(epoch from (now() - v_loan.due_at)) / 86400)::integer,
      0
    );
  else
    v_days := greatest((now() at time zone 'America/La_Paz')::date - v_loan.due_date, 0);
  end if;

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

revoke all on function public.return_loan_item(uuid, text) from public, anon;
grant execute on function public.return_loan_item(uuid, text) to authenticated;
