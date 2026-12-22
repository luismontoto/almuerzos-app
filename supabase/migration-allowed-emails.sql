-- Tabla de emails permitidos
create table if not exists allowed_emails (
  email text primary key,
  added_at timestamptz default now(),
  added_by uuid references auth.users
);

-- Solo el admin puede gestionar la lista
create policy "admin lee emails permitidos" on allowed_emails for select
  to authenticated
  using (auth.jwt()->>'email' = 'luisirk.montoto@gmail.com');

create policy "admin inserta emails permitidos" on allowed_emails for insert
  to authenticated
  with check (auth.jwt()->>'email' = 'luisirk.montoto@gmail.com');

create policy "admin borra emails permitidos" on allowed_emails for delete
  to authenticated
  using (auth.jwt()->>'email' = 'luisirk.montoto@gmail.com');

-- Habilitar RLS
alter table allowed_emails enable row level security;
