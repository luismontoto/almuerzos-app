-- ═══════════════════════════════════════════════════════
-- ALMUERZOS - Schema completo
-- ═══════════════════════════════════════════════════════

-- ── Perfiles de usuario ───────────────────────────────
create table profiles (
  id uuid primary key references auth.users on delete cascade,
  display_name text not null
);

-- ── Rúbrica de valoración ─────────────────────────────
create table criteria (
  id serial primary key,
  name text not null,
  description text,
  position int default 0,
  weight numeric(3,2) default 0.15,
  required boolean default true
);

-- ── Almuerzos ─────────────────────────────────────────
create table lunches (
  id uuid primary key default gen_random_uuid(),
  host_id uuid not null references profiles,
  held_on date not null,
  title text,
  menu text,
  photo_url text,
  created_at timestamptz default now()
);

-- ── Valoraciones ──────────────────────────────────────
create table ratings (
  lunch_id uuid references lunches on delete cascade,
  user_id uuid references profiles,
  criterion_id int references criteria,
  score smallint check (score between 1 and 5),
  comment text,
  primary key (lunch_id, user_id, criterion_id)
);

-- ── Lista blanca de emails autorizados ────────────────
create table allowed_emails (
  email text primary key,
  added_at timestamptz default now(),
  added_by uuid references auth.users
);

-- ── Vista de almuerzos con puntuaciones ponderadas ────
create view lunch_scores with (security_invoker = true) as
select l.id, l.title, l.held_on, l.host_id, l.menu, l.photo_url,
       p.display_name as host_name,
       round(sum(r.score * c.weight) / nullif(sum(c.weight), 0), 2) as avg_score,
       count(distinct r.user_id) as voters
from lunches l
join profiles p on p.id = l.host_id
left join ratings r on r.lunch_id = l.id and r.score is not null
left join criteria c on c.id = r.criterion_id
group by l.id, p.display_name;

-- ═══════════════════════════════════════════════════════
-- Row Level Security
-- ═══════════════════════════════════════════════════════

alter table profiles enable row level security;
alter table criteria enable row level security;
alter table lunches  enable row level security;
alter table ratings  enable row level security;
alter table allowed_emails enable row level security;

-- ── Perfiles ──────────────────────────────────────────
create policy "leer perfiles" on profiles for select to authenticated using (true);
create policy "crear mi perfil" on profiles for insert to authenticated with check (id = auth.uid());
create policy "editar mi perfil" on profiles for update to authenticated using (id = auth.uid());

-- ── Rúbrica ───────────────────────────────────────────
create policy "leer rúbrica" on criteria for select to authenticated using (true);

-- ── Almuerzos ─────────────────────────────────────────
create policy "leer almuerzos" on lunches for select to authenticated using (true);
create policy "crear mis almuerzos" on lunches for insert to authenticated with check (host_id = auth.uid());
create policy "editar mis almuerzos" on lunches for update to authenticated using (host_id = auth.uid());
create policy "borrar mis almuerzos" on lunches for delete to authenticated using (host_id = auth.uid());
create policy "admin borra almuerzos" on lunches for delete to authenticated
  using (auth.jwt()->>'email' = 'luisirk.montoto@gmail.com');

-- ── Valoraciones ──────────────────────────────────────
create policy "leer valoraciones" on ratings for select to authenticated using (true);
create policy "valorar (no tu almuerzo)" on ratings for insert to authenticated
  with check (user_id = auth.uid()
    and not exists (select 1 from lunches l where l.id = lunch_id and l.host_id = auth.uid()));
create policy "editar mi valoración" on ratings for update to authenticated
  using (user_id = auth.uid() and not exists (
    select 1 from lunches l where l.id = lunch_id and l.host_id = auth.uid()))
  with check (user_id = auth.uid() and not exists (
    select 1 from lunches l where l.id = lunch_id and l.host_id = auth.uid()));

-- ── Emails autorizados ────────────────────────────────
create policy "leer emails permitidos" on allowed_emails for select
  to anon, authenticated using (true);
create policy "admin inserta emails permitidos" on allowed_emails for insert
  to authenticated with check (auth.jwt()->>'email' = 'luisirk.montoto@gmail.com');
create policy "admin borra emails permitidos" on allowed_emails for delete
  to authenticated using (auth.jwt()->>'email' = 'luisirk.montoto@gmail.com');

-- ═══════════════════════════════════════════════════════
-- Storage: fotos de almuerzos
-- ═══════════════════════════════════════════════════════

insert into storage.buckets (id, name, public) values ('lunch-photos', 'lunch-photos', true)
on conflict (id) do nothing;

create policy "ver fotos" on storage.objects for select
  to authenticated using (bucket_id = 'lunch-photos');
create policy "subir fotos" on storage.objects for insert
  to authenticated with check (bucket_id = 'lunch-photos');
create policy "editar fotos propias" on storage.objects for update
  to authenticated using (bucket_id = 'lunch-photos');
create policy "borrar fotos" on storage.objects for delete
  to authenticated using (bucket_id = 'lunch-photos');

-- ═══════════════════════════════════════════════════════
-- Auto-confirmar email al registrar usuario nuevo
-- ═══════════════════════════════════════════════════════

create or replace function public.auto_confirm_email()
returns trigger
language plpgsql
security definer
as $$
begin
  update auth.users set email_confirmed_at = now() where id = new.id;
  return new;
end;
$$;

drop trigger if exists on_user_created on auth.users;
create trigger on_user_created
  after insert on auth.users
  for each row
  execute function public.auto_confirm_email();

-- ═══════════════════════════════════════════════════════
-- Datos iniciales: rúbrica con pesos
-- ═══════════════════════════════════════════════════════

delete from criteria;
insert into criteria (name, description, position, weight, required) values
  ('La comida',        'Sabor y punto de cocción',               1, 0.40, true),
  ('La cantidad',      '¿Qué tal la cantidad?',                   2, 0.15, true),
  ('La presentación',  'Cómo llega al plato y a la mesa',        3, 0.15, true),
  ('El ambiente',      'Mesa, música, conversación',             4, 0.15, true),
  ('Postre y café',    'El cierre cuenta (opcional si no hubo)', 5, 0.15, false);
