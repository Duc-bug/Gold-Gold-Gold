-- GoldSA Supabase Schema (Full 7 Tables + RLS + Auto Profile Trigger)
-- Paste toàn bộ file này vào Supabase SQL Editor và bấm Run.

-- =====================================================================
-- 1. GOLD & SILVER PRICES (Public market data)
-- =====================================================================
create table if not exists public.gold_prices (
    id bigserial primary key,
    code text,
    brand text not null,
    buy_price numeric(14,2) not null default 0,
    sell_price numeric(14,2) not null default 0,
    change_buy numeric(14,2) not null default 0,
    change_sell numeric(14,2) not null default 0,
    metal_type text not null default 'gold' check (metal_type in ('gold', 'silver')),
    region text not null default 'vietnam' check (region in ('vietnam', 'global')),
    currency text not null default 'VND',
    updated_at timestamptz not null default now()
);

alter table public.gold_prices
    add column if not exists code text,
    add column if not exists change_buy numeric(14,2) default 0,
    add column if not exists change_sell numeric(14,2) default 0,
    add column if not exists metal_type text default 'gold',
    add column if not exists region text default 'vietnam',
    add column if not exists currency text default 'VND',
    add column if not exists updated_at timestamptz default now();

create index if not exists idx_gold_prices_updated_at on public.gold_prices(updated_at desc);
create index if not exists idx_gold_prices_brand_time on public.gold_prices(brand, updated_at desc);
create index if not exists idx_gold_prices_metal_region on public.gold_prices(metal_type, region);

-- =====================================================================
-- 2. USER PROFILES
-- =====================================================================
create table if not exists public.user_profiles (
    id uuid primary key references auth.users(id) on delete cascade,
    display_name text,
    avatar_url text,
    role text not null default 'user',
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create index if not exists idx_user_profiles_role on public.user_profiles(role);

-- Tự động tạo profile khi có user đăng ký mới
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
    insert into public.user_profiles (id, display_name, role)
    values (
        new.id,
        coalesce(new.raw_user_meta_data->>'display_name', split_part(new.email, '@', 1)),
        'user'
    )
    on conflict (id) do nothing;
    return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
    after insert on auth.users
    for each row execute procedure public.handle_new_user();

-- =====================================================================
-- 3. USER ALERTS
-- =====================================================================
create table if not exists public.user_alerts (
    id bigserial primary key,
    user_id uuid not null references auth.users(id) on delete cascade,
    email text not null,
    brand text not null default 'SJC 9999',
    metal_type text not null default 'gold',
    target_price numeric(14,2) not null,
    region text not null default 'vietnam',
    notify_email boolean not null default true,
    notify_browser boolean not null default false,
    is_triggered boolean not null default false,
    created_at timestamptz not null default now(),
    triggered_at timestamptz
);

alter table public.user_alerts
    add column if not exists brand text default 'SJC 9999',
    add column if not exists metal_type text default 'gold';

create index if not exists idx_user_alerts_user_id on public.user_alerts(user_id);
create index if not exists idx_user_alerts_is_triggered on public.user_alerts(is_triggered);

-- =====================================================================
-- 4. ALERT HISTORY
-- =====================================================================
create table if not exists public.alert_history (
    id bigserial primary key,
    user_id uuid not null references auth.users(id) on delete cascade,
    alert_id bigint references public.user_alerts(id) on delete set null,
    brand text not null,
    target_price numeric(14,2) not null,
    actual_price numeric(14,2) not null,
    triggered_at timestamptz not null default now()
);

create index if not exists idx_alert_history_user_time on public.alert_history(user_id, triggered_at desc);

-- =====================================================================
-- 5. USER PORTFOLIO
-- =====================================================================
create table if not exists public.user_portfolio (
    id bigserial primary key,
    user_id uuid not null references auth.users(id) on delete cascade,
    brand text not null,
    quantity numeric(12,4) not null check (quantity > 0),
    purchase_price numeric(14,2) not null check (purchase_price >= 0),
    purchase_date date not null default current_date,
    notes text,
    created_at timestamptz not null default now()
);

create index if not exists idx_user_portfolio_user on public.user_portfolio(user_id, purchase_date desc);

-- =====================================================================
-- 6. USER WATCHLIST
-- =====================================================================
create table if not exists public.user_watchlist (
    id bigserial primary key,
    user_id uuid not null references auth.users(id) on delete cascade,
    brand text not null,
    created_at timestamptz not null default now(),
    unique (user_id, brand)
);

create index if not exists idx_user_watchlist_user on public.user_watchlist(user_id);

-- =====================================================================
-- 7. USER PREFERENCES (Settings)
-- =====================================================================
create table if not exists public.user_preferences (
    user_id uuid primary key references auth.users(id) on delete cascade,
    theme text not null default 'dark',
    currency text not null default 'VND',
    email_notifications boolean not null default true,
    push_notifications boolean not null default true,
    alert_sound boolean not null default true,
    updated_at timestamptz not null default now()
);

-- =====================================================================
-- 8. ROW LEVEL SECURITY (RLS)
-- =====================================================================
alter table public.gold_prices enable row level security;
alter table public.user_profiles enable row level security;
alter table public.user_alerts enable row level security;
alter table public.alert_history enable row level security;
alter table public.user_portfolio enable row level security;
alter table public.user_watchlist enable row level security;
alter table public.user_preferences enable row level security;

-- gold_prices: ai cũng đọc được; chỉ service_role được ghi (tránh client tự bơm giá giả)
drop policy if exists "Public read gold_prices" on public.gold_prices;
create policy "Public read gold_prices"
    on public.gold_prices for select using (true);

drop policy if exists "Authenticated insert gold_prices" on public.gold_prices;
drop policy if exists "Service role insert gold_prices" on public.gold_prices;
create policy "Service role insert gold_prices"
    on public.gold_prices for insert
    with check (auth.role() = 'service_role');

-- user_profiles
drop policy if exists "Users read own profile" on public.user_profiles;
create policy "Users read own profile"
    on public.user_profiles for select using (auth.uid() = id);

drop policy if exists "Users update own profile" on public.user_profiles;
create policy "Users update own profile"
    on public.user_profiles for update using (auth.uid() = id);

-- user_alerts
drop policy if exists "Users manage own alerts" on public.user_alerts;
create policy "Users manage own alerts"
    on public.user_alerts for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- alert_history
drop policy if exists "Users read own alert_history" on public.alert_history;
create policy "Users read own alert_history"
    on public.alert_history for select using (auth.uid() = user_id);

-- user_portfolio
drop policy if exists "Users manage own portfolio" on public.user_portfolio;
create policy "Users manage own portfolio"
    on public.user_portfolio for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- user_watchlist
drop policy if exists "Users manage own watchlist" on public.user_watchlist;
create policy "Users manage own watchlist"
    on public.user_watchlist for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- user_preferences
drop policy if exists "Users manage own preferences" on public.user_preferences;
create policy "Users manage own preferences"
    on public.user_preferences for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- =====================================================================
-- 9. REALTIME PUBLICATION
-- =====================================================================
do $$
begin
    if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
        if not exists (
            select 1
            from pg_publication_tables
            where pubname = 'supabase_realtime'
              and schemaname = 'public'
              and tablename = 'gold_prices'
        ) then
            alter publication supabase_realtime add table public.gold_prices;
        end if;
    end if;
end $$;
