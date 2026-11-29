alter table public.profiles enable row level security;
alter table public.settings enable row level security;
alter table public.books enable row level security;
alter table public.copies enable row level security;
alter table public.reservations enable row level security;
alter table public.loans enable row level security;
alter table public.loan_items enable row level security;
alter table public.fines enable row level security;
alter table public.movement_log enable row level security;

grant usage on schema public to anon, authenticated;
grant select on public.books, public.copies to anon, authenticated;
grant all privileges on all tables in schema public to authenticated;

create policy "public catalog" on public.books for select using (true);
create policy "public copies" on public.copies for select using (true);

create policy "librarians manage books" on public.books for all using (public.is_librarian()) with check (public.is_librarian());
create policy "librarians manage copies" on public.copies for all using (public.is_librarian()) with check (public.is_librarian());

create policy "own profile" on public.profiles for select using (id=auth.uid() or public.is_librarian());
create policy "librarians update profiles" on public.profiles for update using (public.is_librarian()) with check (public.is_librarian());

create policy "librarians settings" on public.settings for all using (public.is_librarian()) with check (public.is_librarian());

create policy "own reservations" on public.reservations for select using (user_id=auth.uid() or public.is_librarian());
create policy "student cancel own reservation" on public.reservations for update
  using (user_id=auth.uid() and status='activa')
  with check (user_id=auth.uid() and status='cancelada');
create policy "librarians reservations" on public.reservations for all using (public.is_librarian()) with check (public.is_librarian());

create policy "own loans" on public.loans for select using (user_id=auth.uid() or public.is_librarian());
create policy "librarians loans" on public.loans for all using (public.is_librarian()) with check (public.is_librarian());

create policy "own loan items" on public.loan_items for select using (
  exists(select 1 from public.loans l where l.id=loan_id and l.user_id=auth.uid()) or public.is_librarian()
);
create policy "librarians loan items" on public.loan_items for all using (public.is_librarian()) with check (public.is_librarian());

create policy "own fines" on public.fines for select using (user_id=auth.uid() or public.is_librarian());
create policy "librarians fines" on public.fines for all using (public.is_librarian()) with check (public.is_librarian());

create policy "own movement log" on public.movement_log for select using (actor_id=auth.uid() or public.is_librarian());
create policy "librarians movement log" on public.movement_log for all using (public.is_librarian()) with check (public.is_librarian());

create or replace function public.create_reservation(p_book_id uuid)
returns uuid language plpgsql security definer set search_path=public as $$
declare v_user uuid:=auth.uid(); v_profile public.profiles%rowtype; v_reservation uuid;
begin
  if v_user is null then
    raise exception 'Debes iniciar sesión';
  end if;
  select * into v_profile from public.profiles where id=v_user;
  if v_profile.role <> 'student' or not v_profile.enabled then
    raise exception 'El usuario no está habilitado para reservar';
  end if;
  if exists(select 1 from public.reservations where user_id=v_user and book_id=p_book_id and status='activa')
  then
    raise exception 'Ya tienes una reserva activa para este libro';
  end if;
  insert into public.reservations(user_id,book_id,expires_at)
  values(v_user,p_book_id,now()+interval '7 days') returning id into v_reservation;
  insert into public.movement_log(operation,actor_id,entity_type,entity_id,new_state)
  values('Reserva creada',v_user,'reservation',v_reservation,'activa');
  return v_reservation;
end $$;
revoke all on function public.create_reservation(uuid) from public, anon;
grant execute on function public.create_reservation(uuid) to authenticated;

create or replace function public.create_loan(p_user_id uuid,p_copy_ids uuid[],p_due_date date default null)
returns uuid language plpgsql security definer set search_path=public as $$
declare v_librarian uuid:=auth.uid(); v_profile public.profiles%rowtype; v_copy public.copies%rowtype;
v_loan uuid; v_due date; v_period integer; v_first_reservation uuid; v_copy_id uuid;
begin
  if not public.is_librarian() then
    raise exception 'Solo el bibliotecario puede registrar préstamos';
  end if;
  select * into v_profile from public.profiles where id=p_user_id;
  if v_profile.id is null then
    raise exception 'El estudiante no existe';
  end if;
  if not v_profile.enabled then
    raise exception 'El estudiante está inhabilitado';
  end if;
  if exists(select 1 from public.fines where user_id=p_user_id and status='pendiente')
  then
    raise exception 'El estudiante tiene multas pendientes';
  end if;
  if p_copy_ids is null or coalesce(array_length(p_copy_ids,1),0)=0
  then
    raise exception 'Selecciona al menos un ejemplar';
  end if;
  select (value)::integer into v_period from public.settings where key='loan_period_days';
  v_due:=coalesce(p_due_date,current_date+coalesce(v_period,14));
  if v_due < current_date then
    raise exception 'La fecha de vencimiento no puede ser anterior a hoy';
  end if;
  insert into public.loans(user_id,librarian_id,due_date,status)
  values(p_user_id,v_librarian,v_due,'vigente') returning id into v_loan;
  foreach v_copy_id in array p_copy_ids loop
    select * into v_copy from public.copies where id=v_copy_id for update;
    if v_copy.id is null then
      raise exception 'Ejemplar no encontrado';
    end if;
    if v_copy.status <> 'disponible' then
      raise exception 'El ejemplar % no está disponible',v_copy.inventory_code;
    end if;
    select r.id into v_first_reservation
      from public.reservations r
      where r.book_id=v_copy.book_id and r.status='activa'
      order by r.created_at limit 1;
    if v_first_reservation is not null and not exists(
      select 1 from public.reservations where id=v_first_reservation and user_id=p_user_id
    ) then
      raise exception 'El ejemplar % tiene una reserva prioritaria de otro estudiante',v_copy.inventory_code;
    end if;
    insert into public.loan_items(loan_id,copy_id) values(v_loan,v_copy.id);
    update public.copies set status='prestado' where id=v_copy.id;
  end loop;
  insert into public.movement_log(operation,actor_id,entity_type,entity_id,new_state)
  values('Préstamo registrado',v_librarian,'loan',v_loan,'vigente');
  return v_loan;
exception when others then
  raise;
end $$;
revoke all on function public.create_loan(uuid,uuid[],date) from public, anon;
grant execute on function public.create_loan(uuid,uuid[],date) to authenticated;

create or replace function public.return_loan_item(p_loan_item_id uuid,p_condition text)
returns void language plpgsql security definer set search_path=public as $$
declare v_actor uuid:=auth.uid(); v_item public.loan_items%rowtype; v_loan public.loans%rowtype;
v_days integer; v_amount numeric; v_fine_id uuid; v_fine_per_day numeric;
begin
  if not public.is_librarian() then
    raise exception 'Solo el bibliotecario puede registrar devoluciones';
  end if;
  if p_condition not in ('Bueno','Dañado') then
    raise exception 'Constancia de estado física inválida';
  end if;
  select * into v_item from public.loan_items where id=p_loan_item_id for update;
  if v_item.id is null then
    raise exception 'No existe el detalle del préstamo';
  end if;
  if v_item.status='devuelto' then
    raise exception 'El ejemplar ya fue devuelto';
  end if;
  select * into v_loan from public.loans where id=v_item.loan_id for update;
  v_days:=greatest(current_date-v_loan.due_date,0);
  update public.loan_items set status='devuelto',returned_at=now(),physical_condition=p_condition where id=p_loan_item_id;
  update public.copies set status=case when p_condition='Dañado' then 'mantenimiento' else 'disponible' end where id=v_item.copy_id;
  if v_days>0 then
    select (value)::numeric into v_fine_per_day from public.settings where key='fine_per_day';
    v_amount=v_days*coalesce(v_fine_per_day,5);
    insert into public.fines(user_id,loan_id,loan_item_id,days_late,amount,librarian_id)
    values(v_loan.user_id,v_loan.id,p_loan_item_id,v_days,v_amount,v_actor) returning id into v_fine_id;
  end if;
  if not exists(select 1 from public.loan_items where loan_id=v_loan.id and status='vigente') then
    update public.loans set status='devuelto' where id=v_loan.id;
  end if;
  insert into public.movement_log(operation,actor_id,entity_type,entity_id,previous_state,new_state,metadata)
  values('Devolución registrada',v_actor,'loan_item',p_loan_item_id,'vigente','devuelto',
         jsonb_build_object('condition',p_condition,'days_late',v_days,'fine_id',v_fine_id));
end $$;
revoke all on function public.return_loan_item(uuid,text) from public, anon;
grant execute on function public.return_loan_item(uuid,text) to authenticated;

create or replace function public.manage_reservation(p_reservation_id uuid,p_status text)
returns void language plpgsql security definer set search_path=public as $$
declare v_actor uuid:=auth.uid(); v_previous text; v_row public.reservations%rowtype;
begin
  if not public.is_librarian() then
    raise exception 'Solo el bibliotecario puede gestionar reservas';
  end if;
  if p_status not in ('atendida','cancelada','expirada') then
    raise exception 'Estado de reserva inválido';
  end if;
  select * into v_row from public.reservations where id=p_reservation_id for update;
  if v_row.id is null then
    raise exception 'Reserva no encontrada';
  end if;
  v_previous:=v_row.status;
  update public.reservations set status=p_status,attended_at=case when p_status='atendida' then now() else attended_at end
  where id=p_reservation_id;
  insert into public.movement_log(operation,actor_id,entity_type,entity_id,previous_state,new_state)
  values('Reserva gestionada',v_actor,'reservation',p_reservation_id,v_previous,p_status);
end $$;
revoke all on function public.manage_reservation(uuid,text) from public, anon;
grant execute on function public.manage_reservation(uuid,text) to authenticated;

create or replace function public.regularize_fine(p_fine_id uuid,p_receipt text)
returns void language plpgsql security definer set search_path=public as $$
declare v_actor uuid:=auth.uid(); v_fine public.fines%rowtype;
begin
  if not public.is_librarian() then
    raise exception 'Solo el bibliotecario puede acreditar multas';
  end if;
  if p_receipt is null or btrim(p_receipt)='' then
    raise exception 'La constancia no puede estar vacía';
  end if;
  select * into v_fine from public.fines where id=p_fine_id for update;
  if v_fine.id is null then
    raise exception 'Multa no encontrada';
  end if;
  if v_fine.status='saldada' then
    raise exception 'La multa ya está saldada';
  end if;
  update public.fines set status='saldada',regularized_at=now(),librarian_id=v_actor,receipt=btrim(p_receipt)
  where id=p_fine_id;
  insert into public.movement_log(operation,actor_id,entity_type,entity_id,previous_state,new_state,metadata)
  values('Multa acreditada',v_actor,'fine',p_fine_id,'pendiente','saldada',jsonb_build_object('receipt',btrim(p_receipt)));
end $$;
revoke all on function public.regularize_fine(uuid,text) from public, anon;
grant execute on function public.regularize_fine(uuid,text) to authenticated;
