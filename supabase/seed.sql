-- Datos de demostración claramente identificados. No contiene cuentas reales ni contraseñas.
insert into public.books(title,author,isbn,category,publisher,publication_year,is_demo)
values
  ('Introducción a los Sistemas de Información','Kenneth C. Laudon','9780134230001','Informática','Pearson',2023,true),
  ('Sistemas Operativos Modernos','Andrew S. Tanenbaum','9780133591620','Informática','Pearson',2024,true),
  ('Bases de Datos','Ramez Elmasri','9780134801987','Informática','Pearson',2022,true),
  ('Cálculo de una Variable','James Stewart','9786075265412','Matemáticas','Cengage',2022,true),
  ('Fundamentos de Ingeniería de Software','Ian Sommerville','9786073225670','Ingeniería','Pearson',2021,true)
on conflict do nothing;

insert into public.copies(book_id,inventory_code,status,is_demo)
select b.id, 'DEMO-' || left(b.id::text, 8) || '-' || copy_number, 'disponible', true
from public.books b
cross join generate_series(1,3) as demo_copies(copy_number)
where b.is_demo
on conflict (inventory_code) do nothing;