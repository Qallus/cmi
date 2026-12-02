-- Yellow Bus: when each tool renews (shown on its calendar). Optional.
alter table public.yellow_bus_items add column if not exists renews_on date;
