-- What the creator's Mind should know. It's written here first, so nothing is lost while the Mind is
-- asleep, out of cognition or out of reach.
create table mind_note (
  -- Such as rule:<id> or pattern:<id>. The Mind files it under the same tag.
  key     text primary key,
  text    text not null,
  -- True when the Mind has to let go of it. The row disappears once it says it has.
  forget  boolean not null default false,
  -- Goes up with every change, so a late yes can't confirm something newer.
  version integer not null default 1,
  -- When it was last sent. Never sent means the Mind can't know it.
  sent_at timestamptz,
  told_at timestamptz,
  at      timestamptz not null default now()
);
create index mind_note_waiting on mind_note (at) where told_at is null;

-- Who decided what, and why.
create table decision (
  video_id text not null references video on delete cascade,
  who      text not null,
  key      text not null,
  asked    text not null,
  answered text not null,
  why      text not null,
  steps    text[] not null default '{}',
  model    text not null,
  input    bigint not null default 0,
  output   bigint not null default 0,
  at       timestamptz not null default now(),
  primary key (video_id, who, key)
);

create index moment_words on moment using gin (to_tsvector('simple', title || ' ' || said));

alter table rule drop column memory_id;
alter table pattern drop column memory_id;
