-- Run this in Supabase SQL Editor after creating a real auth user.
-- Replace the email below with the account you want to make admin.

insert into public.user_profiles (id, display_name, role, created_at, updated_at)
select
	id,
	coalesce(raw_user_meta_data->>'display_name', split_part(email, '@', 1)),
	'admin',
	now(),
	now()
from auth.users
where email = 'admin@example.com'
on conflict (id) do update
set
	display_name = excluded.display_name,
	role = 'admin',
	updated_at = now();

-- Optional helper view of all admin users
-- select u.email, p.display_name, p.role
-- from auth.users u
-- join public.user_profiles p on p.id = u.id
-- where p.role = 'admin';