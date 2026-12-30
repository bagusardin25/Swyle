-- Everything the team knows about a video and what came of it.

create table video (
  id          text primary key,
  title       text not null default '',
  source_name text not null,
  path        text not null,
  note        text not null default '',
  duration    double precision not null default 0,
  sound       boolean not null default true,
  -- received, heard, mapped, planned, ready. Work picks up again from here after a failure.
  stage       text not null default 'received',
  working     boolean not null default false,
  problem     text,
  idea        text not null default '',
  promise     text not null default '',
  words       jsonb not null default '[]',
  scenes      jsonb not null default '[]',
  plan        jsonb,
  created_at  timestamptz not null default now()
);

create table moment (
  video_id   text not null references video on delete cascade,
  id         text not null,
  position   integer not null,
  title      text not null,
  kind       text not null,
  starts     double precision not null,
  ends       double precision not null,
  first_line integer not null,
  last_line  integer not null,
  said       text not null,
  shows      text not null default '',
  needs      text[] not null default '{}',
  focus      double precision not null default 0.5,
  used       boolean not null default false,
  why        text not null default '',
  primary key (video_id, id)
);

create table piece (
  id         text primary key,
  -- Empty for older work the creator brought with them.
  video_id   text references video on delete cascade,
  position   integer not null default 0,
  platform   text not null,
  job        text not null,
  title      text not null,
  body       jsonb not null,
  -- Everything a reader sees or hears, so rules can be tried on old work quickly.
  words      text not null,
  review     text not null default 'waiting',
  strikes    text[] not null default '{}',
  version    integer not null default 1,
  approved_at timestamptz,
  posted     boolean not null default false,
  -- False while it's still being written, so a restart starts it over.
  finished   boolean not null default false,
  updated_at timestamptz not null default now()
);
create index piece_by_video on piece (video_id, position);
create index piece_approved on piece (platform) where review <> 'waiting';
create index piece_words on piece using gin (to_tsvector('simple', words));

-- Each time the stranger looked at a piece, and what was done about it.
create table stranger_read (
  piece_id text not null references piece on delete cascade,
  version  integer not null,
  read     jsonb not null,
  cuts     jsonb,
  at       timestamptz not null default now(),
  primary key (piece_id, version)
);

-- Statements of fact and the line that backs them. Unsupported ones never reach the creator.
create table claim (
  id       bigint generated always as identity primary key,
  piece_id text not null references piece on delete cascade,
  text     text not null,
  line     integer,
  starts   double precision,
  held     boolean not null,
  repair   text not null default ''
);

create table team_event (
  id        bigint generated always as identity primary key,
  video_id  text not null references video on delete cascade,
  at        double precision not null,
  event     jsonb not null
);
create index team_event_by_video on team_event (video_id, id);

create table correction (
  id       bigint generated always as identity primary key,
  piece_id text references piece on delete set null,
  said     text not null,
  change   jsonb,
  rule_id  text,
  at       timestamptz not null default now()
);

create table rule (
  id        text primary key,
  text      text not null,
  -- Null means everywhere.
  scope     text[],
  change    jsonb,
  origin    text not null,
  uses      integer not null default 0,
  state     text not null default 'candidate',
  memory_id text,
  at        timestamptz not null default now()
);

create table trait (
  id      text primary key,
  trait   text not null,
  detail  text not null,
  quote   text not null,
  origin  text not null,
  crossed boolean not null default false
);

create table account (
  id       text primary key,
  platform text not null,
  handle   text not null default '',
  goal     text not null default '',
  learn    boolean not null default false,
  send     boolean not null default false,
  state    text not null default 'available',
  audience text not null default ''
);

create table pattern (
  id         text primary key,
  account_id text not null references account on delete cascade,
  text       text not null,
  status     text not null,
  evidence   text not null,
  held       integer not null default 0,
  broke      integer not null default 0,
  memory_id  text
);

create table result (
  piece_id   text not null,
  account_id text not null references account on delete cascade,
  title      text not null,
  outcome    jsonb not null,
  at         timestamptz not null default now(),
  primary key (piece_id, account_id)
);
