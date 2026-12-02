-- Yellow Bus: an optional IP address for tools with no web login page.
alter table public.yellow_bus_items add column if not exists ip_address text;
