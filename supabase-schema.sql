create table if not exists public.appointments (
  id uuid primary key default gen_random_uuid(),
  customer_name text not null,
  customer_email text not null,
  service text not null,
  barber text not null check (barber in ('Mohamed', 'Youssef')),
  appointment_date date not null,
  appointment_time time not null,
  created_at timestamptz not null default now(),
  unique (barber, appointment_date, appointment_time)
);

alter table public.appointments enable row level security;
revoke all on public.appointments from anon, authenticated;

create table if not exists public.monthly_usage (
  period text primary key,
  bookings integer not null default 0,
  email_requests integer not null default 0
);

alter table public.monthly_usage enable row level security;
revoke all on public.monthly_usage from anon, authenticated;

create or replace function public.get_booking_status()
returns table (
  bookings integer,
  email_requests integer,
  fully_booked boolean
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  current_period text := to_char(current_date, 'YYYY-MM');
  usage public.monthly_usage%rowtype;
begin
  select * into usage from public.monthly_usage where period = current_period;
  if not found then
    bookings := 0;
    email_requests := 0;
  else
    bookings := usage.bookings;
    email_requests := usage.email_requests;
  end if;

  fully_booked := bookings >= 200 or email_requests >= 199;
  return next;
end;
$$;

create or replace function public.increment_email_requests(p_count integer)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  current_period text := to_char(current_date, 'YYYY-MM');
  current_count integer;
begin
  if p_count is null or p_count < 1 then
    return false;
  end if;

  insert into public.monthly_usage (period, email_requests)
  values (current_period, 0)
  on conflict (period) do nothing;

  select email_requests into current_count
  from public.monthly_usage
  where period = current_period
  for update;

  if current_count + p_count > 200 then
    return false;
  end if;

  update public.monthly_usage
  set email_requests = email_requests + p_count
  where period = current_period;
  return true;
end;
$$;

create or replace function public.get_booked_slots(p_date date, p_barber text)
returns table (appointment_time text)
language sql
stable
security definer
set search_path = public
as $$
  select to_char(a.appointment_time, 'HH24:MI')
  from public.appointments a
  where a.appointment_date = p_date
    and a.barber = p_barber
  order by a.appointment_time
$$;

create or replace function public.reserve_appointment(
  p_name text,
  p_email text,
  p_service text,
  p_barber text,
  p_date date,
  p_time time
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  current_period text := to_char(current_date, 'YYYY-MM');
  current_bookings integer := 0;
  current_email_requests integer := 0;
begin
  if p_name is null or length(trim(p_name)) = 0
    or p_email is null or length(trim(p_email)) = 0
    or p_service is null
    or p_barber not in ('Mohamed', 'Youssef') then
    raise exception 'Ongeldige afspraakgegevens';
  end if;

  if p_date < current_date
    or p_date > (current_date + interval '1 month')::date
    or extract(dow from p_date) = 0 then
    raise exception 'Deze datum kan niet worden geboekt';
  end if;

  if p_time not in (
    '10:00', '10:30', '11:00', '11:30', '12:00', '12:30',
    '13:00', '13:30', '14:00', '14:30', '15:00', '15:30',
    '16:00', '16:30', '17:00', '17:30', '18:00', '18:30',
    '19:00', '19:30', '20:00'
  ) then
    raise exception 'Ongeldig tijdstip';
  end if;

  if (extract(dow from p_date) = 5 and p_time > '20:00')
    or (extract(dow from p_date) <> 5 and p_time > '18:00') then
    raise exception 'Dit tijdstip valt buiten de openingstijden';
  end if;

  insert into public.monthly_usage (period)
  values (current_period)
  on conflict (period) do nothing;

  select bookings, email_requests
  into current_bookings, current_email_requests
  from public.monthly_usage
  where period = current_period;

  if current_bookings >= 200 or current_email_requests >= 199 then
    raise exception 'De online planning is volgeboekt';
  end if;

  insert into public.appointments (
    customer_name,
    customer_email,
    service,
    barber,
    appointment_date,
    appointment_time
  )
  values (
    trim(p_name),
    trim(p_email),
    p_service,
    p_barber,
    p_date,
    p_time
  );
  update public.monthly_usage
  set bookings = bookings + 1
  where period = current_period;
  return true;
exception
  when unique_violation then
    return false;
end;
$$;

revoke all on function public.get_booked_slots(date, text) from public;
grant execute on function public.get_booked_slots(date, text) to anon, authenticated;
revoke all on function public.reserve_appointment(text, text, text, text, date, time) from public;
grant execute on function public.reserve_appointment(text, text, text, text, date, time) to anon, authenticated;
revoke all on function public.get_booking_status() from public;
grant execute on function public.get_booking_status() to anon, authenticated;
revoke all on function public.increment_email_requests(integer) from public;
grant execute on function public.increment_email_requests(integer) to anon, authenticated;
