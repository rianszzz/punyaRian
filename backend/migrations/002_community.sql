set search_path to breathsafe;

create table basecamp (
  id uuid primary key default gen_random_uuid(),
  name text not null check (name <> ''),
  invite_code text not null unique,
  coordinator_id text not null references "user" (id) on delete cascade,
  created_at timestamptz not null default now()
);

create table membership (
  basecamp_id uuid not null references basecamp (id) on delete cascade,
  user_id text not null references "user" (id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (basecamp_id, user_id)
);

-- No user_id here on purpose: contributor_tag = HMAC-SHA256(CONTRIB_SECRET, userId || ':' || day).
create table contribution (
  id bigint generated always as identity primary key,
  basecamp_id uuid not null references basecamp (id) on delete cascade,
  day date not null, -- WIB calendar date
  hour smallint not null check (hour between 0 and 23), -- WIB
  -- "lat,lon" with exactly 2 decimals (about 1 km), so finer positions cannot be stored.
  area_cell text not null check (area_cell ~ '^-?[0-9]{1,2}\.[0-9]{2},-?[0-9]{1,3}\.[0-9]{2}$'),
  band text not null check (band in ('green', 'yellow', 'red')),
  contributor_tag text not null,
  created_at timestamptz not null default now(),
  unique (basecamp_id, day, hour, area_cell, contributor_tag)
);

create index membership_user_id_idx on membership (user_id);
create index contribution_basecamp_id_day_idx on contribution (basecamp_id, day);
create index contribution_day_contributor_tag_idx on contribution (day, contributor_tag);

alter table basecamp enable row level security;
alter table membership enable row level security;
alter table contribution enable row level security;
