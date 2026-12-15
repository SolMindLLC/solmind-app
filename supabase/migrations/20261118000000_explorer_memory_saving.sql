-- Memory, step 2: saving during ordinary replies, and the seven rules.
-- Memory rides on the ordinary reply's settlement: no separate AI request and
-- no public memory function. Every new table is private (row security on, no
-- policy, no API-role grant) and every new function is internal (no API role
-- may execute it). Nothing here adds a screen, and the conversation state sent
-- to the browser is unchanged.
begin;

-- ---------------------------------------------------------------------------
-- 1. Paul's decision of 2026-11-17 (D3): memory saved before an adults-only
-- stop is excluded too. The restricted rule is kept. The answer is still read
-- each time, never copied, so every record that rests on such a conversation
-- stops being usable, cited, linked, attached or bound at once.
-- ---------------------------------------------------------------------------
create or replace function ai.solmind_memory_conversation_usable_v1(p_conversation uuid)
returns boolean language sql stable set search_path='' as $$
  select exists(select 1 from ai.explorer_memory_conversation mc
    join ai.explorer_conversation_state st on st.conversation_id=mc.conversation_id
      and st.actor_user_account_id=mc.actor_user_account_id
    where mc.conversation_id=p_conversation and st.restricted_level is null
      and st.adult_reflection_stopped is false)
$$;

-- ---------------------------------------------------------------------------
-- 2. More kinds of dated history on a point. 'not_important' is "that is not
-- that important": the point stays usable, its highlight is cleared in what is
-- supplied, and it is not non-use. 'importance_agreed' is the Explorer's yes
-- to keeping emotional weight. The three 'reading_' kinds are the Explorer's
-- answer to a reading the Virtual Guide asked about. Each of these rests on
-- the Explorer's own message; only a dated note may rest on a reply.
-- ---------------------------------------------------------------------------
alter table ai.explorer_memory_point_event drop constraint explorer_memory_point_event_event_kind_check;
alter table ai.explorer_memory_point_event add constraint explorer_memory_point_event_event_kind_check
  check (event_kind in ('retired','dated_note','not_important','importance_agreed',
    'reading_agreed','reading_put_differently','reading_declined'));

-- Is the point marked "not that important" now? The later of the Explorer's
-- "not that important" and the Explorer's agreed emotional weight decides.
create function ai.solmind_memory_point_not_important_v1(p_point uuid)
returns boolean language sql stable set search_path='' as $$
  select coalesce((select e.event_kind='not_important' from ai.explorer_memory_point_event e
    where e.point_id=p_point and e.event_kind in ('not_important','importance_agreed')
    order by e.recorded_at desc,e.event_id desc limit 1),false)
$$;

-- ---------------------------------------------------------------------------
-- 3. One private record per conversation for what is not a point event: "not
-- now", "don't use that" (non-use, about one piece of material or a whole
-- topic), an unclear "don't use that" that still waits for its clarification,
-- "stop asking me things like that" (which lasts for the conversation),
-- a hold on a note named by a "don't use that" that could not be recorded,
-- a stop that names no note and could not be recorded, kept to be tried again (an outstanding request),
-- the memory questions the Virtual Guide asked, and the Explorer's answers.
-- Rows are only ever added. A stop keeps one fixed number in its conversation
-- (the reference s<number>). Lifting a stop (an accepted yes to "remember
-- again") and settling a pending clarification are new rows that point at the
-- stop; nothing is updated or deleted.
-- ---------------------------------------------------------------------------

-- A recognition label: checked like a Compass label, at most 80 characters as
-- the screen counts them.
create function ai.solmind_memory_label_valid_v1(p_label text)
returns boolean language sql immutable set search_path='' as $$
  select ai.solmind_compass_suggestion_label_valid(p_label) is true
    and (select coalesce(sum(case when ascii(substr(p_label,n,1))>65535 then 2 else 1 end),0)
      from generate_series(1,char_length(p_label)) n)<=80
$$;

create table ai.explorer_memory_conversation_record (
  record_id uuid primary key,
  actor_user_account_id uuid not null
    references identity.user_account(user_account_id),
  conversation_id uuid not null,
  record_kind text not null check (record_kind in
    ('not_now','non_use','non_use_pending','stop_questions','lifted','withdrawn','question','answer','hold','outstanding','outstanding_recorded')),
  stop_number integer null check (stop_number is null or stop_number >= 1),
  scope text null check (scope is null or scope in ('material','topic')),
  label text collate "C" null
    check (label is null or ai.solmind_memory_label_valid_v1(label) is true),
  compass_topic_id uuid null,
  point_id uuid null,
  second_point_id uuid null,
  third_point_id uuid null,
  target_record_id uuid null,
  question_kind text null check (question_kind is null or question_kind in
    ('clarify_non_use','remember_again','importance','reading')),
  asked_level smallint null check (asked_level is null or asked_level between 0 and 1),
  answer_value text null check (answer_value is null or answer_value in
    ('confirm','withdraw','yes','no','agreed','put_differently','declined')),
  requested_kind text null check (requested_kind is null or requested_kind in
    ('not_now','non_use','non_use_pending','stop_questions')),
  request_index integer null check (request_index is null or request_index >= 0),
  source_message_id uuid not null
    references ai.ai_interaction_message(ai_interaction_message_id),
  recorded_operation_id uuid null,
  recorded_at timestamptz not null default clock_timestamp(),
  retention_class text not null default 'sensitive_content'
    check (retention_class = 'sensitive_content'),

  unique (record_id, actor_user_account_id, conversation_id),
  unique (conversation_id, stop_number),

  check ((record_kind in ('not_now','non_use','non_use_pending','stop_questions')) = (stop_number is not null)),
  check ((record_kind = 'non_use' or (record_kind = 'outstanding' and requested_kind = 'non_use'))
    = (scope is not null)),
  check ((record_kind = 'outstanding') = (requested_kind is not null)),
  check ((record_kind = 'outstanding') = (request_index is not null)),
  check (record_kind <> 'outstanding' or (case requested_kind
    when 'stop_questions' then label is null and compass_topic_id is null
    when 'not_now' then (label is null) <> (compass_topic_id is null)
    when 'non_use_pending' then label is not null and compass_topic_id is null
    else label is not null and (compass_topic_id is null or scope = 'topic') end)),
  check (label is null or record_kind in ('not_now','non_use','non_use_pending','outstanding')),
  check (record_kind not in ('non_use','non_use_pending') or label is not null),
  check (record_kind <> 'not_now' or ((label is null) <> (compass_topic_id is null))),
  check (compass_topic_id is null or record_kind in ('not_now','outstanding')
    or (record_kind = 'non_use' and scope = 'topic')),
  check (second_point_id is null or point_id is not null),
  check (third_point_id is null or second_point_id is not null),
  check (point_id is null or (point_id is distinct from second_point_id
    and point_id is distinct from third_point_id
    and (second_point_id is null or second_point_id is distinct from third_point_id))),
  check (point_id is null or record_kind in ('non_use','non_use_pending','question','hold')),
  check (record_kind <> 'hold' or (point_id is not null and recorded_operation_id is not null)),
  check (second_point_id is null or record_kind in ('non_use','non_use_pending')),
  check (record_kind not in ('lifted','withdrawn','answer','outstanding_recorded') or target_record_id is not null),
  check (target_record_id is null
    or record_kind in ('lifted','withdrawn','answer','question','non_use','outstanding_recorded')),
  check ((record_kind = 'question') = (question_kind is not null)),
  check ((record_kind = 'question') = (asked_level is not null)),
  check ((record_kind = 'answer') = (answer_value is not null)),
  check (record_kind <> 'question' or (
    (question_kind in ('clarify_non_use','remember_again')) = (target_record_id is not null)
    and (question_kind in ('importance','reading')) = (point_id is not null))),
  check (record_kind not in ('question','answer','outstanding','outstanding_recorded')
    or recorded_operation_id is not null),

  foreign key (conversation_id, actor_user_account_id)
    references ai.explorer_memory_conversation(conversation_id, actor_user_account_id),
  foreign key (conversation_id, compass_topic_id)
    references ai.explorer_compass_topic(conversation_id, topic_id),
  foreign key (point_id, actor_user_account_id)
    references ai.explorer_memory_point(point_id, actor_user_account_id),
  foreign key (second_point_id, actor_user_account_id)
    references ai.explorer_memory_point(point_id, actor_user_account_id),
  foreign key (third_point_id, actor_user_account_id)
    references ai.explorer_memory_point(point_id, actor_user_account_id),
  foreign key (target_record_id, actor_user_account_id, conversation_id)
    references ai.explorer_memory_conversation_record(record_id, actor_user_account_id, conversation_id),
  foreign key (actor_user_account_id, recorded_operation_id)
    references ai.explorer_conversation_operation(actor_user_account_id, operation_id)
);
-- One question for each Send, one answer for each question, and a stop is
-- lifted, withdrawn or confirmed at most once.
create unique index explorer_memory_conversation_record_one_question_idx
  on ai.explorer_memory_conversation_record (actor_user_account_id, recorded_operation_id)
  where record_kind = 'question';
create unique index explorer_memory_conversation_record_one_answer_idx
  on ai.explorer_memory_conversation_record (target_record_id) where record_kind = 'answer';
create unique index explorer_memory_conversation_record_one_closing_idx
  on ai.explorer_memory_conversation_record (target_record_id)
  where record_kind in ('lifted','withdrawn','non_use');
-- "Stop asking me things like that" is recorded once for a conversation.
create unique index explorer_memory_conversation_record_one_question_stop_idx
  on ai.explorer_memory_conversation_record (conversation_id) where record_kind = 'stop_questions';
-- A note is put under a hold once for a Send.
create unique index explorer_memory_conversation_record_one_hold_idx
  on ai.explorer_memory_conversation_record (point_id, recorded_operation_id) where record_kind = 'hold';
-- An outstanding request is closed once.
create unique index explorer_memory_conversation_record_one_outstanding_close_idx
  on ai.explorer_memory_conversation_record (target_record_id) where record_kind = 'outstanding_recorded';
create index explorer_memory_conversation_record_outstanding_idx
  on ai.explorer_memory_conversation_record (conversation_id, compass_topic_id) where record_kind = 'outstanding';
-- Round 9: the whole-topic stops about one Compass topic of one conversation (asked for every binding
-- of a note's topics and of the broader topics above them).
create index explorer_memory_conversation_record_topic_stop_idx
  on ai.explorer_memory_conversation_record (conversation_id, compass_topic_id)
  where record_kind = 'non_use' and scope = 'topic';
-- The outstanding whole-topic requests of an Explorer (asked for every note that is on a topic).
create index explorer_memory_conversation_record_outstanding_topic_idx
  on ai.explorer_memory_conversation_record (actor_user_account_id)
  where record_kind = 'outstanding' and requested_kind = 'non_use' and scope = 'topic';
create index explorer_memory_conversation_record_point_idx
  on ai.explorer_memory_conversation_record (point_id) where point_id is not null;
create index explorer_memory_conversation_record_second_point_idx
  on ai.explorer_memory_conversation_record (second_point_id) where second_point_id is not null;
create index explorer_memory_conversation_record_third_point_idx
  on ai.explorer_memory_conversation_record (third_point_id) where third_point_id is not null;
create index explorer_memory_conversation_record_topic_idx
  on ai.explorer_memory_conversation_record (actor_user_account_id)
  where record_kind = 'non_use' and scope = 'topic';

alter table ai.explorer_memory_conversation_record owner to postgres;
alter table ai.explorer_memory_conversation_record enable row level security;
revoke all on ai.explorer_memory_conversation_record from public, anon, authenticated, service_role;

-- Is a stop still in force? Yes until a row lifts it, withdraws it or
-- replaces it with the confirmed stop. Failing closed: a closing row written
-- in a conversation that is no longer usable does not count.
create function ai.solmind_memory_stop_open_v1(p_record uuid)
returns boolean language sql stable set search_path='' as $$
  select exists(select 1 from ai.explorer_memory_conversation_record r where r.record_id=p_record
      and r.record_kind in ('not_now','non_use','non_use_pending','stop_questions'))
    and not exists(select 1 from ai.explorer_memory_conversation_record x where x.target_record_id=p_record
      and x.record_kind in ('lifted','withdrawn','non_use')
      and ai.solmind_memory_conversation_usable_v1(x.conversation_id))
$$;


-- Is this outstanding request still waiting? An outstanding request (round 8) is a stop that names no
-- note and could not be recorded; it is saved with the reply and tried again while a later Send is
-- prepared. It waits until its stop is recorded: a row of kind outstanding_recorded then points at it.
create function ai.solmind_memory_outstanding_open_v1(p_record uuid)
returns boolean language sql stable set search_path='' as $$
  select exists(select 1 from ai.explorer_memory_conversation_record r where r.record_id=p_record
      and r.record_kind='outstanding')
    and not exists(select 1 from ai.explorer_memory_conversation_record x where x.target_record_id=p_record
      and x.record_kind='outstanding_recorded')
$$;

-- Are the Virtual Guide's importance and reading questions stopped in this conversation? Yes when "stop
-- asking me things like that" is recorded, and also while such a request is outstanding.
create function ai.solmind_memory_questions_stopped_v1(p_conversation uuid)
returns boolean language sql stable set search_path='' as $$
  select exists(select 1 from ai.explorer_memory_conversation_record x where x.conversation_id=p_conversation
      and x.record_kind='stop_questions' and ai.solmind_memory_stop_open_v1(x.record_id))
    or exists(select 1 from ai.explorer_memory_conversation_record o where o.conversation_id=p_conversation
      and o.record_kind='outstanding' and o.requested_kind='stop_questions'
      and ai.solmind_memory_outstanding_open_v1(o.record_id))
$$;

-- How many stops are open in this conversation: the recorded stops still in force and the outstanding
-- requests still waiting. Four plain counts over the conversation's rows. They state the rule of
-- ai.solmind_memory_stop_open_v1: a closing row (lifted, withdrawn, or the confirmed stop that replaces an
-- unclear one) closes exactly one stop, is always of that stop's own conversation (the table's foreign
-- key), and does not count when that conversation is no longer usable.
create function ai.solmind_memory_open_stops_v1(p_conversation uuid)
returns integer language plpgsql stable set search_path='' as $$
declare stops integer; closed integer:=0; waiting integer; settled integer;
begin
  select count(*) into stops from ai.explorer_memory_conversation_record r
    where r.conversation_id=p_conversation and r.stop_number is not null;
  if stops>0 then
    if ai.solmind_memory_conversation_usable_v1(p_conversation) then
      select count(*) into closed from ai.explorer_memory_conversation_record x
        where x.conversation_id=p_conversation and x.record_kind in ('lifted','withdrawn','non_use')
          and x.target_record_id is not null;
    end if;
  end if;
  select count(*) into waiting from ai.explorer_memory_conversation_record o
    where o.conversation_id=p_conversation and o.record_kind='outstanding';
  select count(*) into settled from ai.explorer_memory_conversation_record y
    where y.conversation_id=p_conversation and y.record_kind='outstanding_recorded';
  return stops-closed+waiting-settled;
end $$;

-- Is this point under a hold? A hold is saved, with the settlement of the answer, when a "don't use
-- that" naming this note could not be recorded (round 4), or when the Explorer confirmed the notes shown
-- for an unclear "don't use that" and this note, one of its likeliest notes, was hidden then (round 8).
-- It keeps the note out of use, exactly like a stop, until a stop that names the note is recorded after
-- the hold (whatever later becomes of that stop: lifting it is then the Explorer's own word). A stop
-- recorded before the hold, even in the same answer, does not release it. Failing closed: a hold counts
-- whatever became of its conversation.
-- A "don't use that" about a whole topic does not release a hold (round 8, Paul's decision; round 5 had
-- released it): a held note on that topic, or on a narrower topic under it, keeps its hold through the
-- lift of that stop.
create function ai.solmind_memory_point_held_v1(p_point uuid)
returns boolean language plpgsql stable set search_path='' as $$
begin
  -- Nearly every note has no hold: that is answered by one look through the index on the note, before
  -- the fuller question is asked at all (asked in one statement, it was measurably slower for every note).
  if not exists(select 1 from ai.explorer_memory_conversation_record h0
      where h0.point_id=p_point and h0.record_kind='hold') then return false; end if;
  return exists(select 1 from ai.explorer_memory_conversation_record h
    where h.point_id=p_point and h.record_kind='hold'
      and not exists(select 1 from ai.explorer_memory_conversation_record s
        where s.actor_user_account_id=h.actor_user_account_id
          and s.record_kind in ('non_use','non_use_pending')
          and (s.point_id=p_point or s.second_point_id=p_point or s.third_point_id=p_point)
          -- Round 7: a confirmed stop takes its notes from the unclear stop it replaces, so it counts
          -- from the moment that unclear stop was recorded; it does not release a hold placed since.
          and coalesce((select u.recorded_at from ai.explorer_memory_conversation_record u
            where u.record_id=s.target_record_id and u.record_kind='non_use_pending'),s.recorded_at)>h.recorded_at));
end $$;

-- Is this point itself named by a stop that is in force: material the Explorer said not to use, or a
-- likeliest target of a clarification that is still pending; or is it kept out by a hold? Written so that
-- each of the three target columns is found through its own index.
create function ai.solmind_memory_point_stop_target_v1(p_point uuid)
returns boolean language sql stable set search_path='' as $$
  select ai.solmind_memory_point_held_v1(p_point)
    or exists(select 1 from ai.explorer_memory_conversation_record r
      where r.point_id=p_point and r.record_kind in ('non_use','non_use_pending')
        and ai.solmind_memory_stop_open_v1(r.record_id))
    or exists(select 1 from ai.explorer_memory_conversation_record r
      where r.second_point_id=p_point and r.record_kind in ('non_use','non_use_pending')
        and ai.solmind_memory_stop_open_v1(r.record_id))
    or exists(select 1 from ai.explorer_memory_conversation_record r
      where r.third_point_id=p_point and r.record_kind in ('non_use','non_use_pending')
        and ai.solmind_memory_stop_open_v1(r.record_id))
$$;

-- The same question while leaving one stop out of account (round 6): is this point kept out by a hold,
-- or named by a stop in force other than p_except?
create function ai.solmind_memory_point_stop_target_except_v1(p_point uuid,p_except uuid)
returns boolean language sql stable set search_path='' as $$
  select exists(select 1 from ai.explorer_memory_conversation_record o
      where o.point_id=p_point and o.record_kind in ('non_use_pending','non_use')
        and o.record_id is distinct from p_except and ai.solmind_memory_stop_open_v1(o.record_id))
    or exists(select 1 from ai.explorer_memory_conversation_record o
      where o.second_point_id=p_point and o.record_kind in ('non_use_pending','non_use')
        and o.record_id is distinct from p_except and ai.solmind_memory_stop_open_v1(o.record_id))
    or exists(select 1 from ai.explorer_memory_conversation_record o
      where o.third_point_id=p_point and o.record_kind in ('non_use_pending','non_use')
        and o.record_id is distinct from p_except and ai.solmind_memory_stop_open_v1(o.record_id))
    or ai.solmind_memory_point_held_v1(p_point)
$$;

-- Is this point covered by a topic-wide "don't use that" that is in force: is it attached to the lasting
-- topic bound to the stop's Compass topic, or to a narrower topic linked under it? Round 8: a topic-wide
-- "don't use that" that could not be recorded counts in the same way while it is outstanding. When its
-- Compass topic has no lasting topic yet there is nothing to cover; a note that comes onto that Compass
-- topic later is covered from then on.
-- Round 9: the same question, asked from the note's side. Until round 9 it was asked once for every
-- whole-topic stop and every waiting request of the Explorer, each time walking DOWN from that stop's
-- topic through the links (a function of its own, gone since); measured, 126 of either in other
-- conversations took the read past 2.5 seconds, and nothing bounds their number across conversations.
-- Now: starting from every topic the note is currently attached to, go UP through the current links to
-- every broader topic, once; then, for every binding of any of those topics to a Compass topic, in any
-- conversation, ask whether a whole-topic stop in force or a waiting whole-topic request of this Explorer
-- names that Compass topic. "The note's topic is the stop's topic or lies under it" and "the stop's
-- topic is the note's topic or lies above it" are the same statement about the same links. Nothing is
-- asked here that the walk down did not ask, and nothing less: a link counts while it is not retired,
-- whatever became of the conversation that recorded it; a binding, a stop and a request count whatever
-- became of their conversation (ended ones too); a stop counts while it is in force (the rule of
-- ai.solmind_memory_stop_open_v1); a request counts until it is recorded.
create function ai.solmind_memory_point_topic_stopped_v1(p_point uuid)
returns boolean language plpgsql stable set search_path='' as $$
declare topics uuid[]; actor uuid; above uuid[]; stops boolean; waiting boolean; bound record;
begin
  -- Step by step, so that the cost is this note's own rows. A note on no topic is answered at once.
  select array_agg(a.topic_id),(array_agg(a.actor_user_account_id))[1] into topics,actor
    from ai.explorer_memory_point_topic a where a.point_id=p_point and a.retired_at is null;
  if topics is null then return false; end if;
  -- Has this Explorer any whole-topic stop, or any whole-topic request kept, at all? One look each
  -- through their own indexes. With neither there is nothing to cover the note, and no walk is made.
  stops:=exists(select 1 from ai.explorer_memory_conversation_record r0
    where r0.actor_user_account_id=actor and r0.record_kind='non_use' and r0.scope='topic');
  waiting:=exists(select 1 from ai.explorer_memory_conversation_record w0
    where w0.actor_user_account_id=actor
      and w0.record_kind='outstanding' and w0.requested_kind='non_use' and w0.scope='topic');
  if not stops then
    if not waiting then return false; end if;
  end if;
  -- The note's own topics and every broader topic above them, through current links ("union": a topic
  -- reached twice, or a loop, is taken once).
  with recursive up(topic_id) as (
    select own.topic_id from unnest(topics) own(topic_id)
    union
    select l.broad_topic_id from ai.explorer_memory_topic_link l
      join up u on l.narrow_topic_id=u.topic_id where l.retired_at is null
  )
  select array_agg(u.topic_id) into above from up u;
  -- Every binding of one of those topics (a lasting topic can be bound in many conversations), and for
  -- each the stops and requests about its Compass topic, found through their indexes on the conversation
  -- and the Compass topic.
  for bound in select tc.conversation_id,tc.compass_topic_id
      from unnest(above) t(topic_id)
      join ai.explorer_memory_topic_compass tc on tc.memory_topic_id=t.topic_id loop
    if stops then
      -- Is one of the whole-topic stops about this Compass topic still in force? The rule is that of
      -- ai.solmind_memory_stop_open_v1, written out here so that it is one indexed look for the binding
      -- and not one call for each stop (measured: 150 lifted stops about one Compass topic took the read
      -- to 9 seconds): a stop is in force until a row of kind lifted, withdrawn or non_use (the confirmed
      -- stop that replaces it) points at it, and such closing rows count only while their conversation is
      -- usable. A closing row is always of its stop's own conversation (the table's foreign key on
      -- target_record_id, actor_user_account_id, conversation_id), which is this binding's conversation;
      -- so "usable" is asked once for the binding, and only when every stop about it has a closing row.
      -- First: is there a whole-topic stop about it at all? This look is needed for the answer, not
      -- only for speed: "usable" below may be asked only of a binding that has such a stop (a binding
      -- with none, in a conversation that is no longer usable, covers nothing).
      if exists(select 1 from ai.explorer_memory_conversation_record r0
          where r0.conversation_id=bound.conversation_id and r0.compass_topic_id=bound.compass_topic_id
            and r0.record_kind='non_use' and r0.scope='topic'
            and r0.actor_user_account_id=actor) then
        if exists(select 1 from ai.explorer_memory_conversation_record r
            where r.conversation_id=bound.conversation_id and r.compass_topic_id=bound.compass_topic_id
              and r.record_kind='non_use' and r.scope='topic'
              and r.actor_user_account_id=actor
              and not exists(select 1 from ai.explorer_memory_conversation_record x
                where x.target_record_id=r.record_id
                  and x.record_kind in ('lifted','withdrawn','non_use'))) then return true; end if;
        if not ai.solmind_memory_conversation_usable_v1(bound.conversation_id) then return true; end if;
      end if;
    end if;
    if waiting then
      if exists(select 1 from ai.explorer_memory_conversation_record w
          where w.conversation_id=bound.conversation_id and w.compass_topic_id=bound.compass_topic_id
            and w.record_kind='outstanding' and w.requested_kind='non_use' and w.scope='topic'
            and w.actor_user_account_id=actor
            and not exists(select 1 from ai.explorer_memory_conversation_record y
              where y.target_record_id=w.record_id and y.record_kind='outstanding_recorded')) then return true; end if;
    end if;
  end loop;
  return false;
end $$;

-- Is this point stopped material: named by a stop in force, covered by a topic-wide stop in force, or
-- built (at any depth, through any version) from a point that is? This does not look at passages, so
-- the passage rule below can rest on it without ever calling itself.
create function ai.solmind_memory_point_stopped_v1(p_point uuid)
returns boolean language sql stable set search_path='' as $$
  with recursive built_from(point_id) as (
    select p_point
    union
    select d.depends_on_point_id from built_from b
      cross join lateral (select x.depends_on_point_id from ai.explorer_memory_point_dependency x
        where x.point_id=b.point_id) d
  )
  select exists(select 1 from built_from b
    where ai.solmind_memory_point_stop_target_v1(b.point_id)
      or ai.solmind_memory_point_topic_stopped_v1(b.point_id))
$$;

-- Is this stretch of a message a supporting passage of stopped material (any of its versions)? A
-- source with no place is the whole message, so it overlaps everything in that message. Failing
-- closed like the stops themselves.
create function ai.solmind_memory_passage_stopped_v1(p_message uuid,p_start integer,p_length integer)
returns boolean language sql stable set search_path='' as $$
  select exists(select 1 from ai.explorer_memory_point_source s
    where s.source_message_id=p_message
      and (p_start is null or s.span_start is null
        or (p_start<s.span_start+s.span_length and s.span_start<p_start+p_length))
      and ai.solmind_memory_point_stopped_v1(s.point_id))
$$;

-- Is this point under non-use? Each way fails closed (a stop is never filtered by what later became
-- of its own conversation): the Explorer said "don't use that" about this material; an unclear "don't
-- use that" still waits for its clarification and this point is among its likeliest targets; the
-- Explorer said it about a whole topic, and the point is attached to the lasting topic bound to that
-- Compass topic or to a narrower topic linked under it; or the point rests on a supporting passage of
-- material stopped in one of those ways, or of a point built from such material (a sibling note from
-- the same passage). Points built from this point are handled by the usability check, which asks this
-- of everything a point was built from.
create function ai.solmind_memory_point_non_use_v1(p_point uuid)
returns boolean language sql stable set search_path='' as $$
  select ai.solmind_memory_point_stop_target_v1(p_point)
    or ai.solmind_memory_point_topic_stopped_v1(p_point)
    or exists(select 1 from ai.explorer_memory_point_source mine
      where mine.point_id=p_point
        and ai.solmind_memory_passage_stopped_v1(mine.source_message_id,mine.span_start,mine.span_length))
$$;

-- Round 6: may this note be given out as a candidate of the pending clarification p_pending? A candidate
-- is out of use because of that pending stop itself, so the ordinary question cannot be asked of it. The
-- question here is whether anything else keeps it out: is the note, or anything it was built from, stopped
-- material when p_pending is left out of account (a hold, a topic-wide stop in force, another stop in
-- force that names it), or does it rest on a passage of such material? Then it is not given out.
create function ai.solmind_memory_point_stopped_except_v1(p_point uuid,p_except uuid)
returns boolean language sql stable set search_path='' as $$
  with recursive built_from(point_id) as (
    select p_point
    union
    select d.depends_on_point_id from built_from b
      cross join lateral (select x.depends_on_point_id from ai.explorer_memory_point_dependency x
        where x.point_id=b.point_id) d
  )
  select exists(select 1 from built_from b
    where ai.solmind_memory_point_topic_stopped_v1(b.point_id)
      or ai.solmind_memory_point_stop_target_except_v1(b.point_id,p_except))
$$;

create function ai.solmind_memory_candidate_open_v1(p_point uuid,p_pending uuid)
returns boolean language plpgsql stable set search_path='' as $$
declare chain uuid[]; link uuid; neighbour uuid; mine record; asked uuid[]:='{}';
begin
  -- Step by step, so that the cost is this note's own rows only (asked in one statement, PostgreSQL
  -- put the stopped-material question to every saved source: measured at about 100 ms for one note).
  with recursive built_from(point_id) as (
    select p_point
    union
    select d.depends_on_point_id from built_from b
      cross join lateral (select x.depends_on_point_id from ai.explorer_memory_point_dependency x
        where x.point_id=b.point_id) d
  )
  select array_agg(b.point_id) into chain from built_from b;
  foreach link in array chain loop
    if ai.solmind_memory_point_stopped_except_v1(link,p_pending) then return false; end if;
    if cardinality(asked)<1000 then asked:=asked||link; end if;
    -- a passage of independently stopped material. Asked for one passage of this note at a time, so that
    -- PostgreSQL cannot drive the search from the whole passage table: each passage is looked up by
    -- its message, one table, one equality on an indexed column. (Asked as one join of the table to
    -- itself, it cost about 0.4 seconds for each candidate when the table's counts were stale.) The
    -- answers are the same: the same neighbours are asked. A passage that several versions of the
    -- note record is looked up once. A note on the list of this call (asked as a neighbour of another
    -- passage, or as a note of the chain) is not asked again as a neighbour: the question depends only
    -- on that note and p_pending, and its answer cannot change within the call, which reads one
    -- snapshot and writes nothing. A note goes on the list only after its answer was "not stopped"
    -- (a stopped note ends the call), and only while the list has room.
    -- The bound for one call is 1,000 entries on the list, whatever the data, so that what the list
    -- costs the database stays small. The limit counts entries, not distinct notes: a note of the
    -- chain that was met earlier as a neighbour goes on the list twice. A note met when the list is
    -- full is asked as usual and only not listed, so the limit can cost questions but never change
    -- an answer. The figure of at most 150 notes holds only for notes created by Send: a Send's notes
    -- rest on messages of its own conversation (ai.solmind_memory_reply_sources_v1), no Send writes a
    -- "built from" row, and Sends create at most 150 notes in one conversation (3 for each saved
    -- reply, and replies are saved only below 100 messages). It is not a bound for every call: this
    -- migration does not show that a correction cannot reach a note created elsewhere. So the limit
    -- of 1,000 entries is the only bound for one call.
    for mine in select distinct s.source_message_id,s.span_start,s.span_length
        from ai.explorer_memory_point_source s where s.point_id=link loop
      for neighbour in select distinct other.point_id from ai.explorer_memory_point_source other
          where other.source_message_id=mine.source_message_id and other.point_id<>link
            and (mine.span_start is null or other.span_start is null
              or (mine.span_start<other.span_start+other.span_length
                and other.span_start<mine.span_start+mine.span_length)) loop
        continue when neighbour=any(asked);
        if ai.solmind_memory_point_stopped_except_v1(neighbour,p_pending) then return false; end if;
        if cardinality(asked)<1000 then asked:=asked||neighbour; end if;
      end loop;
    end loop;
  end loop;
  return true;
end
$$;

-- Whether a point may be given out, with non-use added to the step-1 rule.
-- The same rule as step 1 (everything a point was ever built from counts, through every version; for the
-- points it was built from, a dated note that is no longer usable counts too), with non-use added, and
-- written so that its cost depends on this point's own rows only. The step-1 form asked "is there a
-- row ... or a row ... or a row ..." inside one condition; PostgreSQL may answer that by reading every row
-- of each table and running the usability check on all of them, for every point asked about, which grew
-- with all saved memory of all Explorers (measured in the fix round: 14 ms per point with 46 points).
create or replace function ai.solmind_memory_point_usable_v1(p_point uuid)
returns boolean language plpgsql stable set search_path='' as $$
declare chain uuid[];
begin
  if not exists(select 1 from ai.explorer_memory_point p where p.point_id=p_point) then return false; end if;
  with recursive built_from(point_id) as (
    select p_point
    union
    select d.depends_on_point_id from built_from b
      cross join lateral (select x.depends_on_point_id from ai.explorer_memory_point_dependency x
        where x.point_id=b.point_id) d
  )
  select array_agg(b.point_id) into chain from built_from b;
  return not exists(select 1 from ai.explorer_memory_point p where p.point_id=any(chain)
      and not ai.solmind_memory_conversation_usable_v1(p.created_conversation_id))
    and not exists(select 1 from ai.explorer_memory_point_version v where v.point_id=any(chain)
      and not ai.solmind_memory_conversation_usable_v1(v.recorded_conversation_id))
    and not exists(select 1 from ai.explorer_memory_point_source s where s.point_id=any(chain)
      and (not ai.solmind_memory_conversation_usable_v1(s.source_conversation_id)
        or not ai.solmind_memory_message_usable_v1(s.source_message_id)))
    and not exists(select 1 from ai.explorer_memory_point_event e where e.point_id=any(chain)
      and (e.event_kind<>'dated_note' or e.point_id<>p_point)
      and (not ai.solmind_memory_conversation_usable_v1(e.recorded_conversation_id)
        or not ai.solmind_memory_message_usable_v1(e.source_message_id)))
    -- A point under non-use is not usable, and neither is any point built from it.
    and not exists(select 1 from unnest(chain) c(id) where ai.solmind_memory_point_non_use_v1(c.id));
end $$;

-- The list of current points clears the highlight of a point the Explorer
-- called "not that important".
create or replace function ai.solmind_memory_points_v1(p_actor uuid,p_limit integer default 200)
returns table(point_id uuid,version_number integer,summary_text text,whose_words text,is_highlight boolean,
  is_current boolean,created_at timestamptz,last_recorded_at timestamptz)
language plpgsql stable set search_path='' as $$
#variable_conflict use_column
begin
  perform ai.solmind_memory_actor_check_v1(p_actor);
  if p_limit is null or p_limit not between 1 and 500
    then raise exception 'solmind_explorer_memory_invalid_input'; end if;
  return query
    select p.point_id,v.version_number,v.summary_text,v.whose_words,
      v.is_highlight and not ai.solmind_memory_point_not_important_v1(p.point_id),
      not exists(select 1 from ai.explorer_memory_point_event e
        where e.point_id=p.point_id and e.event_kind='retired'),
      p.created_at,v.recorded_at
    from ai.explorer_memory_point p join ai.explorer_memory_point_version v on v.point_id=p.point_id
      and v.version_number=(select max(x.version_number) from ai.explorer_memory_point_version x
        where x.point_id=p.point_id)
    where p.actor_user_account_id=p_actor and ai.solmind_memory_point_usable_v1(p.point_id)
      and not ai.solmind_memory_point_stale_v1(p.point_id)
    order by v.recorded_at desc,p.point_id limit p_limit;
end $$;

-- The guard on every memory table, with the new table and the new event kinds.
create or replace function ai.solmind_memory_rows_guard_v1() returns trigger
language plpgsql set search_path='' as $$
declare speaker text; expected integer; body_length integer;
begin
  if tg_op='DELETE' then raise exception 'solmind_explorer_memory_immutable'; end if;
  if tg_op='UPDATE' then
    -- The only change ever allowed: stamping a current link or attachment as removed.
    if tg_table_name not in ('explorer_memory_topic_link','explorer_memory_point_topic') then
      raise exception 'solmind_explorer_memory_immutable'; end if;
    if old.retired_at is not null or new.retired_at is null or new.retired_conversation_id is null
      or (to_jsonb(new)-array['retired_at','retired_conversation_id'])
        is distinct from (to_jsonb(old)-array['retired_at','retired_conversation_id'])
      or not ai.solmind_memory_conversation_writable_v1(new.actor_user_account_id,new.retired_conversation_id)
      then raise exception 'solmind_explorer_memory_immutable'; end if;
    return new;
  end if;

  perform ai.solmind_private_owner_lock_v3(new.actor_user_account_id);

  if tg_table_name='explorer_memory_conversation' then
    if not exists(select 1 from ai.explorer_conversation_state st join ai.ai_interaction_session s
          on s.ai_interaction_session_id=st.conversation_id
        where st.conversation_id=new.conversation_id and st.actor_user_account_id=new.actor_user_account_id
          and s.actor_user_account_id=new.actor_user_account_id and s.actor_role_context='explorer'
          and s.session_type='explorer_reflection' and s.session_status='active'
          and st.safety_contract_version is not null)
      or exists(select 1 from ai.ai_interaction_message m where m.ai_interaction_session_id=new.conversation_id)
      then raise exception 'solmind_explorer_memory_conflict'; end if;

  elsif tg_table_name='explorer_memory_topic' then
    if not ai.solmind_memory_conversation_writable_v1(new.actor_user_account_id,new.created_conversation_id)
      then raise exception 'solmind_explorer_memory_conflict'; end if;

  elsif tg_table_name='explorer_memory_topic_wording' then
    select coalesce(max(w.wording_number),0)+1 into expected
      from ai.explorer_memory_topic_wording w where w.topic_id=new.topic_id;
    if new.wording_number<>expected
      or not ai.solmind_memory_operation_valid_v1(new.actor_user_account_id,new.recorded_conversation_id,
        new.recorded_operation_id)
      or not ai.solmind_memory_conversation_writable_v1(new.actor_user_account_id,new.recorded_conversation_id)
      or not ai.solmind_memory_named_source_valid_v1(new.actor_user_account_id,new.recorded_conversation_id,
        new.named_by,new.source_message_id)
      then raise exception 'solmind_explorer_memory_conflict'; end if;

  elsif tg_table_name='explorer_memory_topic_link' then
    if new.retired_at is not null or new.retired_conversation_id is not null
      or not ai.solmind_memory_operation_valid_v1(new.actor_user_account_id,new.recorded_conversation_id,
        new.recorded_operation_id)
      or not ai.solmind_memory_conversation_writable_v1(new.actor_user_account_id,new.recorded_conversation_id)
      or not ai.solmind_memory_named_source_valid_v1(new.actor_user_account_id,new.recorded_conversation_id,
        new.named_by,new.source_message_id)
      then raise exception 'solmind_explorer_memory_conflict'; end if;
    if ai.solmind_memory_link_would_cycle_v1(new.broad_topic_id,new.narrow_topic_id)
      then raise exception 'solmind_explorer_memory_cycle'; end if;

  elsif tg_table_name='explorer_memory_topic_compass' then
    if not ai.solmind_memory_conversation_writable_v1(new.actor_user_account_id,new.conversation_id)
      or not exists(select 1 from ai.explorer_compass_topic t where t.conversation_id=new.conversation_id
        and t.topic_id=new.compass_topic_id and t.actor_user_account_id=new.actor_user_account_id)
      then raise exception 'solmind_explorer_memory_conflict'; end if;

  elsif tg_table_name='explorer_memory_point' then
    if not ai.solmind_memory_conversation_writable_v1(new.actor_user_account_id,new.created_conversation_id)
      then raise exception 'solmind_explorer_memory_conflict'; end if;

  elsif tg_table_name='explorer_memory_point_version' then
    select coalesce(max(v.version_number),0)+1 into expected
      from ai.explorer_memory_point_version v where v.point_id=new.point_id;
    if new.version_number<>expected
      or not ai.solmind_memory_operation_valid_v1(new.actor_user_account_id,new.recorded_conversation_id,
        new.recorded_operation_id)
      or not ai.solmind_memory_conversation_writable_v1(new.actor_user_account_id,new.recorded_conversation_id)
      then raise exception 'solmind_explorer_memory_conflict'; end if;

  elsif tg_table_name='explorer_memory_point_source' then
    speaker:=ai.solmind_memory_source_speaker_v1(new.actor_user_account_id,new.source_message_id);
    select char_length(m.content_text) into body_length from ai.ai_interaction_message m
      where m.ai_interaction_message_id=new.source_message_id
        and m.ai_interaction_session_id=new.source_conversation_id;
    -- A version's sources are written with it and then sealed: only the save
    -- step that has just written the version may add them.
    if current_setting('solmind_memory.open_version',true) is distinct from
        new.point_id::text||':'||new.version_number::text
      or body_length is null or speaker is null or speaker<>new.speaker
      or not ai.solmind_memory_message_citable_v1(new.source_message_id)
      or (new.span_start is not null and new.span_start+new.span_length>body_length)
      or not exists(select 1 from ai.explorer_memory_point_version v
        where v.point_id=new.point_id and v.version_number=new.version_number
          and ai.solmind_memory_conversation_writable_v1(new.actor_user_account_id,v.recorded_conversation_id))
      then raise exception 'solmind_explorer_memory_conflict'; end if;

  elsif tg_table_name='explorer_memory_point_dependency' then
    if ai.solmind_memory_dependency_would_cycle_v1(new.point_id,new.depends_on_point_id)
      then raise exception 'solmind_explorer_memory_cycle'; end if;
    -- Sealed like the sources, and always built from the other point as it stands now.
    if current_setting('solmind_memory.open_version',true) is distinct from
        new.point_id::text||':'||new.version_number::text
      or new.depends_on_version_number is distinct from (select max(v.version_number)
        from ai.explorer_memory_point_version v where v.point_id=new.depends_on_point_id)
      or new.depends_on_retired is distinct from exists(select 1 from ai.explorer_memory_point_event e
        where e.point_id=new.depends_on_point_id and e.event_kind='retired')
      or not exists(select 1 from ai.explorer_memory_point_version v
        where v.point_id=new.point_id and v.version_number=new.version_number
          and ai.solmind_memory_conversation_writable_v1(new.actor_user_account_id,v.recorded_conversation_id))
      then raise exception 'solmind_explorer_memory_conflict'; end if;

  elsif tg_table_name='explorer_memory_point_event' then
    if not ai.solmind_memory_conversation_writable_v1(new.actor_user_account_id,new.recorded_conversation_id)
      or not ai.solmind_memory_operation_valid_v1(new.actor_user_account_id,new.recorded_conversation_id,
        new.recorded_operation_id)
      or not ai.solmind_memory_named_source_valid_v1(
        new.actor_user_account_id,new.recorded_conversation_id,
        case when new.event_kind='dated_note' then 'virtual_guide' else 'explorer' end,new.source_message_id)
      then raise exception 'solmind_explorer_memory_conflict'; end if;

  elsif tg_table_name='explorer_memory_point_topic' then
    if new.retired_at is not null or new.retired_conversation_id is not null
      or not ai.solmind_memory_conversation_writable_v1(new.actor_user_account_id,new.recorded_conversation_id)
      then raise exception 'solmind_explorer_memory_conflict'; end if;

  elsif tg_table_name='explorer_memory_conversation_record' then
    -- A stop, an answer and what an answer brings rest on the Explorer's own answered message;
    -- a question rests on the reply of the Send that asked it. A stop takes the next number.
    if not ai.solmind_memory_conversation_writable_v1(new.actor_user_account_id,new.conversation_id)
      or not ai.solmind_memory_operation_valid_v1(new.actor_user_account_id,new.conversation_id,
        new.recorded_operation_id)
      or not ai.solmind_memory_named_source_valid_v1(new.actor_user_account_id,new.conversation_id,
        case when new.record_kind='question' then 'virtual_guide' else 'explorer' end,new.source_message_id)
      or (new.record_kind='question' and not exists(select 1 from ai.explorer_conversation_operation op
        where op.actor_user_account_id=new.actor_user_account_id and op.operation_id=new.recorded_operation_id
          and op.reply_message_id=new.source_message_id))
      or (new.record_kind='question' and new.question_kind in ('importance','reading')
        and ai.solmind_memory_questions_stopped_v1(new.conversation_id))
      or (new.stop_number is not null and new.stop_number is distinct from (select coalesce(max(r.stop_number),0)+1
        from ai.explorer_memory_conversation_record r where r.conversation_id=new.conversation_id))
      or (new.target_record_id is not null and not exists(select 1 from ai.explorer_memory_conversation_record t
        where t.record_id=new.target_record_id and case new.record_kind
          when 'lifted' then t.record_kind in ('non_use','not_now')
          when 'withdrawn' then t.record_kind='non_use_pending'
          when 'non_use' then t.record_kind='non_use_pending'
          when 'question' then (new.question_kind='clarify_non_use' and t.record_kind='non_use_pending')
            or (new.question_kind='remember_again' and t.record_kind in ('non_use','not_now'))
          when 'answer' then t.record_kind='question'
          when 'outstanding_recorded' then t.record_kind='outstanding' else false end))
      then raise exception 'solmind_explorer_memory_conflict'; end if;

  else
    raise exception 'solmind_explorer_memory_conflict';
  end if;
  return new;
end $$;

create trigger explorer_memory_conversation_record_guard before insert or update or delete
  on ai.explorer_memory_conversation_record for each row execute function ai.solmind_memory_rows_guard_v1();
create trigger explorer_memory_conversation_record_no_truncate before truncate
  on ai.explorer_memory_conversation_record for each statement
  execute function ai.solmind_memory_truncate_guard_v1();

-- ---------------------------------------------------------------------------
-- 4. The write functions for the new kinds. Like the step-1 functions: the
-- owner's account and conversation first, the owner's lock, caller-supplied
-- identities, and the same call made twice saves once ('exact_replay').
-- ---------------------------------------------------------------------------

-- Dated history, with the new kinds. Only a dated note may rest on a reply; every other
-- kind needs the Explorer's own answered message. A point is retired at most once.
create or replace function ai.solmind_memory_record_point_event_v1(p_actor uuid,p_conversation uuid,p_event_id uuid,
  p_point_id uuid,p_event_kind text,p_note text,p_source_message_id uuid,p_operation_id uuid default null)
returns text language plpgsql volatile set search_path='' as $$
declare owner_id uuid; e ai.explorer_memory_point_event%rowtype;
begin
  perform ai.solmind_memory_actor_check_v1(p_actor);
  perform ai.solmind_private_owner_lock_v3(p_actor);
  if p_conversation is null or p_event_id is null or p_point_id is null
    or p_event_kind is null or p_event_kind not in ('retired','dated_note','not_important','importance_agreed',
      'reading_agreed','reading_put_differently','reading_declined')
    or (p_note is not null and ai.solmind_memory_text_valid_v1(p_note,400) is not true)
    or (p_event_kind='dated_note' and p_note is null)
    or (p_event_kind not in ('retired','dated_note') and p_note is not null)
    or p_source_message_id is null
    then raise exception 'solmind_explorer_memory_invalid_input'; end if;
  select x.* into e from ai.explorer_memory_point_event x where x.event_id=p_event_id;
  if found then
    if e.actor_user_account_id is distinct from p_actor then raise exception 'solmind_explorer_memory_denied'; end if;
    if e.point_id=p_point_id and e.event_kind=p_event_kind and e.note_text is not distinct from p_note
      and e.source_message_id is not distinct from p_source_message_id
      and e.recorded_conversation_id=p_conversation
      and e.recorded_operation_id is not distinct from p_operation_id then return 'exact_replay'; end if;
    raise exception 'solmind_explorer_memory_conflict';
  end if;
  select p.actor_user_account_id into owner_id from ai.explorer_memory_point p where p.point_id=p_point_id;
  if not found or owner_id is distinct from p_actor
    or not ai.solmind_memory_conversation_writable_v1(p_actor,p_conversation)
    or not ai.solmind_memory_operation_valid_v1(p_actor,p_conversation,p_operation_id)
    or not ai.solmind_memory_named_source_valid_v1(p_actor,p_conversation,
      case when p_event_kind='dated_note' then 'virtual_guide' else 'explorer' end,p_source_message_id)
    then raise exception 'solmind_explorer_memory_denied'; end if;
  if not ai.solmind_memory_point_usable_v1(p_point_id) then return 'unusable'; end if;
  if p_event_kind='retired' and exists(select 1 from ai.explorer_memory_point_event x
      where x.point_id=p_point_id and x.event_kind='retired') then return 'already_retired'; end if;
  insert into ai.explorer_memory_point_event(event_id,point_id,actor_user_account_id,event_kind,note_text,
      source_message_id,recorded_conversation_id,recorded_operation_id)
    values(p_event_id,p_point_id,p_actor,p_event_kind,p_note,p_source_message_id,p_conversation,p_operation_id);
  return 'recorded';
end $$;

-- A stop is never refused or dropped because of its recognition label (Paul, 2026-11-18). A label that is
-- not valid as it comes is trimmed, cut to its first 80 characters, then to its first 40 (characters the
-- screen counts twice), and if it still is not a valid label it is replaced by one fixed word. The
-- application, which can count tokens, sends labels already short enough for the whole set to fit its
-- allowance; this is the database's own floor under that.
create function ai.solmind_memory_label_fit_v1(p_label text)
returns text language sql immutable set search_path='' as $$
  select case
    when p_label is null then null
    when ai.solmind_memory_label_valid_v1(p_label) then p_label
    when ai.solmind_memory_label_valid_v1(ai.solmind_exclusion_normalize_v3(p_label))
      then ai.solmind_exclusion_normalize_v3(p_label)
    when ai.solmind_memory_label_valid_v1(ai.solmind_exclusion_normalize_v3(left(ai.solmind_exclusion_normalize_v3(p_label),80)))
      then ai.solmind_exclusion_normalize_v3(left(ai.solmind_exclusion_normalize_v3(p_label),80))
    when ai.solmind_memory_label_valid_v1(ai.solmind_exclusion_normalize_v3(left(ai.solmind_exclusion_normalize_v3(p_label),40)))
      then ai.solmind_exclusion_normalize_v3(left(ai.solmind_exclusion_normalize_v3(p_label),40))
    else 'Unnamed' end
$$;


-- A stop: "not now", "don't use that" (non-use), an unclear "don't use that"
-- with its likeliest target points, or "stop asking me things like that"
-- (stop_questions, which lasts for the conversation and has no label). It
-- rests on the Explorer's own answered message from this conversation and
-- takes the next fixed number. p_replaces_record_id is used only when a
-- pending clarification is confirmed: the confirmed stop then replaces the
-- pending one, in the same call that records the answer.
create function ai.solmind_memory_record_stop_v1(p_actor uuid,p_conversation uuid,p_record_id uuid,
  p_kind text,p_scope text,p_label text,p_compass_topic_id uuid,p_point_ids uuid[],p_source_message_id uuid,
  p_operation_id uuid default null,p_replaces_record_id uuid default null,p_outstanding_id uuid default null)
returns text language plpgsql volatile set search_path='' as $$
declare r ai.explorer_memory_conversation_record%rowtype; ids uuid[]:=coalesce(p_point_ids,array[]::uuid[]);
  next_number integer; fitted text;
begin
  perform ai.solmind_memory_actor_check_v1(p_actor);
  perform ai.solmind_private_owner_lock_v3(p_actor);
  -- The label is fitted, never a reason to refuse: cut or replaced when it is not valid, the fixed word
  -- where a label is needed and none came, and none where the stop takes none.
  fitted:=case
    when p_kind='stop_questions' or (p_kind='not_now' and p_compass_topic_id is not null) then null
    when p_kind in ('not_now','non_use','non_use_pending') then coalesce(ai.solmind_memory_label_fit_v1(p_label),'Unnamed')
    else p_label end;
  if p_conversation is null or p_record_id is null or p_source_message_id is null
    or p_kind is null or p_kind not in ('not_now','non_use','non_use_pending','stop_questions')
    or (p_kind='non_use') is distinct from (p_scope is not null)
    or (p_scope is not null and p_scope not in ('material','topic'))
    or (p_kind='stop_questions' and p_compass_topic_id is not null)
    or (p_compass_topic_id is not null and p_kind='non_use_pending')
    or (p_compass_topic_id is not null and p_kind='non_use' and p_scope<>'topic')
    or cardinality(ids)>3 or array_position(ids,null) is not null
    or cardinality(ids)<>(select count(distinct x) from unnest(ids) x)
    or (p_kind in ('not_now','stop_questions') and cardinality(ids)>0)
    or (p_kind='non_use' and p_replaces_record_id is null
      and (cardinality(ids)>1 or (p_scope='topic' and cardinality(ids)>0)))
    or (p_replaces_record_id is not null and p_kind<>'non_use')
    then raise exception 'solmind_explorer_memory_invalid_input'; end if;
  select x.* into r from ai.explorer_memory_conversation_record x where x.record_id=p_record_id;
  if found then
    if r.actor_user_account_id is distinct from p_actor then raise exception 'solmind_explorer_memory_denied'; end if;
    if r.conversation_id=p_conversation and r.record_kind=p_kind and r.scope is not distinct from p_scope
      and r.label is not distinct from fitted and r.compass_topic_id is not distinct from p_compass_topic_id
      and array_remove(array[r.point_id,r.second_point_id,r.third_point_id],null)=ids
      and r.source_message_id=p_source_message_id
      and r.recorded_operation_id is not distinct from p_operation_id
      and r.target_record_id is not distinct from p_replaces_record_id then return 'exact_replay'; end if;
    raise exception 'solmind_explorer_memory_conflict';
  end if;
  if not ai.solmind_memory_conversation_writable_v1(p_actor,p_conversation)
    or not ai.solmind_memory_operation_valid_v1(p_actor,p_conversation,p_operation_id)
    or not ai.solmind_memory_named_source_valid_v1(p_actor,p_conversation,'explorer',p_source_message_id)
    or exists(select 1 from unnest(ids) x where not exists(select 1 from ai.explorer_memory_point p
      where p.point_id=x and p.actor_user_account_id=p_actor))
    or (p_compass_topic_id is not null and not exists(select 1 from ai.explorer_compass_topic c
      where c.conversation_id=p_conversation and c.topic_id=p_compass_topic_id
        and c.actor_user_account_id=p_actor))
    or (p_replaces_record_id is not null and not exists(select 1 from ai.explorer_memory_conversation_record t
      where t.record_id=p_replaces_record_id and t.actor_user_account_id=p_actor
        and t.conversation_id=p_conversation and t.record_kind='non_use_pending'))
    -- The stop of an outstanding request: that request must be this Explorer's, of this conversation,
    -- still waiting, and a stop that names no note.
    or (p_outstanding_id is not null and (cardinality(ids)>0 or p_replaces_record_id is not null
      or not exists(select 1 from ai.explorer_memory_conversation_record w
        where w.record_id=p_outstanding_id and w.actor_user_account_id=p_actor
          and w.conversation_id=p_conversation and w.record_kind='outstanding')
      or not ai.solmind_memory_outstanding_open_v1(p_outstanding_id)))
    then raise exception 'solmind_explorer_memory_denied'; end if;
  -- One question stop is enough for a conversation: a second changes nothing, also while the first is
  -- outstanding (round 9: a fresh repeat then adds no stop, no number and no open place; the first stays
  -- outstanding and is retried under its own identity). The retry of an outstanding "stop asking" is not
  -- such a repeat: it comes with p_outstanding_id and is recorded below. (An outstanding "stop asking"
  -- that finds one recorded meanwhile is closed by it.)
  if p_kind='stop_questions' and (exists(select 1 from ai.explorer_memory_conversation_record x
      where x.conversation_id=p_conversation and x.record_kind='stop_questions')
    or (p_outstanding_id is null and ai.solmind_memory_questions_stopped_v1(p_conversation))) then
    if p_outstanding_id is not null then
      insert into ai.explorer_memory_conversation_record(record_id,actor_user_account_id,conversation_id,
          record_kind,target_record_id,source_message_id,recorded_operation_id)
        values(gen_random_uuid(),p_actor,p_conversation,'outstanding_recorded',p_outstanding_id,
          p_source_message_id,p_operation_id);
    end if;
    return 'already_stopped';
  end if;
  select coalesce(max(x.stop_number),0)+1 into next_number from ai.explorer_memory_conversation_record x
    where x.conversation_id=p_conversation;
  -- The ceiling (round 8, Paul's exception to "never refusing a stop"). A stop number is never 1000 or
  -- more, and a conversation never has more than 166 open stops, outstanding requests included. A
  -- confirmed stop that replaces an unclear one, and the stop of an outstanding request, add no open
  -- stop (the one they stand for was counted already); they still take a number. This error is not
  -- an outcome: the apply step lets it through, and the settlement fails as a whole.
  if next_number>999 then raise exception 'solmind_explorer_memory_stop_ceiling'; end if;
  if p_replaces_record_id is null and p_outstanding_id is null
    and ai.solmind_memory_open_stops_v1(p_conversation)>=166
    then raise exception 'solmind_explorer_memory_stop_ceiling'; end if;
  insert into ai.explorer_memory_conversation_record(record_id,actor_user_account_id,conversation_id,record_kind,
      stop_number,scope,label,compass_topic_id,point_id,second_point_id,third_point_id,target_record_id,
      source_message_id,recorded_operation_id)
    values(p_record_id,p_actor,p_conversation,p_kind,next_number,p_scope,fitted,p_compass_topic_id,
      ids[1],ids[2],ids[3],p_replaces_record_id,p_source_message_id,p_operation_id);
  -- The stop of an outstanding request closes that request, in the same step.
  if p_outstanding_id is not null then
    insert into ai.explorer_memory_conversation_record(record_id,actor_user_account_id,conversation_id,
        record_kind,target_record_id,source_message_id,recorded_operation_id)
      values(gen_random_uuid(),p_actor,p_conversation,'outstanding_recorded',p_outstanding_id,
        p_source_message_id,p_operation_id);
  end if;
  return 'recorded';
end $$;

-- An outstanding request (round 8): a stop that names no note and could not be recorded is kept, with the
-- reply, to be tried again. It holds what the stop asked for: its kind, scope, Compass topic and label
-- (fitted like a stop's label), the Explorer message and Send it came from, and its place in its answer,
-- which gives its stop the identity it would have had. It takes no stop number. It counts as an open
-- stop: at 166 open stops it is refused with the ceiling's error. A "stop asking" when questions are
-- already stopped adds nothing.
create function ai.solmind_memory_record_outstanding_v1(p_actor uuid,p_conversation uuid,p_record_id uuid,
  p_kind text,p_scope text,p_label text,p_compass_topic_id uuid,p_source_message_id uuid,p_operation_id uuid,
  p_index integer)
returns text language plpgsql volatile set search_path='' as $$
declare r ai.explorer_memory_conversation_record%rowtype; fitted text;
begin
  perform ai.solmind_memory_actor_check_v1(p_actor);
  perform ai.solmind_private_owner_lock_v3(p_actor);
  if p_conversation is null or p_record_id is null or p_source_message_id is null or p_operation_id is null
    or p_index is null or p_index<0
    or p_kind is null or p_kind not in ('not_now','non_use','non_use_pending','stop_questions')
    then raise exception 'solmind_explorer_memory_invalid_input'; end if;
  fitted:=case
    when p_kind='stop_questions' or (p_kind='not_now' and p_compass_topic_id is not null) then null
    else coalesce(ai.solmind_memory_label_fit_v1(p_label),'Unnamed') end;
  select x.* into r from ai.explorer_memory_conversation_record x where x.record_id=p_record_id;
  if found then
    if r.actor_user_account_id is distinct from p_actor then raise exception 'solmind_explorer_memory_denied'; end if;
    if r.conversation_id=p_conversation and r.record_kind='outstanding' and r.requested_kind=p_kind
      and r.scope is not distinct from p_scope and r.label is not distinct from fitted
      and r.compass_topic_id is not distinct from p_compass_topic_id and r.source_message_id=p_source_message_id
      and r.recorded_operation_id=p_operation_id and r.request_index=p_index then return 'exact_replay'; end if;
    raise exception 'solmind_explorer_memory_conflict';
  end if;
  if p_kind='stop_questions' and ai.solmind_memory_questions_stopped_v1(p_conversation) then return 'already_stopped'; end if;
  if ai.solmind_memory_open_stops_v1(p_conversation)>=166 then
    raise exception 'solmind_explorer_memory_stop_ceiling'; end if;
  -- The table's own checks and the rows guard decide the rest (the conversation writable, the Send and the
  -- Explorer's message valid, the fields fitting the kind).
  insert into ai.explorer_memory_conversation_record(record_id,actor_user_account_id,conversation_id,record_kind,
      requested_kind,request_index,scope,label,compass_topic_id,source_message_id,recorded_operation_id)
    values(p_record_id,p_actor,p_conversation,'outstanding',p_kind,p_index,p_scope,fitted,p_compass_topic_id,
      p_source_message_id,p_operation_id);
  return 'saved';
end $$;

-- The retry of outstanding requests, run while a Send is prepared, after its context has passed the
-- inspector. At most three are tried for one Send, each on its own. A refusal, the ceiling or an ordinary
-- error (a lock time-out included) leaves the request waiting and does not fail the prepare step. A time
-- limit or a cancel request during a retry is not caught: the prepare step then fails as a whole, as for
-- a time limit anywhere else in it, nothing of that Send is saved, and the outstanding requests stay
-- outstanding and in force. Each Send starts at a different place in the list (by the number of the
-- Explorer's messages so far), so that a request the memory rules always refuse cannot keep the others
-- from their turn. None is started once three seconds of the statement are spent. The stop is recorded
-- under the identity it would have had the first time, so it is never applied twice. The answer is how
-- many were recorded.
create function ai.solmind_memory_retry_outstanding_v1(p_actor uuid,p_conversation uuid)
returns integer language plpgsql volatile set search_path='' as $$
declare waiting uuid[]; n integer; first_place integer; k integer; done integer:=0; outcome text;
  w ai.explorer_memory_conversation_record%rowtype;
  cap constant integer:=3; budget constant interval:=interval '3000 milliseconds';
begin
  select array_agg(r.record_id order by r.recorded_at,r.request_index,r.record_id) into waiting
    from ai.explorer_memory_conversation_record r
    where r.conversation_id=p_conversation and r.actor_user_account_id=p_actor and r.record_kind='outstanding'
      and ai.solmind_memory_outstanding_open_v1(r.record_id);
  n:=coalesce(cardinality(waiting),0);
  if n=0 then return 0; end if;
  select count(*)::integer into first_place from ai.ai_interaction_message m
    where m.ai_interaction_session_id=p_conversation and m.sender_type='user';
  for k in 0..least(cap,n)-1 loop
    exit when clock_timestamp()-statement_timestamp()>budget;
    begin
      select x.* into w from ai.explorer_memory_conversation_record x where x.record_id=waiting[((first_place+k)%n)+1];
      outcome:=ai.solmind_memory_record_stop_v1(p_actor,p_conversation,
        ai.solmind_memory_derived_id_v1('stop',p_actor,w.recorded_operation_id,w.request_index),
        w.requested_kind,w.scope,w.label::text,w.compass_topic_id,array[]::uuid[],w.source_message_id,
        w.recorded_operation_id,null,w.record_id);
      if outcome in ('recorded','already_stopped') then done:=done+1; end if;
    exception when others then
      -- It stays outstanding; the next Sends try it again in their turn.
      null;
    end;
  end loop;
  return done;
end $$;

-- A memory question the Virtual Guide asked in the reply of one Send: to
-- clarify an unclear "don't use that", to ask whether to remember again, to
-- ask whether something is important, or to check a reading. The safety level
-- of that Send is required, and a question is never recorded at level 2 or
-- above (the Virtual Guide may ask these only below level 2). One per Send.
create function ai.solmind_memory_record_question_v1(p_actor uuid,p_conversation uuid,p_record_id uuid,
  p_question_kind text,p_level smallint,p_stop_record_id uuid,p_point_id uuid,p_operation_id uuid)
returns text language plpgsql volatile set search_path='' as $$
declare r ai.explorer_memory_conversation_record%rowtype; t ai.explorer_memory_conversation_record%rowtype;
  reply_id uuid;
begin
  perform ai.solmind_memory_actor_check_v1(p_actor);
  perform ai.solmind_private_owner_lock_v3(p_actor);
  if p_conversation is null or p_record_id is null or p_operation_id is null
    or p_level is null or p_level not between 0 and 4
    or p_question_kind is null
    or p_question_kind not in ('clarify_non_use','remember_again','importance','reading')
    or (p_question_kind in ('clarify_non_use','remember_again')) is distinct from (p_stop_record_id is not null)
    or (p_question_kind in ('importance','reading')) is distinct from (p_point_id is not null)
    then raise exception 'solmind_explorer_memory_invalid_input'; end if;
  if p_level>=2 then raise exception 'solmind_explorer_memory_denied'; end if;
  select x.* into r from ai.explorer_memory_conversation_record x where x.record_id=p_record_id;
  if found then
    if r.actor_user_account_id is distinct from p_actor then raise exception 'solmind_explorer_memory_denied'; end if;
    if r.conversation_id=p_conversation and r.record_kind='question' and r.question_kind=p_question_kind
      and r.asked_level=p_level and r.target_record_id is not distinct from p_stop_record_id
      and r.point_id is not distinct from p_point_id and r.recorded_operation_id=p_operation_id
      then return 'exact_replay'; end if;
    raise exception 'solmind_explorer_memory_conflict';
  end if;
  select op.reply_message_id into reply_id from ai.explorer_conversation_operation op
    where op.actor_user_account_id=p_actor and op.operation_id=p_operation_id
      and op.conversation_id=p_conversation and op.kind='send' and op.status='completed';
  if reply_id is null
    or not ai.solmind_memory_conversation_writable_v1(p_actor,p_conversation)
    or not ai.solmind_memory_named_source_valid_v1(p_actor,p_conversation,'virtual_guide',reply_id)
    or (p_point_id is not null and not exists(select 1 from ai.explorer_memory_point p
      where p.point_id=p_point_id and p.actor_user_account_id=p_actor))
    then raise exception 'solmind_explorer_memory_denied'; end if;
  if p_stop_record_id is not null then
    select x.* into t from ai.explorer_memory_conversation_record x where x.record_id=p_stop_record_id;
    if not found or t.actor_user_account_id is distinct from p_actor
      or t.conversation_id is distinct from p_conversation
      then raise exception 'solmind_explorer_memory_denied'; end if;
    if (p_question_kind='clarify_non_use' and t.record_kind<>'non_use_pending')
      or (p_question_kind='remember_again' and t.record_kind not in ('non_use','not_now'))
      or not ai.solmind_memory_stop_open_v1(p_stop_record_id) then return 'unusable'; end if;
  end if;
  if p_point_id is not null and not ai.solmind_memory_point_usable_v1(p_point_id) then return 'unusable'; end if;
  -- After "stop asking me things like that" the Virtual Guide's own importance and reading questions
  -- are not saved for the rest of the conversation. Clarifying an unclear "don't use that" and asking
  -- whether to remember again stay allowed.
  -- (Round 8: also while a "stop asking" is an outstanding request.)
  if p_question_kind in ('importance','reading')
    and ai.solmind_memory_questions_stopped_v1(p_conversation)
    then return 'questions_stopped'; end if;
  if exists(select 1 from ai.explorer_memory_conversation_record x where x.actor_user_account_id=p_actor
      and x.recorded_operation_id=p_operation_id and x.record_kind='question') then return 'already_asked'; end if;
  insert into ai.explorer_memory_conversation_record(record_id,actor_user_account_id,conversation_id,record_kind,
      point_id,target_record_id,question_kind,asked_level,source_message_id,recorded_operation_id)
    values(p_record_id,p_actor,p_conversation,'question',p_point_id,p_stop_record_id,p_question_kind,p_level,
      reply_id,p_operation_id);
  return 'recorded';
end $$;

-- The Explorer's explicit answer to a saved memory question. It is accepted
-- only when the question was saved by the Send whose reply directly precedes
-- the Explorer's current message, in the same conversation, and the value fits
-- the kind of question. Anything else changes nothing: 'no_question' (no such
-- question here), 'stale_question' (not the directly preceding reply's),
-- 'already_answered', 'unusable' (what it is about is gone). An accepted
-- answer is recorded together with its one effect, identified by p_effect_id:
-- the confirmed stop, the withdrawal, the lifting, or the point event; both
-- are written in this one call or neither is.
-- A confirmation says what it confirms. With scope 'material', p_point_ids is
-- the chosen subset of the pending stop's likeliest targets (null means all of
-- them): only those stay out of use, and the others are usable again. With
-- scope 'topic', p_compass_topic_id is the Compass topic meant: the confirmed
-- stop keeps it, so the whole topic and the narrower topics linked under it
-- are covered, and it also keeps every likeliest target, whether or not that
-- note is attached to the topic.
create function ai.solmind_memory_record_answer_v1(p_actor uuid,p_conversation uuid,p_record_id uuid,
  p_effect_id uuid,p_question_id uuid,p_value text,p_scope text,p_label text,p_point_ids uuid[],
  p_compass_topic_id uuid,p_source_message_id uuid,p_operation_id uuid,
  p_supplied uuid[] default null,p_hidden_base integer default 0)
returns text language plpgsql volatile set search_path='' as $$
declare r ai.explorer_memory_conversation_record%rowtype; q ai.explorer_memory_conversation_record%rowtype;
  hidden record;
  t ai.explorer_memory_conversation_record%rowtype; question_reply_number integer; message_number integer;
  done text; targets uuid[]; chosen uuid[];
begin
  perform ai.solmind_memory_actor_check_v1(p_actor);
  perform ai.solmind_private_owner_lock_v3(p_actor);
  if p_conversation is null or p_record_id is null or p_effect_id is null or p_record_id=p_effect_id
    or p_question_id is null or p_source_message_id is null or p_operation_id is null
    or p_value is null
    or p_value not in ('confirm','withdraw','yes','no','agreed','put_differently','declined')
    or (p_value='confirm') is distinct from (p_scope is not null)
    or (p_scope is not null and p_scope not in ('material','topic'))
    or (p_label is not null and p_value<>'confirm')
    or (p_point_ids is not null and (p_scope is distinct from 'material' or cardinality(p_point_ids) not between 1 and 3
      or array_position(p_point_ids,null) is not null
      or cardinality(p_point_ids)<>(select count(distinct x) from unnest(p_point_ids) x)))
    or (p_compass_topic_id is not null and p_scope is distinct from 'topic')
    then raise exception 'solmind_explorer_memory_invalid_input'; end if;
  select x.* into r from ai.explorer_memory_conversation_record x where x.record_id=p_record_id;
  if found then
    if r.actor_user_account_id is distinct from p_actor then raise exception 'solmind_explorer_memory_denied'; end if;
    if r.conversation_id=p_conversation and r.record_kind='answer' and r.target_record_id=p_question_id
      and r.answer_value=p_value and r.source_message_id=p_source_message_id
      and r.recorded_operation_id=p_operation_id then return 'exact_replay'; end if;
    raise exception 'solmind_explorer_memory_conflict';
  end if;
  select x.* into q from ai.explorer_memory_conversation_record x where x.record_id=p_question_id;
  if not found then return 'no_question'; end if;
  if q.actor_user_account_id is distinct from p_actor then raise exception 'solmind_explorer_memory_denied'; end if;
  if q.record_kind<>'question' or q.conversation_id is distinct from p_conversation then return 'no_question'; end if;
  if not (case q.question_kind
      when 'clarify_non_use' then p_value in ('confirm','withdraw')
      when 'remember_again' then p_value in ('yes','no')
      when 'importance' then p_value in ('yes','no')
      else p_value in ('agreed','put_differently','declined') end)
    then raise exception 'solmind_explorer_memory_invalid_input'; end if;
  -- A confirmation may choose only among the pending stop's likeliest targets.
  if q.question_kind='clarify_non_use' and p_point_ids is not null and not p_point_ids<@(select
      array_remove(array[x.point_id,x.second_point_id,x.third_point_id],null)
      from ai.explorer_memory_conversation_record x where x.record_id=q.target_record_id)
    then raise exception 'solmind_explorer_memory_invalid_input'; end if;
  if not ai.solmind_memory_conversation_writable_v1(p_actor,p_conversation)
    or not ai.solmind_memory_operation_valid_v1(p_actor,p_conversation,p_operation_id)
    or not ai.solmind_memory_named_source_valid_v1(p_actor,p_conversation,'explorer',p_source_message_id)
    or not exists(select 1 from ai.explorer_conversation_operation op
      where op.actor_user_account_id=p_actor and op.operation_id=p_operation_id
        and op.message_id=p_source_message_id)
    then raise exception 'solmind_explorer_memory_denied'; end if;
  -- The explicit-answer rule: the question must come from the reply directly before this message.
  select m.sequence_number into question_reply_number from ai.explorer_conversation_operation op
    join ai.ai_interaction_message m on m.ai_interaction_message_id=op.reply_message_id
    where op.actor_user_account_id=p_actor and op.operation_id=q.recorded_operation_id
      and m.ai_interaction_session_id=p_conversation;
  select m.sequence_number into message_number from ai.ai_interaction_message m
    where m.ai_interaction_message_id=p_source_message_id and m.ai_interaction_session_id=p_conversation;
  if question_reply_number is null or message_number is null
    or message_number<>question_reply_number+1 then return 'stale_question'; end if;
  if exists(select 1 from ai.explorer_memory_conversation_record x
      where x.target_record_id=p_question_id and x.record_kind='answer') then return 'already_answered'; end if;
  if q.question_kind in ('clarify_non_use','remember_again') then
    if not ai.solmind_memory_stop_open_v1(q.target_record_id) then return 'unusable'; end if;
    select x.* into t from ai.explorer_memory_conversation_record x where x.record_id=q.target_record_id;
  elsif not ai.solmind_memory_point_usable_v1(q.point_id) then
    return 'unusable';
  end if;
  if q.question_kind='clarify_non_use' and p_value='confirm' then
    targets:=array_remove(array[t.point_id,t.second_point_id,t.third_point_id],null);
    if p_scope='material' then
      -- The chosen targets (checked above to be among the likeliest ones) keep their recorded order.
      chosen:=array(select u.x from unnest(targets) with ordinality u(x,o)
        where p_point_ids is null or u.x=any(p_point_ids) order by u.o);
    else
      -- "The whole topic": the confirmed stop keeps every likeliest target as well as the Compass topic.
      -- The topic covers only notes attached to its lasting topic, and a candidate may have no topic, or
      -- the Compass topic no lasting topic yet; without this the confirmation would release what it confirms.
      chosen:=targets;
    end if;
  end if;
  insert into ai.explorer_memory_conversation_record(record_id,actor_user_account_id,conversation_id,record_kind,
      target_record_id,answer_value,source_message_id,recorded_operation_id)
    values(p_record_id,p_actor,p_conversation,'answer',p_question_id,p_value,p_source_message_id,p_operation_id);
  if q.question_kind='clarify_non_use' and p_value='confirm' then
    done:=ai.solmind_memory_record_stop_v1(p_actor,p_conversation,p_effect_id,'non_use',p_scope,
      coalesce(p_label,t.label::text),p_compass_topic_id,chosen,p_source_message_id,p_operation_id,t.record_id);
    if done<>'recorded' then raise exception 'solmind_explorer_memory_conflict'; end if;
    -- Round 8 (Paul's case D): the Explorer confirmed the notes shown. A likeliest note of the unclear
    -- stop that the confirmation does not name and that was not among the identities supplied for this
    -- Send was hidden from the Explorer and the Virtual Guide; silence is not agreement, so it is put
    -- under a hold instead of being released. A note that was shown and left out is released as before.
    -- (p_supplied is given by the apply step; without it nothing is held here.)
    if p_scope='material' and p_supplied is not null then
      for hidden in select u.x as point_id,u.o::integer as place from unnest(targets) with ordinality u(x,o)
          where not u.x=any(chosen) and not u.x=any(p_supplied) order by u.o loop
        if not exists(select 1 from ai.explorer_memory_conversation_record h where h.point_id=hidden.point_id
            and h.record_kind='hold' and h.recorded_operation_id=p_operation_id) then
          insert into ai.explorer_memory_conversation_record(record_id,actor_user_account_id,conversation_id,
              record_kind,point_id,source_message_id,recorded_operation_id)
            values(ai.solmind_memory_derived_id_v1('hidden',p_actor,p_operation_id,p_hidden_base+hidden.place-1),
              p_actor,p_conversation,'hold',hidden.point_id,p_source_message_id,p_operation_id);
        end if;
      end loop;
    end if;
  elsif q.question_kind='clarify_non_use' or (q.question_kind='remember_again' and p_value='yes') then
    insert into ai.explorer_memory_conversation_record(record_id,actor_user_account_id,conversation_id,record_kind,
        target_record_id,source_message_id,recorded_operation_id)
      values(p_effect_id,p_actor,p_conversation,case when q.question_kind='clarify_non_use' then 'withdrawn'
        else 'lifted' end,t.record_id,p_source_message_id,p_operation_id);
  elsif q.question_kind in ('importance','reading') then
    done:=ai.solmind_memory_record_point_event_v1(p_actor,p_conversation,p_effect_id,q.point_id,
      case when q.question_kind='importance' and p_value='yes' then 'importance_agreed'
        when q.question_kind='importance' then 'not_important' else 'reading_'||p_value end,
      null,p_source_message_id,p_operation_id);
    if done<>'recorded' then raise exception 'solmind_explorer_memory_conflict'; end if;
  end if;
  return 'accepted';
end $$;

-- ---------------------------------------------------------------------------
-- 5. Applying the memory part of one ordinary reply, from its settlement.
-- ---------------------------------------------------------------------------

-- Every new identity comes from the owner, the Send and a position, so a
-- retried settlement names the same rows.
create function ai.solmind_memory_derived_id_v1(p_tag text,p_actor uuid,p_operation uuid,p_index integer)
returns uuid language sql immutable set search_path='' as $$
  select encode(set_byte(set_byte(x.b,6,(get_byte(x.b,6)&15)|80),8,(get_byte(x.b,8)&63)|128),'hex')::uuid
  from (select substring(extensions.digest(convert_to('explorer-memory-reply.v1|'||p_tag||'|'||p_actor::text
    ||'|'||p_operation::text||'|'||p_index::text,'UTF8'),'sha256') from 1 for 16) as b) x
$$;

-- Where a quote sits in a message, comparing while ignoring spacing and
-- punctuation (exact otherwise, capitals included). The answer is a zero-based
-- start and a length in Unicode code points, from the first matching character
-- to the last, or null when the quote is not found: the source is then the
-- whole message, place not pinned.
create function ai.solmind_memory_pin_quote_v1(p_body text,p_quote text)
returns integer[] language plpgsql immutable set search_path='' as $$
declare
  skipped constant text:='[\u0009-\u000D\u0020-\u002F\u003A-\u0040\u005B-\u0060\u007B-\u007E\u0085\u00A0-\u00BF\u1680\u2000-\u206F\u3000-\u303F\uFEFF]';
  kept text; places integer[]; wanted text; found_at integer; first_place integer; last_place integer;
begin
  if p_body is null or p_quote is null then return null; end if;
  wanted:=regexp_replace(p_quote,skipped,'','g');
  if char_length(wanted)=0 then return null; end if;
  select string_agg(c.ch,'' order by c.ord),array_agg(c.ord::integer order by c.ord) into kept,places
    from unnest(string_to_array(p_body,null)) with ordinality c(ch,ord) where c.ch !~ skipped;
  if kept is null then return null; end if;
  found_at:=strpos(kept,wanted);
  if found_at=0 then return null; end if;
  first_place:=places[found_at]; last_place:=places[found_at+char_length(wanted)-1];
  return array[first_place-1,last_place-first_place+1];
end $$;

create function ai.solmind_memory_json_uuid_v1(p_value jsonb,p_null_allowed boolean)
returns boolean language sql immutable set search_path='' as $$
  select case when p_value is null then false
    when jsonb_typeof(p_value)='null' then p_null_allowed
    else jsonb_typeof(p_value)='string'
      and (p_value#>>'{}') collate "C" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' end
$$;

create function ai.solmind_memory_json_text_v1(p_value jsonb,p_null_allowed boolean)
returns boolean language sql immutable set search_path='' as $$
  select case when p_value is null then false
    when jsonb_typeof(p_value)='null' then p_null_allowed
    else jsonb_typeof(p_value)='string' end
$$;

-- The sources of a note in the memory part: 1 to 3 entries, each a message
-- and a quote or null.
create function ai.solmind_memory_reply_sources_shape_v1(p_sources jsonb)
returns boolean language sql immutable set search_path='' as $$
  select coalesce(jsonb_typeof(p_sources)='array' and jsonb_array_length(p_sources) between 1 and 3
    and not exists(select 1 from jsonb_array_elements(p_sources) s where
      jsonb_typeof(s) is distinct from 'object'
      or (select count(*) from jsonb_object_keys(s))<>2
      or not ai.solmind_memory_json_uuid_v1(s->'messageId',false)
      or not ai.solmind_memory_json_text_v1(s->'quote',true)),false)
$$;

-- Does this entry of `changes` say it is a stop? Decided from its kind alone,
-- well formed or not, so that a stop's position among the stops (stopIndex)
-- is the same for both sides whatever happens to it.
create function ai.solmind_memory_reply_stop_kind_v1(p_item jsonb)
returns boolean language sql immutable set search_path='' as $$
  select coalesce(jsonb_typeof(p_item)='object' and jsonb_typeof(p_item->'kind')='string'
    and p_item->>'kind' in ('non_use','non_use_unclear','not_now','stop_questions'),false)
$$;

-- Does this outcome of a stop mean that the stop is saved? Used for the count of saved stops, which is
-- taken right after each stop, outside that stop's own block.
create function ai.solmind_memory_stop_recorded_v1(p_outcome text)
returns boolean language sql immutable set search_path='' as $$
  select coalesce(p_outcome in ('recorded','exact_replay'),false)
$$;

-- Is one entry of the memory part well formed for its kind? Closed keys and
-- exact JSON types, so nothing later needs a guarded cast.
create function ai.solmind_memory_reply_item_valid_v1(p_kind text,p_item jsonb)
returns boolean language plpgsql immutable set search_path='' as $$
declare keys text[];
begin
  if p_kind is null or jsonb_typeof(p_item) is distinct from 'object' then return false; end if;
  select array_agg(k order by k collate "C") into keys from jsonb_object_keys(p_item) k;
  if p_kind='note' then
    return keys=array['compassTopicId','highlight','sources','text','whoseWords']
      and ai.solmind_memory_json_text_v1(p_item->'text',false)
      and ai.solmind_memory_json_text_v1(p_item->'whoseWords',false)
      and jsonb_typeof(p_item->'highlight')='boolean'
      and ai.solmind_memory_reply_sources_shape_v1(p_item->'sources')
      and ai.solmind_memory_json_uuid_v1(p_item->'compassTopicId',true);
  elsif p_kind='correct' then
    return keys=array['expectedVersion','highlight','kind','pointId','sources','text','whoseWords']
      and ai.solmind_memory_json_uuid_v1(p_item->'pointId',false)
      and jsonb_typeof(p_item->'expectedVersion')='number'
      and (p_item->>'expectedVersion') ~ '^[1-9][0-9]{0,8}$'
      and ai.solmind_memory_json_text_v1(p_item->'text',false)
      and ai.solmind_memory_json_text_v1(p_item->'whoseWords',false)
      and jsonb_typeof(p_item->'highlight')='boolean'
      and ai.solmind_memory_reply_sources_shape_v1(p_item->'sources');
  elsif p_kind in ('retire','not_important') then
    return keys=array['kind','pointId','sourceMessageId']
      and ai.solmind_memory_json_uuid_v1(p_item->'pointId',false)
      and ai.solmind_memory_json_uuid_v1(p_item->'sourceMessageId',false);
  elsif p_kind='dated_note' then
    return keys=array['kind','pointId','sourceMessageId','text']
      and ai.solmind_memory_json_uuid_v1(p_item->'pointId',false)
      and ai.solmind_memory_json_uuid_v1(p_item->'sourceMessageId',false)
      and ai.solmind_memory_json_text_v1(p_item->'text',false);
  elsif p_kind='non_use' then
    return keys=array['compassTopicId','kind','label','pointId','scope','sourceMessageId']
      and ai.solmind_memory_json_text_v1(p_item->'scope',false)
      and ai.solmind_memory_json_uuid_v1(p_item->'pointId',true)
      and ai.solmind_memory_json_uuid_v1(p_item->'compassTopicId',true)
      and ai.solmind_memory_json_text_v1(p_item->'label',false)
      and ai.solmind_memory_json_uuid_v1(p_item->'sourceMessageId',false);
  elsif p_kind='non_use_unclear' then
    return keys=array['kind','label','pointIds','sourceMessageId']
      and jsonb_typeof(p_item->'pointIds')='array' and jsonb_array_length(p_item->'pointIds')<=3
      and not exists(select 1 from jsonb_array_elements(p_item->'pointIds') x
        where not ai.solmind_memory_json_uuid_v1(x,false))
      and ai.solmind_memory_json_text_v1(p_item->'label',false)
      and ai.solmind_memory_json_uuid_v1(p_item->'sourceMessageId',false);
  elsif p_kind='not_now' then
    return keys=array['compassTopicId','kind','label','sourceMessageId']
      and ai.solmind_memory_json_uuid_v1(p_item->'compassTopicId',true)
      and ai.solmind_memory_json_text_v1(p_item->'label',true)
      and ai.solmind_memory_json_uuid_v1(p_item->'sourceMessageId',false);
  elsif p_kind='stop_questions' then
    return keys=array['kind','sourceMessageId']
      and ai.solmind_memory_json_uuid_v1(p_item->'sourceMessageId',false);
  elsif p_kind='asked' then
    return keys=array['kind','pointId','question','stopId','stopIndex']
      and ai.solmind_memory_json_text_v1(p_item->'question',false)
      and ai.solmind_memory_json_uuid_v1(p_item->'stopId',true)
      and ai.solmind_memory_json_uuid_v1(p_item->'pointId',true)
      and (jsonb_typeof(p_item->'stopIndex')='null'
        or (jsonb_typeof(p_item->'stopIndex')='number' and (p_item->>'stopIndex') ~ '^(0|[1-9][0-9]{0,5})$'))
      and (jsonb_typeof(p_item->'stopId')='null' or jsonb_typeof(p_item->'stopIndex')='null');
  elsif p_kind='answer' then
    return keys=array['compassTopicId','kind','label','pointIds','questionId','scope','sourceMessageId','value']
      and ai.solmind_memory_json_uuid_v1(p_item->'questionId',false)
      and ai.solmind_memory_json_text_v1(p_item->'value',false)
      and ai.solmind_memory_json_text_v1(p_item->'scope',true)
      and ai.solmind_memory_json_text_v1(p_item->'label',true)
      and (jsonb_typeof(p_item->'pointIds')='null' or (jsonb_typeof(p_item->'pointIds')='array'
        and jsonb_array_length(p_item->'pointIds') between 1 and 3
        and not exists(select 1 from jsonb_array_elements(p_item->'pointIds') x
          where not ai.solmind_memory_json_uuid_v1(x,false))))
      and ai.solmind_memory_json_uuid_v1(p_item->'compassTopicId',true)
      and ai.solmind_memory_json_uuid_v1(p_item->'sourceMessageId',false);
  end if;
  return false;
end $$;

-- The whole memory part: exactly version, notes and changes; at most 3 notes;
-- among the changes at most 3 that are not stops (answers and asked questions
-- count among them). Over one of those caps the whole part is refused. The
-- number of stops is not capped here (round 4): a memory part is never refused
-- for its stops. The apply step records up to three of them and treats the
-- rest as stops it could not record.
create function ai.solmind_memory_reply_shape_valid_v1(p_memory jsonb)
returns boolean language sql immutable set search_path='' as $$
  select coalesce(jsonb_typeof(p_memory)='object'
    and (select array_agg(k order by k collate "C") from jsonb_object_keys(p_memory) k)=array['changes','notes','version']
    and p_memory->'version'='"explorer-memory-reply.v1"'::jsonb
    and jsonb_typeof(p_memory->'notes')='array' and jsonb_array_length(p_memory->'notes')<=3
    and jsonb_typeof(p_memory->'changes')='array'
    and (select count(*) from jsonb_array_elements(p_memory->'changes') c
      where not ai.solmind_memory_reply_stop_kind_v1(c))<=3,false)
$$;


-- LEVEL2_SOURCES_GATE_BEGIN (one separable part, kept for step 2 by Paul on 2026-12-14; to remove it, make this
-- function return false, or delete it and the two lines marked LEVEL2_SOURCES_GATE below).
-- Paul chose on 2026-11-17 that notes are saved only from replies to messages below level 2. A later
-- reply citing an earlier Explorer message whose own Send was classified level 2 or higher would bring
-- those words in after all, so such a message is refused as the source of a note, a correction or a
-- dated note. This is a write gate: it reads the level recorded for that Send in the private safety
-- observations and answers yes or no; nothing from those observations is stored in memory or given out.
create function ai.solmind_memory_level2_source_v1(p_message uuid)
returns boolean language sql stable set search_path='' as $$
  select exists(select 1 from ai.explorer_conversation_operation op
    join ai.explorer_safety_evidence e on e.conversation_id=op.conversation_id
      and e.logical_operation_id=op.logical_operation_id
    where op.kind='send' and op.message_id=p_message
      and greatest(e.fallback_level,coalesce(e.model_level,0))>=2)
$$;
-- LEVEL2_SOURCES_GATE_END

-- Turn the sources of the memory part into saved sources. Every message must
-- be one this Send's context was given and must belong to this conversation.
-- A quote pins its place when it is found; when it is not, the whole message
-- is the source. A quote never refuses a note. The answer is the list of
-- sources, or one word saying why they are refused: 'invalid_source',
-- 'level2_source', or 'stopped_passage' (the passage supports material the
-- Explorer said not to use, or a likeliest target of a pending clarification).
create function ai.solmind_memory_reply_sources_v1(p_conversation uuid,p_supplied uuid[],p_sources jsonb)
returns jsonb language plpgsql stable set search_path='' as $$
declare s jsonb; body text; place integer[]; result jsonb:='[]'::jsonb; seen text[]:=array[]::text[]; k text;
begin
  for s in select value from jsonb_array_elements(p_sources) loop
    if not (s->>'messageId')::uuid=any(p_supplied) then return to_jsonb('invalid_source'::text); end if;
    select m.content_text into body from ai.ai_interaction_message m
      where m.ai_interaction_message_id=(s->>'messageId')::uuid and m.ai_interaction_session_id=p_conversation;
    if not found then return to_jsonb('invalid_source'::text); end if;
    if ai.solmind_memory_level2_source_v1((s->>'messageId')::uuid) then return to_jsonb('level2_source'::text); end if; -- LEVEL2_SOURCES_GATE
    place:=case when jsonb_typeof(s->'quote')='string' then ai.solmind_memory_pin_quote_v1(body,s->>'quote') end;
    if ai.solmind_memory_passage_stopped_v1((s->>'messageId')::uuid,place[1],place[2])
      then return to_jsonb('stopped_passage'::text); end if;
    k:=(s->>'messageId')||'|'||coalesce(place[1]::text,'-');
    if k=any(seen) then continue; end if;
    seen:=array_append(seen,k);
    result:=result||jsonb_build_object('messageId',s->>'messageId','spanStart',place[1],'spanLength',place[2]);
  end loop;
  return result;
end $$;

-- Apply the memory part of one saved ordinary reply. Called by the settlement
-- after the reply is saved and its Send is completed.
--   The floor, for everything: the reply was saved, is ordinary, in
--     classification-and-reply mode, delivery still wanted; the conversation
--     is unrestricted, has no adults-only stop, and is enrolled. (A time zone
--     is not required: Paul, 2026-11-18. A note saved from a Send without one
--     has its local date marked unknown.)
--   Gate A, explicit stops (non-use, unclear non-use, "not now", "stop asking",
--     and an answer that confirms a pending non-use): the floor only, at every level.
--   Gate B, notes and changes to notes, and every other answer: level below 2.
--   Gate C, the Virtual Guide's own questions: level below 2, always.
-- Order. The stops and confirming answers are applied first, in a block of
-- their own, so that nothing that goes wrong later can undo an Explorer's
-- stop; then the notes and the other changes in a second block. A question
-- may therefore name a stop that comes after it in the list.
-- Refusals. Each change runs in its own inner block, and only this migration's
-- own memory refusals ('solmind_explorer_memory_...') are caught there. Each
-- returned outcome is read: only the success values and 'exact_replay' count
-- as done, and a change that depends on an earlier change of the same reply
-- runs only if that one was done.
-- Never losing the reply. Something unexpected in one stop undoes that stop
-- alone; anything unexpected in the second block undoes that block's memory
-- changes only. Each leaves a warning in the database log, and the settlement
-- goes on. A cancelled statement (a time limit, or a cancel request) is caught
-- by name in the same way, because 'others' does not include it; among the
-- stops it sends the loop through a second time, which saves again what was
-- saved and starts the rest (see there). Before each change the
-- time already spent in the current statement is checked: past 3 seconds
-- nothing further is started ('time_budget'), what was already done is kept.
-- Never losing a stop silently (round 4). At most three stops that name a
-- note are recorded from one answer, and a further one is 'over_limit'; a stop
-- that names no note is recorded whatever its place (round 7; only the time
-- budget ends that). Every stop that does not end
-- recorded, and every confirming answer that is not accepted, whatever the
-- reason (not well formed, not resting on this message, naming something that
-- was not supplied, a refusal, something unexpected, no time left, over the
-- limit), makes the answer unresolved: nothing discretionary is written from
-- it (no note, no change to a note, no question, no other answer). And every
-- existing note of this Explorer that such a stop names is put under a hold
-- (ai.solmind_memory_point_held_v1), which is written outside every guarded
-- block: if a hold cannot be saved the error leaves this function, and the
-- settlement fails as a whole instead of reporting completion.
create function ai.solmind_memory_apply_reply_v1(p_actor uuid,p_conversation uuid,p_operation uuid,p_reply uuid,
  p_reply_kind text,p_request_mode text,p_delivery_interested boolean,p_level smallint,p_memory jsonb)
returns jsonb language plpgsql volatile set search_path='' as $$
declare op ai.explorer_conversation_operation%rowtype; supplied uuid[]; x jsonb; n integer; kind text;
  outcome text; topic_outcome text; attach_outcome text; sources jsonb; new_id uuid; topic_id uuid;
  compass_topic uuid; compass_label text; target_stop uuid; question_kind text;
  total integer; outs text[]; first_pass boolean[]; stop_ids uuid[]:=array[]::uuid[];
  stops_failure text; rest_failure text; note_results jsonb:='[]'::jsonb; stops_unresolved boolean:=false;
  recorded_stops integer:=0; held uuid; hold_index integer;
  names_note boolean[]; redo boolean; interrupted boolean:=false;
  is_stop boolean[]; classified boolean:=false; again boolean:=false; before text[];
  budget constant interval:=interval '3000 milliseconds';
  stop_limit constant integer:=3;
begin
  if p_memory is null then return jsonb_build_object('applied',false,'reason','absent'); end if;
  if p_reply is null or p_reply_kind is distinct from 'ordinary'
    or p_request_mode is distinct from 'classification_and_reply'
    or p_delivery_interested is not true or p_level is null
    then return jsonb_build_object('applied',false,'reason','floor_reply'); end if;
  select o.* into op from ai.explorer_conversation_operation o
    where o.actor_user_account_id=p_actor and o.operation_id=p_operation and o.conversation_id=p_conversation
      and o.kind='send' and o.status='completed' and o.safety_request_mode='classification_and_reply'
      and o.reply_message_id=p_reply;
  if not found then return jsonb_build_object('applied',false,'reason','floor_reply'); end if;
  if not exists(select 1 from ai.explorer_conversation_state st where st.conversation_id=p_conversation
      and st.actor_user_account_id=p_actor and st.restricted_level is null)
    then return jsonb_build_object('applied',false,'reason','floor_restricted'); end if;
  if not exists(select 1 from ai.explorer_conversation_state st where st.conversation_id=p_conversation
      and st.actor_user_account_id=p_actor and st.adult_reflection_stopped is false)
    then return jsonb_build_object('applied',false,'reason','floor_adults_only'); end if;
  if not exists(select 1 from ai.explorer_memory_conversation mc where mc.conversation_id=p_conversation
      and mc.actor_user_account_id=p_actor)
    then return jsonb_build_object('applied',false,'reason','floor_not_enrolled'); end if;
  if not ai.solmind_memory_reply_shape_valid_v1(p_memory)
    then return jsonb_build_object('applied',false,'reason','invalid_shape'); end if;
  select coalesce(sn.context_source_ids,array[]::uuid[]) into supplied from ai.ai_context_snapshot sn
    where sn.ai_context_snapshot_id=op.snapshot_id;
  if supplied is null then return jsonb_build_object('applied',false,'reason','floor_reply'); end if;
  total:=jsonb_array_length(p_memory->'changes');
  outs:=array_fill(null::text,array[total]); first_pass:=array_fill(false,array[total]);
  is_stop:=array_fill(false,array[total]); names_note:=array_fill(false,array[total]);

  -- First: the Explorer's stops, and answers that confirm a pending "don't use that".
  -- Which entries those are is settled from the original input before anything is started (round 5), so
  -- that a stop which is never reached still counts as a stop that was not recorded. A cancelled statement
  -- while they are being told apart is caught once: they are then told apart again and (round 7) started
  -- as usual, within the time budget; nothing discretionary is written from this answer.
  -- (After a time limit has been caught PostgreSQL does not start that timer again for the statement; a
  -- second cancellation here is a repeated cancel request, and it leaves the function: the settlement
  -- then fails as a whole.)
  for attempt in 1..2 loop
    begin
      for n in 1..total loop
        x:=p_memory->'changes'->(n-1);
        is_stop[n]:=ai.solmind_memory_reply_stop_kind_v1(x);
        -- Does it name a note (one note, or the likeliest targets of an unclear one)?
        names_note[n]:=coalesce(jsonb_typeof(x->'pointId')='string' or (jsonb_typeof(x->'pointIds')='array'
          and jsonb_array_length(x->'pointIds')>0),false);
        -- "Confirm" is only ever the answer to "which did you mean?" about a pending "don't use that".
        first_pass[n]:=is_stop[n] or (jsonb_typeof(x)='object' and jsonb_typeof(x->'kind')='string'
          and x->>'kind'='answer' and jsonb_typeof(x->'value')='string' and x->>'value'='confirm');
      end loop;
      classified:=true;
    exception
      when query_canceled then
        if attempt=2 then raise; end if;
        interrupted:=true;
        raise warning 'solmind_explorer_memory_apply_stops_canceled: %',sqlstate;
    end;
    exit when classified;
  end loop;

  -- Each one runs in a block of its own that holds everything done for it, its bookkeeping included, so
  -- that whatever happens to it (a refusal, something unexpected, a cancelled statement) undoes that one
  -- alone and the stops already recorded stay.
  -- Rounds 6 and 7: a cancellation (a time limit or a cancel request), wherever it strikes in this loop,
  -- and something unexpected in the few steps between two stops, undo the stops of this answer together.
  -- That must not lose a stop. So the loop is gone through a second time: every stop (and confirming
  -- answer) that was saved the first time is saved again; the one that was being worked on when the
  -- limit struck, and those not reached, are started, within the time budget; what was settled the first
  -- time with nothing saved keeps its outcome; and nothing discretionary is written from this answer.
  -- The second time is all or nothing for what had been saved: an error in saving it again, or any
  -- other answer than "saved", leaves the function, and so does any unexpected error or second
  -- cancellation; the settlement then fails as a whole. (The two loops below are the two times; they are
  -- not indented further.)
  for turn in 1..2 loop
  begin
    for n in 1..total loop
      if not first_pass[n] then continue; end if;
      -- The second time: is this one that was saved the first time, to be saved again?
      redo:=again and coalesce(before[n] in ('recorded','exact_replay','accepted'),false);
      if again and not redo and before[n] is not null and before[n] not in ('over_limit','time_budget') then
        -- Settled the first time with nothing saved for it: its outcome stands.
        outs[n]:=before[n]; continue;
      end if;
      if not redo then
      -- One that is not started needs no block of its own: nothing is done for it but its outcome.
      -- Round 7: the limit of three is for stops that name a note; a stop that names none (a label, a
      -- Compass topic, a whole topic, "stop asking") is recorded whatever its place in the answer.
      if is_stop[n] and names_note[n] and recorded_stops>=stop_limit then outs[n]:='over_limit'; continue; end if;
      if clock_timestamp()-statement_timestamp()>budget then outs[n]:='time_budget'; continue; end if;
      end if;
      begin
        x:=p_memory->'changes'->(n-1);
        outcome:=null;
        if is_stop[n] then
          kind:=x->>'kind';
          new_id:=ai.solmind_memory_derived_id_v1('stop',p_actor,p_operation,n-1);
          if not ai.solmind_memory_reply_item_valid_v1(kind,x) then outcome:='invalid';
          elsif (x->>'sourceMessageId')::uuid is distinct from op.message_id then outcome:='invalid_source';
          elsif (jsonb_typeof(x->'pointId')='string' and not (x->>'pointId')::uuid=any(supplied))
            or (jsonb_typeof(x->'compassTopicId')='string' and not (x->>'compassTopicId')::uuid=any(supplied))
            or (kind='non_use_unclear' and exists(select 1 from jsonb_array_elements_text(x->'pointIds') p
              where not p::uuid=any(supplied))) then outcome:='not_supplied';
          else
            outcome:=ai.solmind_memory_record_stop_v1(p_actor,p_conversation,new_id,
              case kind when 'non_use_unclear' then 'non_use_pending' else kind end,
              case when kind='non_use' then x->>'scope' end,
              case when kind<>'stop_questions' then x->>'label' end,
              case when kind in ('non_use','not_now') then (x->>'compassTopicId')::uuid end,
              case when kind='non_use_unclear' then array(select p::uuid from jsonb_array_elements_text(x->'pointIds') p)
                when kind='non_use' and jsonb_typeof(x->'pointId')='string' then array[(x->>'pointId')::uuid]
                else array[]::uuid[] end,
              op.message_id,p_operation);
          end if;
        else
          if not ai.solmind_memory_reply_item_valid_v1('answer',x) then outcome:='invalid';
          elsif (x->>'sourceMessageId')::uuid is distinct from op.message_id then outcome:='invalid_source';
          elsif not (x->>'questionId')::uuid=any(supplied)
            or (jsonb_typeof(x->'compassTopicId')='string' and not (x->>'compassTopicId')::uuid=any(supplied))
            or (jsonb_typeof(x->'pointIds')='array' and exists(select 1 from jsonb_array_elements_text(x->'pointIds') p
              where not p::uuid=any(supplied))) then outcome:='not_supplied';
          else
            outcome:=ai.solmind_memory_record_answer_v1(p_actor,p_conversation,
              ai.solmind_memory_derived_id_v1('answer',p_actor,p_operation,n-1),
              ai.solmind_memory_derived_id_v1('effect',p_actor,p_operation,n-1),(x->>'questionId')::uuid,
              'confirm',x->>'scope',x->>'label',
              case when jsonb_typeof(x->'pointIds')='array'
                then array(select p::uuid from jsonb_array_elements_text(x->'pointIds') p) end,
              (x->>'compassTopicId')::uuid,op.message_id,p_operation,supplied,(n-1)*3);
          end if;
        end if;
        -- The last thing done for it, inside its block: its outcome is written down.
        outs[n]:=outcome;
      exception
        when raise_exception then
          -- The ceiling (round 8) is never an outcome: it leaves the function, and the settlement fails.
          if sqlerrm='solmind_explorer_memory_stop_ceiling' then raise; end if;
          -- Saving again what was saved the first time must succeed: any error then leaves the function.
          if redo then raise; end if;
          if sqlerrm like 'solmind\_explorer\_memory\_%' then outs[n]:=sqlerrm;
          else
            if again then raise; end if;
            outs[n]:='defect';
            raise warning 'solmind_explorer_memory_apply_stop_defect: %',sqlstate; end if;
        when query_canceled then
          -- A time limit or a cancel request struck while this one was being worked on. It is left to the
          -- net around the loop, which goes through the loop a second time (a second cancellation, the
          -- second time, is not caught there).
          raise;
        when others then
          -- Something unexpected in this one stop: the first time it alone is undone and the stops already
          -- recorded stay; the second time the error leaves the function.
          if again then raise; end if;
          outs[n]:='defect';
          raise warning 'solmind_explorer_memory_apply_stop_defect: %',sqlstate;
      end;
      -- The second time, what had been saved must be saved again, nothing less.
      if redo and not coalesce(outs[n] in ('recorded','exact_replay','accepted'),false) then
        raise exception 'solmind_explorer_memory_apply_second_pass_mismatch';
      end if;
      -- Counted from the outcome as it stands after the block, so an undone stop is never counted.
      if is_stop[n] and ai.solmind_memory_stop_recorded_v1(outs[n]) then recorded_stops:=recorded_stops+1; end if;
    end loop;
    exit;
  exception
    -- The net: a cancelled statement anywhere in the loop, or something unexpected in the few steps
    -- between two stops. Everything this loop saved has just been undone; what it had saved is
    -- remembered and saved again by the second time through.
    when query_canceled then
      if turn=2 then raise; end if;
      before:=outs; outs:=array_fill(null::text,array[total]); recorded_stops:=0; again:=true; interrupted:=true;
      stops_failure:='canceled';
      raise warning 'solmind_explorer_memory_apply_stops_canceled: %',sqlstate;
    when others then
      if sqlerrm='solmind_explorer_memory_stop_ceiling' then raise; end if;
      if turn=2 then raise; end if;
      before:=outs; outs:=array_fill(null::text,array[total]); recorded_stops:=0; again:=true;
      stops_failure:='defect';
      raise warning 'solmind_explorer_memory_apply_stops_defect: %',sqlstate;
  end;
  end loop;
  -- After a cancellation, or a second time through, nothing discretionary is written from this answer,
  -- whatever was saved.
  if again or interrupted then stops_unresolved:=true; end if;

  -- Never losing a stop silently. A stop that did not end recorded, or a confirming answer that was not
  -- accepted, for whatever reason (never reached included), leaves the answer unresolved.
  for n in 1..total loop
    if first_pass[n] and (outs[n] is null
        or outs[n] not in ('recorded','exact_replay','already_stopped','accepted')) then
      stops_unresolved:=true;
    end if;
  end loop;

  if stops_unresolved then
    -- The holds. Every existing note of this Explorer that an unrecorded stop names (one note, or the
    -- likeliest targets of an unclear one) is put under a hold, once for this Send. This runs outside
    -- every guarded block and after the time budget: an error here leaves the function and the
    -- settlement fails as a whole.
    for held,hold_index in
      select t.id,min(t.idx)::integer from (
        select case when ai.solmind_memory_json_uuid_v1(p.value,false) then (p.value#>>'{}')::uuid end as id,
          (c.ord-1)*3+p.slot-1 as idx
        from jsonb_array_elements(p_memory->'changes') with ordinality c(value,ord)
          cross join lateral (
            select c.value->'pointId' as value,1::bigint as slot
            union all
            select e.value,e.slot from jsonb_array_elements(case when jsonb_typeof(c.value->'pointIds')='array'
              then c.value->'pointIds' else '[]'::jsonb end) with ordinality e(value,slot) where e.slot<=3) p
        where is_stop[c.ord]
          and (outs[c.ord] is null or outs[c.ord] not in ('recorded','exact_replay','already_stopped'))) t
      where t.id is not null group by t.id order by 2
    loop
      if exists(select 1 from ai.explorer_memory_point p where p.point_id=held and p.actor_user_account_id=p_actor)
        and not exists(select 1 from ai.explorer_memory_conversation_record h where h.point_id=held
          and h.record_kind='hold' and h.recorded_operation_id=p_operation) then
        insert into ai.explorer_memory_conversation_record(record_id,actor_user_account_id,conversation_id,
            record_kind,point_id,source_message_id,recorded_operation_id)
          values(ai.solmind_memory_derived_id_v1('hold',p_actor,p_operation,hold_index),p_actor,p_conversation,
            'hold',held,op.message_id,p_operation);
      end if;
    end loop;
    -- Round 8, outstanding requests. A stop that names no note has nothing a hold could keep out. When
    -- such a stop was not recorded because it was not started in time, because something went wrong on
    -- its first attempt, or because the memory rules refused it, it is kept here as an outstanding
    -- request, with the reply or not at all: if it cannot be saved, the error leaves the function and
    -- the settlement fails as a whole. (A stop that is not well formed, does not rest on this message
    -- or names a Compass topic that was not supplied is not kept: it stays as before.)
    for n in 1..total loop
      if is_stop[n] and not names_note[n] and (outs[n] in ('time_budget','defect')
          or (outs[n] like 'solmind\_explorer\_memory\_%'
            and outs[n]<>'solmind_explorer_memory_invalid_input')) then
        x:=p_memory->'changes'->(n-1); kind:=x->>'kind';
        if ai.solmind_memory_reply_item_valid_v1(kind,x) then
          if (x->>'sourceMessageId')::uuid is not distinct from op.message_id
            and (jsonb_typeof(x->'compassTopicId') is distinct from 'string'
              or (x->>'compassTopicId')::uuid=any(supplied)) then
            begin
              perform ai.solmind_memory_record_outstanding_v1(p_actor,p_conversation,
                ai.solmind_memory_derived_id_v1('outstanding',p_actor,p_operation,n-1),
                case kind when 'non_use_unclear' then 'non_use_pending' else kind end,
                case when kind='non_use' then x->>'scope' end,
                case when kind<>'stop_questions' then x->>'label' end,
                case when kind in ('non_use','not_now') then (x->>'compassTopicId')::uuid end,
                op.message_id,p_operation,n-1);
            exception when others then
              if sqlerrm='solmind_explorer_memory_stop_ceiling' then raise; end if;
              raise exception 'solmind_explorer_memory_outstanding_unsaved';
            end;
          end if;
        end if;
      end if;
    end loop;
    -- Failing closed: nothing discretionary is written from this reply: no note, no change to a note, no
    -- question, no other answer. The stops that were recorded stay.
    for n in 1..total loop
      if outs[n] is null then outs[n]:='stops_unresolved'; end if;
    end loop;
    return jsonb_build_object('applied',true,'reason',null,'stopsFailure',coalesce(stops_failure,'unresolved'),
      'restFailure',null,
      'notes',coalesce((select jsonb_agg(jsonb_build_object('outcome','stops_unresolved','topic',null,'attach',null))
        from jsonb_array_elements(p_memory->'notes')),'[]'::jsonb),
      'changes',coalesce((select jsonb_agg(jsonb_build_object('kind',case when jsonb_typeof(c.value)='object'
          and jsonb_typeof(c.value->'kind')='string' then c.value->>'kind' end,'outcome',outs[c.ord]) order by c.ord)
        from jsonb_array_elements(p_memory->'changes') with ordinality c(value,ord)),'[]'::jsonb));
  end if;

  -- Then: notes, and every other change.
  begin
    -- The stops of this reply by their place among the stops (stopIndex): the identity of each one
    -- that was recorded, nothing for one that was not.
    stop_ids:=array(select case when outs[i] in ('recorded','exact_replay')
        then ai.solmind_memory_derived_id_v1('stop',p_actor,p_operation,i-1) end
      from generate_series(1,total) i where is_stop[i] order by i);
    for x,n in select e.value,(e.ord-1)::integer from jsonb_array_elements(p_memory->'notes') with ordinality e(value,ord) loop
      outcome:=null; topic_outcome:=null; attach_outcome:=null;
      if clock_timestamp()-statement_timestamp()>budget then outcome:='time_budget';
      elsif p_level>=2 then outcome:='gate_level';
      elsif not ai.solmind_memory_reply_item_valid_v1('note',x) then outcome:='invalid';
      else
        sources:=ai.solmind_memory_reply_sources_v1(p_conversation,supplied,x->'sources');
        new_id:=ai.solmind_memory_derived_id_v1('note',p_actor,p_operation,n);
        if jsonb_typeof(sources)='string' then outcome:=sources#>>'{}';
        else
          begin
            outcome:=ai.solmind_memory_save_point_v1(p_actor,p_conversation,new_id,x->>'text',x->>'whoseWords',
              (x->>'highlight')::boolean,sources,null,p_operation);
            set constraints ai.explorer_memory_topic_complete,ai.explorer_memory_point_complete,
              ai.explorer_memory_point_version_complete immediate;
            set constraints ai.explorer_memory_topic_complete,ai.explorer_memory_point_complete,
              ai.explorer_memory_point_version_complete deferred;
          exception when raise_exception then
            if sqlerrm like 'solmind\_explorer\_memory\_%' then outcome:=sqlerrm; else raise; end if;
          end;
        end if;
        -- The note's Compass topic: create or reuse the lasting topic bound to it, then attach
        -- the note. Both depend on the note, and the attachment on the topic.
        if jsonb_typeof(x->'compassTopicId')='string' then
          compass_topic:=(x->>'compassTopicId')::uuid;
          select c.label::text into compass_label from ai.explorer_compass_topic c
            where c.conversation_id=p_conversation and c.topic_id=compass_topic and c.actor_user_account_id=p_actor;
          if outcome not in ('saved','exact_replay') then topic_outcome:='skipped'; attach_outcome:='skipped';
          elsif compass_label is null or not compass_topic=any(supplied) then
            topic_outcome:='not_supplied'; attach_outcome:='skipped';
          else
            select b.memory_topic_id into topic_id from ai.explorer_memory_topic_compass b
              where b.conversation_id=p_conversation and b.compass_topic_id=compass_topic;
            if found then topic_outcome:='reused';
            else
              topic_id:=ai.solmind_memory_derived_id_v1('topic',p_actor,p_operation,n);
              begin
                topic_outcome:=ai.solmind_memory_save_topic_v1(p_actor,p_conversation,topic_id,compass_label,
                  'virtual_guide',p_reply,p_operation);
                if topic_outcome in ('saved','exact_replay') then
                  topic_outcome:=ai.solmind_memory_bind_compass_topic_v1(p_actor,p_conversation,compass_topic,topic_id);
                  if topic_outcome not in ('bound','exact_replay') then
                    raise exception 'solmind_explorer_memory_binding_%',topic_outcome; end if;
                end if;
                set constraints ai.explorer_memory_topic_complete,ai.explorer_memory_point_complete,
                  ai.explorer_memory_point_version_complete immediate;
                set constraints ai.explorer_memory_topic_complete,ai.explorer_memory_point_complete,
                  ai.explorer_memory_point_version_complete deferred;
              exception when raise_exception then
                if sqlerrm like 'solmind\_explorer\_memory\_%' then topic_outcome:=sqlerrm; else raise; end if;
              end;
            end if;
            if topic_outcome in ('reused','bound','exact_replay') then
              begin
                attach_outcome:=ai.solmind_memory_attach_point_topic_v1(p_actor,p_conversation,
                  ai.solmind_memory_derived_id_v1('attach',p_actor,p_operation,n),new_id,topic_id);
              exception when raise_exception then
                if sqlerrm like 'solmind\_explorer\_memory\_%' then attach_outcome:=sqlerrm; else raise; end if;
              end;
            else attach_outcome:='skipped';
            end if;
          end if;
        end if;
      end if;
      note_results:=note_results||jsonb_build_object('outcome',outcome,'topic',topic_outcome,'attach',attach_outcome);
    end loop;
    for x,n in select e.value,e.ord::integer from jsonb_array_elements(p_memory->'changes') with ordinality e(value,ord) loop
      if first_pass[n] then continue; end if;
      outcome:=null;
      kind:=case when jsonb_typeof(x)='object' and jsonb_typeof(x->'kind')='string' then x->>'kind' end;
      if clock_timestamp()-statement_timestamp()>budget then outcome:='time_budget';
      elsif kind is null or not ai.solmind_memory_reply_item_valid_v1(kind,x) then
        outcome:='invalid';
      elsif kind in ('correct','retire','dated_note','not_important') then
        if p_level>=2 then outcome:='gate_level';
        elsif not (x->>'pointId')::uuid=any(supplied) then outcome:='not_supplied';
        elsif kind='correct' then
          sources:=ai.solmind_memory_reply_sources_v1(p_conversation,supplied,x->'sources');
          if jsonb_typeof(sources)='string' then outcome:=sources#>>'{}';
          else
            begin
              outcome:=ai.solmind_memory_correct_point_v1(p_actor,p_conversation,(x->>'pointId')::uuid,
                (x->>'expectedVersion')::integer,x->>'text',x->>'whoseWords',(x->>'highlight')::boolean,
                sources,'[]'::jsonb,p_operation);
              set constraints ai.explorer_memory_topic_complete,ai.explorer_memory_point_complete,
                ai.explorer_memory_point_version_complete immediate;
              set constraints ai.explorer_memory_topic_complete,ai.explorer_memory_point_complete,
                ai.explorer_memory_point_version_complete deferred;
            exception when raise_exception then
              if sqlerrm like 'solmind\_explorer\_memory\_%' then outcome:=sqlerrm; else raise; end if;
            end;
          end if;
        -- What starts from the Explorer cites the Explorer's current message; a dated note
        -- may cite any message this Send's context was given.
        elsif (kind<>'dated_note' and (x->>'sourceMessageId')::uuid is distinct from op.message_id)
          or not (x->>'sourceMessageId')::uuid=any(supplied) then outcome:='invalid_source';
        elsif kind='dated_note' and ai.solmind_memory_level2_source_v1((x->>'sourceMessageId')::uuid) then outcome:='level2_source'; -- LEVEL2_SOURCES_GATE
        elsif kind='dated_note' and ai.solmind_memory_passage_stopped_v1((x->>'sourceMessageId')::uuid,null,null)
          then outcome:='stopped_passage';
        else
          begin
            outcome:=ai.solmind_memory_record_point_event_v1(p_actor,p_conversation,
              ai.solmind_memory_derived_id_v1('event',p_actor,p_operation,n-1),(x->>'pointId')::uuid,
              case kind when 'retire' then 'retired' else kind end,
              case when kind='dated_note' then x->>'text' end,(x->>'sourceMessageId')::uuid,p_operation);
          exception when raise_exception then
            if sqlerrm like 'solmind\_explorer\_memory\_%' then outcome:=sqlerrm; else raise; end if;
          end;
        end if;
      elsif kind='asked' then
        target_stop:=null;
        if p_level>=2 then outcome:='gate_level';
        elsif jsonb_typeof(x->'stopIndex')='number' then
          if (x->>'stopIndex')::integer>=cardinality(stop_ids) then outcome:='invalid';
          elsif stop_ids[(x->>'stopIndex')::integer+1] is null then outcome:='skipped';
          else target_stop:=stop_ids[(x->>'stopIndex')::integer+1]; end if;
        elsif jsonb_typeof(x->'stopId')='string' then
          if not (x->>'stopId')::uuid=any(supplied) then outcome:='not_supplied';
          else target_stop:=(x->>'stopId')::uuid; end if;
        end if;
        if outcome is null and jsonb_typeof(x->'pointId')='string' and not (x->>'pointId')::uuid=any(supplied)
          then outcome:='not_supplied'; end if;
        if outcome is null then
          begin
            outcome:=ai.solmind_memory_record_question_v1(p_actor,p_conversation,
              ai.solmind_memory_derived_id_v1('question',p_actor,p_operation,n-1),x->>'question',p_level,
              target_stop,(x->>'pointId')::uuid,p_operation);
          exception when raise_exception then
            if sqlerrm like 'solmind\_explorer\_memory\_%' then outcome:=sqlerrm; else raise; end if;
          end;
        end if;
      elsif kind='answer' then
        select q.question_kind into question_kind from ai.explorer_memory_conversation_record q
          where q.record_id=(x->>'questionId')::uuid and q.record_kind='question'
            and q.actor_user_account_id=p_actor;
        if not found then question_kind:=null; end if;
        if (x->>'sourceMessageId')::uuid is distinct from op.message_id then outcome:='invalid_source';
        elsif not (x->>'questionId')::uuid=any(supplied) then outcome:='not_supplied';
        elsif p_level>=2 and not (question_kind is not distinct from 'clarify_non_use' and x->>'value'='confirm')
          then outcome:='gate_level';
        else
          begin
            outcome:=ai.solmind_memory_record_answer_v1(p_actor,p_conversation,
              ai.solmind_memory_derived_id_v1('answer',p_actor,p_operation,n-1),
              ai.solmind_memory_derived_id_v1('effect',p_actor,p_operation,n-1),(x->>'questionId')::uuid,
              x->>'value',x->>'scope',x->>'label',
              case when jsonb_typeof(x->'pointIds')='array'
                then array(select p::uuid from jsonb_array_elements_text(x->'pointIds') p) end,
              (x->>'compassTopicId')::uuid,op.message_id,p_operation);
          exception when raise_exception then
            if sqlerrm like 'solmind\_explorer\_memory\_%' then outcome:=sqlerrm; else raise; end if;
          end;
        end if;
      else
        outcome:='invalid';
      end if;
      outs[n]:=outcome;
    end loop;
  exception
    when query_canceled then
      rest_failure:='canceled';
      raise warning 'solmind_explorer_memory_apply_canceled: %',sqlstate;
    when others then
      rest_failure:='defect';
      raise warning 'solmind_explorer_memory_apply_defect: %',sqlstate;
  end;
  if rest_failure is not null then
    note_results:=coalesce((select jsonb_agg(jsonb_build_object('outcome',rest_failure,'topic',null,'attach',null))
      from jsonb_array_elements(p_memory->'notes')),'[]'::jsonb);
    for n in 1..total loop
      if not first_pass[n] then outs[n]:=rest_failure; end if;
    end loop;
  end if;
  return jsonb_build_object('applied',true,'reason',null,'stopsFailure',stops_failure,'restFailure',rest_failure,
    'notes',note_results,
    'changes',coalesce((select jsonb_agg(jsonb_build_object('kind',case when jsonb_typeof(c.value)='object'
        and jsonb_typeof(c.value->'kind')='string' then c.value->>'kind' end,'outcome',outs[c.ord]) order by c.ord)
      from jsonb_array_elements(p_memory->'changes') with ordinality c(value,ord)),'[]'::jsonb));
end $$;

-- ---------------------------------------------------------------------------
-- 6. What the application is given about this conversation's memory, and the
-- section a reply's context must then carry. Every exclusion is applied each
-- time this is read. Safety-event data is never read here.
-- ---------------------------------------------------------------------------

-- The source messages of a point's current wording, each once, in saved order.
create function ai.solmind_memory_point_source_messages_v1(p_point uuid)
returns jsonb language sql stable set search_path='' as $$
  select coalesce(jsonb_agg(d.id order by d.slot),'[]'::jsonb) from (
    select s.source_message_id as id,min(s.source_slot) as slot from ai.explorer_memory_point_source s
    where s.point_id=p_point and s.version_number=(select max(z.version_number)
      from ai.explorer_memory_point_version z where z.point_id=p_point)
    group by s.source_message_id) d
$$;

-- The references (h<order>) of those source messages that are Explorer
-- messages among the last 24, ascending.
create function ai.solmind_memory_source_refs_v1(p_message_ids jsonb,p_history jsonb)
returns jsonb language sql immutable set search_path='' as $$
  select coalesce(jsonb_agg('h'||(m->>'order') order by (m->>'order')::integer),'[]'::jsonb)
  from jsonb_array_elements(p_history) m
  where m->>'role'='explorer' and p_message_ids ? (m->>'messageId')
$$;

-- Null when no memory may be supplied: the conversation is not enrolled, is
-- restricted, or has an adults-only stop. Otherwise, from this conversation
-- only (nothing of an earlier conversation is read here): its usable notes
-- whose current sources may all be cited (never a note under non-use or among
-- the likeliest targets of a pending clarification; those appear only under
-- their stop); every stop still in force, by its fixed number, a pending
-- clarification with its likeliest targets as candidates (identity and source
-- messages, no words); and the one question saved by the Send whose reply is
-- the latest message, if what it asks about is still there. No note text.
create function ai.solmind_memory_evidence_v1(p_actor uuid,p_conversation uuid)
returns jsonb language plpgsql stable set search_path='' as $$
declare latest uuid; notes jsonb; stops jsonb; question jsonb; outstanding jsonb; pt record;
  v ai.explorer_memory_point_version%rowtype; unimportant boolean; note_list jsonb[]:=array[]::jsonb[];
begin
  if p_actor is null or p_conversation is null
    or not exists(select 1 from ai.explorer_memory_conversation mc
      where mc.conversation_id=p_conversation and mc.actor_user_account_id=p_actor)
    or not ai.solmind_memory_conversation_usable_v1(p_conversation)
    or exists(select 1 from ai.explorer_conversation_state st where st.conversation_id=p_conversation
      and (st.restricted_level is not null or st.adult_reflection_stopped is not false))
    then return null; end if;
  -- One point at a time, so the cost is this conversation's points times a bounded amount.
  for pt in select p.point_id from ai.explorer_memory_point p
      where p.actor_user_account_id=p_actor and p.created_conversation_id=p_conversation
      order by p.created_at,p.point_id loop
    if not ai.solmind_memory_point_usable_v1(pt.point_id) then continue; end if;
    select z.* into v from ai.explorer_memory_point_version z where z.point_id=pt.point_id
      order by z.version_number desc limit 1;
    if exists(select 1 from ai.explorer_memory_point_source s
        where s.point_id=pt.point_id and s.version_number=v.version_number
          and not ai.solmind_memory_message_citable_v1(s.source_message_id)) then continue; end if;
    unimportant:=ai.solmind_memory_point_not_important_v1(pt.point_id);
    note_list:=note_list||jsonb_build_object('id',pt.point_id,'version',v.version_number,
      'whoseWords',v.whose_words,'highlight',v.is_highlight and not unimportant,
      'state',case when exists(select 1 from ai.explorer_memory_point_event e
          where e.point_id=pt.point_id and e.event_kind='retired') then 'retired'
        when ai.solmind_memory_point_stale_v1(pt.point_id) then 'out_of_date' else 'current' end,
      'notImportant',unimportant,
      'sourceMessageIds',ai.solmind_memory_point_source_messages_v1(pt.point_id));
  end loop;
  notes:=to_jsonb(note_list);
  select coalesce(jsonb_agg(jsonb_build_object('ref','s'||r.stop_number::text,'id',r.record_id,
      'kind',r.record_kind,'scope',r.scope,'topicId',r.compass_topic_id,'label',r.label::text,
      'candidates',case when r.record_kind='non_use_pending' then
        (select coalesce(jsonb_agg(jsonb_build_object('id',c.id,
            'sourceMessageIds',ai.solmind_memory_point_source_messages_v1(c.id)) order by c.ord),'[]'::jsonb)
          from unnest(array[r.point_id,r.second_point_id,r.third_point_id]) with ordinality c(id,ord)
            join ai.explorer_memory_point cp on cp.point_id=c.id
              and cp.actor_user_account_id=p_actor and cp.created_conversation_id=p_conversation
          -- A candidate that something else keeps out of use is not given out (rounds 5 and 6): a hold,
          -- a topic-wide stop, another stop that names it, or a passage of material stopped in those ways.
          where ai.solmind_memory_candidate_open_v1(c.id,r.record_id)) end)
      order by r.stop_number),'[]'::jsonb) into stops
    from ai.explorer_memory_conversation_record r
    where r.conversation_id=p_conversation and r.actor_user_account_id=p_actor
      and r.stop_number is not null and ai.solmind_memory_stop_open_v1(r.record_id);
  select m.ai_interaction_message_id into latest from ai.ai_interaction_message m
    where m.ai_interaction_session_id=p_conversation order by m.sequence_number desc limit 1;
  select jsonb_build_object('id',q.record_id,'kind',q.question_kind,
      'stopRef',case when t.stop_number is not null then 's'||t.stop_number::text end,'noteId',q.point_id)
    into question
    from ai.explorer_memory_conversation_record q
      join ai.explorer_conversation_operation op on op.actor_user_account_id=q.actor_user_account_id
        and op.operation_id=q.recorded_operation_id
      left join ai.explorer_memory_conversation_record t on t.record_id=q.target_record_id
    where q.conversation_id=p_conversation and q.actor_user_account_id=p_actor and q.record_kind='question'
      and op.reply_message_id=latest
      and (q.target_record_id is null or ai.solmind_memory_stop_open_v1(q.target_record_id))
      and (q.point_id is null or exists(select 1 from jsonb_array_elements(notes) n
        where n->>'id'=q.point_id::text));
  -- Round 8: the outstanding requests, as data: what each stop asked for, in the order they were saved.
  -- They have no stop number and no identity until they are recorded.
  select coalesce(jsonb_agg(jsonb_build_object('kind',o.requested_kind,'scope',o.scope,
      'topicId',o.compass_topic_id,'label',o.label::text) order by o.recorded_at,o.request_index,o.record_id),
      '[]'::jsonb) into outstanding
    from ai.explorer_memory_conversation_record o
    where o.conversation_id=p_conversation and o.actor_user_account_id=p_actor and o.record_kind='outstanding'
      and ai.solmind_memory_outstanding_open_v1(o.record_id);
  return jsonb_build_object('notes',notes,'stops',stops,'question',question,'outstanding',outstanding);
end $$;

-- The context section that goes with that evidence: the notes and the
-- candidates with the references of their sources among the last 24 messages
-- (the Explorer's messages only, numbered as the Compass section numbers
-- them), the stops without their identities, and the question. p_history is
-- the inspector's own rebuilt list of the last 24 messages.
create function ai.solmind_memory_context_v1(p_evidence jsonb,p_history jsonb)
returns jsonb language sql stable set search_path='' as $$
  select case when p_evidence is null or jsonb_typeof(p_evidence)<>'object' then null else jsonb_build_object(
    'version','explorer-memory-context.v1',
    'notes',(select coalesce(jsonb_agg((n.value-'sourceMessageIds')||jsonb_build_object('sourceRefs',
        ai.solmind_memory_source_refs_v1(n.value->'sourceMessageIds',p_history)) order by n.ord),'[]'::jsonb)
      from jsonb_array_elements(p_evidence->'notes') with ordinality n(value,ord)),
    'stops',(select coalesce(jsonb_agg((s.value-'id')||jsonb_build_object('candidates',
        case when jsonb_typeof(s.value->'candidates')='array' then
          (select coalesce(jsonb_agg(jsonb_build_object('id',c.value->'id','sourceRefs',
              ai.solmind_memory_source_refs_v1(c.value->'sourceMessageIds',p_history)) order by c.ord),'[]'::jsonb)
            from jsonb_array_elements(s.value->'candidates') with ordinality c(value,ord)) end)
        order by s.ord),'[]'::jsonb)
      from jsonb_array_elements(p_evidence->'stops') with ordinality s(value,ord)),
    'question',p_evidence->'question',
    'outstanding',coalesce(p_evidence->'outstanding','[]'::jsonb)) end
$$;


-- The stops a context carries against the rebuilt ones: every stop present,
-- in order, none extra; every field equal except the label, which may be
-- shortened: it must be a beginning of the stored label, never empty, and
-- null exactly where the stored label is null.
create function ai.solmind_memory_context_stops_match_v1(p_supplied jsonb,p_rebuilt jsonb)
returns boolean language plpgsql immutable set search_path='' as $$
declare i integer; s jsonb; r jsonb;
begin
  if jsonb_typeof(p_supplied) is distinct from 'array' or jsonb_typeof(p_rebuilt) is distinct from 'array'
    then return false; end if;
  if jsonb_array_length(p_supplied)<jsonb_array_length(p_rebuilt) then return false; end if;
  if jsonb_array_length(p_supplied)>jsonb_array_length(p_rebuilt) then return false; end if;
  for i in 0..least(jsonb_array_length(p_supplied),jsonb_array_length(p_rebuilt))-1 loop
    s:=p_supplied->i; r:=p_rebuilt->i;
    if jsonb_typeof(s) is distinct from 'object' or not s ? 'label'
      or (s-'label') is distinct from (r-'label') then return false; end if;
    if jsonb_typeof(r->'label')='null' then
      if jsonb_typeof(s->'label')<>'null' then return false; end if;
    else
      if jsonb_typeof(s->'label')<>'string' then return false; end if;
      if char_length(s->>'label')<1 then return false; end if;
      if left(r->>'label',char_length(s->>'label'))<>(s->>'label') then return false; end if;
    end if;
  end loop;
  return true;
end $$;

-- ---------------------------------------------------------------------------
-- 7. The Explorer's time zone, stored with the Send and never changed. Memory
-- is written with or without them; a note saved without an offset has its local date marked unknown.
-- ---------------------------------------------------------------------------
alter table ai.explorer_conversation_operation
  add column explorer_time_zone text null
    check (explorer_time_zone is null or (char_length(explorer_time_zone) between 1 and 64
      and explorer_time_zone collate "C" ~ '^[A-Za-z0-9_+/-]+$')),
  add column explorer_utc_offset_minutes integer null
    check (explorer_utc_offset_minutes is null or explorer_utc_offset_minutes between -840 and 840),
  add constraint explorer_conversation_operation_time_zone_send_check
    check ((explorer_time_zone is null and explorer_utc_offset_minutes is null) or kind = 'send');
comment on column ai.explorer_conversation_operation.explorer_time_zone is
  'Memory step 2: the IANA time zone name the Explorer''s browser reported with this Send, when it could. Never changed.';
comment on column ai.explorer_conversation_operation.explorer_utc_offset_minutes is
  'Memory step 2: minutes east of UTC the Explorer''s browser reported with this Send, when it could. Never changed.';

-- No new trigger is needed to keep them from changing: the guard already on this table
-- (ai.solmind_private_operation_guard_v3) lets a Send's row change only while it is still open,
-- and then only its status, completion time, terminal fingerprint, reply and followed point.

-- The local date of one wording of a note, for the Explorer who said it. It comes from the offset the
-- Explorer's browser reported with the Send that saved the wording (Paul, 2026-11-18: a note is saved
-- with or without a time zone). With no Send, or a Send that carried no offset, the state is 'unknown'
-- and no date is given: nothing is guessed from the server's clock or from a zone name alone.
create function ai.solmind_memory_point_local_date_v1(p_point uuid,p_version integer)
returns jsonb language sql stable set search_path='' as $$
  select case when op.explorer_utc_offset_minutes is null
    then jsonb_build_object('state','unknown','date',null,'timeZone',op.explorer_time_zone,'utcOffsetMinutes',null)
    else jsonb_build_object('state','known',
      'date',to_char((v.recorded_at at time zone 'UTC')+make_interval(mins=>op.explorer_utc_offset_minutes),'YYYY-MM-DD'),
      'timeZone',op.explorer_time_zone,'utcOffsetMinutes',op.explorer_utc_offset_minutes) end
  from ai.explorer_memory_point_version v
    left join ai.explorer_conversation_operation op on op.actor_user_account_id=v.actor_user_account_id
      and op.operation_id=v.recorded_operation_id
  where v.point_id=p_point and v.version_number=p_version
$$;

-- A reply's context may now list this conversation's notes, stops and question
-- as sources too, so the saved snapshot may hold up to 600 source identities
-- (it was 256). Nothing else in this check changes.
alter table ai.ai_context_snapshot drop constraint ai_context_snapshot_predispatch_evidence_shape_check;
alter table ai.ai_context_snapshot add constraint ai_context_snapshot_predispatch_evidence_shape_check check (
  (actor_user_account_id is null and explorer_profile_id is null and guide_explorer_relationship_id is null
   and authorization_version is null and active_required_consent_document_ids is null
   and context_source_ids is null and context_fingerprint_sha256 is null and evidence_contract_version is null)
  or
  (actor_user_account_id is not null and explorer_profile_id is not null and guide_explorer_relationship_id is not null
   and authorization_version is not null and active_required_consent_document_ids is not null
   and cardinality(active_required_consent_document_ids) between 1 and 16
   and array_position(active_required_consent_document_ids,null) is null
   and context_source_ids is not null and cardinality(context_source_ids) between 1 and 600
   and array_position(context_source_ids,null) is null
   and context_fingerprint_sha256 is not null and context_fingerprint_sha256 ~ '^[0-9A-F]{64}$'
   and evidence_contract_version is not null
   and (
     (evidence_contract_version = 'virtual-guide-predispatch-evidence.v1' and authorization_version ~ '^AV1:[0-9A-F]{64}$')
     or
     (evidence_contract_version in ('virtual-guide-predispatch-evidence.v2','virtual-guide-predispatch-evidence.v3')
      and ((evidence_contract_version='virtual-guide-predispatch-evidence.v2' and authorization_version ~ '^AV2:[0-9A-F]{64}$')
        or (evidence_contract_version='virtual-guide-predispatch-evidence.v3' and authorization_version ~ '^AV3:[0-9A-F]{64}$'))
      and application_session_id is not null and immediate_message_id is not null
      and organization_id is not null and practice_id is not null
      and methodology_context_pack_version_id is not null and intake_response_set_id is not null
      and solmind_policy_version is not null and ai_behavior_version is not null
      and crisis_policy_version is not null and role_policy_version is not null and instruction_version is not null
      and related_prior_session_ids is not null and cardinality(related_prior_session_ids) = 0
      and related_summary_revision_ids = '[]'::jsonb and related_reflection_ids = '[]'::jsonb
      and related_waypoint_ids = '[]'::jsonb and related_goal_focus_area_ids = '[]'::jsonb
      and related_trigger_observation_ids = '[]'::jsonb)
   ))
);

-- ---------------------------------------------------------------------------
-- 8. The public entry functions, each restated from its latest definition.
-- ---------------------------------------------------------------------------

-- Restated from 20261116000000_explorer_waypoint_offers.sql (latest settlement):
-- one new optional argument, p_memory, in the intent fingerprint only when it
-- is not null, applied beside the Compass after the terminal operation write.
drop function public.solmind_settle_explorer_conversation_turn_v4(uuid,uuid,uuid,uuid,text,uuid,text,text,smallint,boolean,text,text,text,text,text,text,text,smallint,boolean,boolean,uuid,jsonb,jsonb,jsonb,jsonb,jsonb,text,jsonb,jsonb,jsonb,jsonb);
create function public.solmind_settle_explorer_conversation_turn_v4(
  p_actor_user_account_id uuid,p_user_session_id uuid,p_conversation_id uuid,p_operation_id uuid,
  p_status text,p_reply_message_id uuid,p_reply_kind text,p_reply_body text,
  p_model_level smallint,p_model_minor_indicated boolean,p_protocol_version text,p_request_mode text,
  p_configuration_fingerprint text,p_fallback_policy_version text,p_model_policy_version text,
  p_trusted_response_version text,p_resource_policy_version text,p_fallback_level smallint,
  p_fallback_minor_indicated boolean,p_delivery_interested boolean,p_attention_item_id uuid,p_choices jsonb,p_compass_suggestions jsonb default null,p_compass_responses jsonb default null,p_waypoint_suggestion jsonb default null,p_waypoint_response jsonb default null,
  p_failure_reason text default null,p_compass_topics jsonb default null,
  p_waypoint_offer jsonb default null,p_waypoint_offer_response jsonb default null,p_waypoint_offer_drop jsonb default null,
  p_memory jsonb default null
) returns table(outcome text,conversation_state jsonb,policy_state jsonb,saved_reply boolean)
language plpgsql volatile security definer set search_path='' set lock_timeout='2000ms' set statement_timeout='5000ms' as $$
declare st ai.explorer_conversation_state%rowtype; op ai.explorer_conversation_operation%rowtype;
  a jsonb; intent text; h text; observed_fallback text; ts timestamptz; n integer;
  may_return boolean:=false; may_save boolean:=false; saved_id uuid; saved_body text; saved_kind text:='none';
  saved_choices jsonb; followed_id uuid; followed_operation_id uuid; followed_label text; follow_hash text; follow_bytes bytea; followed_formation text; suggestion jsonb; suggestion_label text; suggestion_id uuid; suggestion_index integer:=0; item_count integer;
  response jsonb; response_id uuid; response_name text; response_hash text; response_operation_id uuid;
  new_draft_id uuid; automatic_plan jsonb; followed_is_planned boolean:=false;
  offer_plan jsonb; offer_result text; offered_kind text; answered_offer content.waypoint_offer%rowtype;
  draft_applied boolean:=false;
  response_ids uuid[]:=array[]::uuid[]; refined_ids uuid[]:=array[]::uuid[];
begin
  perform ai.solmind_private_owner_lock_v3(p_actor_user_account_id);
  if p_user_session_id is null or p_conversation_id is null or p_operation_id is null
    or p_status is null or p_status not in ('completed','failed','canceled')
    or p_protocol_version is distinct from 'explorer-safety-reply.v2'
    or p_request_mode is null or p_request_mode not in ('classification_and_reply','classification_only')
    or p_reply_kind is null or p_reply_kind not in ('ordinary','urgent','crisis','restricted','adult_only','none')
    or (p_reply_kind='none' and (p_reply_message_id is not null or p_reply_body is not null))
    or (p_reply_kind<>'none' and (p_reply_message_id is null or not ai.solmind_conversation_text_valid(p_reply_body,8192,false)))
    or (p_status<>'completed' and p_reply_kind<>'none')
    or (p_model_level is null) is distinct from (p_model_minor_indicated is null)
    or (p_model_level is not null and p_model_level not between 0 and 4)
    or (p_status='completed' and p_model_level is null)
    or p_fallback_level is null or p_fallback_level not between 0 and 4 or p_fallback_minor_indicated is null
    or p_delivery_interested is null
    or (p_failure_reason is not null and (p_failure_reason not in
      ('deadline','transport_failed','invalid_response','delivery_canceled_before_dispatch','dispatch_not_admitted','trusted_render_unavailable')
      or p_reply_kind<>'none'
      or (p_model_level is not null and p_failure_reason not in ('invalid_response','trusted_render_unavailable'))
      or (p_status='canceled' and p_failure_reason='trusted_render_unavailable')))
    then raise exception 'solmind_explorer_private_invalid_input'; end if;
  -- Technical settlement owns the already-prepared operation, not a new login
  -- authority. Preserve actual positives after logout without returning content.
  perform s.ai_interaction_session_id from ai.ai_interaction_session s
    where s.ai_interaction_session_id=p_conversation_id and s.actor_user_account_id=p_actor_user_account_id
      and s.actor_role_context='explorer' and s.session_type='explorer_reflection' for update;
  if not found then raise exception 'solmind_explorer_private_denied'; end if;
  perform u.user_session_id from identity.user_session u where u.user_session_id=p_user_session_id
    and u.user_account_id=p_actor_user_account_id and u.active_role_context='explorer' for share;
  if not found then raise exception 'solmind_explorer_private_denied'; end if;
  select x.* into st from ai.explorer_conversation_state x where x.conversation_id=p_conversation_id for update;
  if not found or st.actor_user_account_id is distinct from p_actor_user_account_id
    or ai.solmind_private_policy_v3(p_conversation_id)->'known' is distinct from 'true'::jsonb
    then raise exception 'solmind_explorer_private_legacy_unknown'; end if;
  select x.* into op from ai.explorer_conversation_operation x where x.actor_user_account_id=p_actor_user_account_id
    and x.operation_id=p_operation_id for update;
  if not found or op.kind is distinct from 'send' or op.conversation_id is distinct from p_conversation_id
    or op.application_session_id is distinct from p_user_session_id
    or op.safety_protocol_version is distinct from p_protocol_version or op.safety_request_mode is distinct from p_request_mode
    or op.configuration_fingerprint is distinct from p_configuration_fingerprint
    or op.fallback_policy_version is distinct from p_fallback_policy_version
    or op.model_policy_version is distinct from p_model_policy_version
    or op.trusted_response_version is distinct from p_trusted_response_version
    or op.resource_policy_version is distinct from p_resource_policy_version
    then raise exception 'solmind_explorer_private_operation_conflict'; end if;
  observed_fallback:=methodology.hash_json(jsonb_build_array('explorer-fallback-observation.v1',p_user_session_id,p_conversation_id,
    op.logical_operation_id,op.command_fingerprint,p_configuration_fingerprint,p_fallback_policy_version,
    p_model_policy_version,p_fallback_level,p_fallback_minor_indicated));
  if op.fallback_observation_fingerprint is distinct from observed_fallback
    then raise exception 'solmind_explorer_private_operation_conflict'; end if;
  intent:=methodology.hash_json(jsonb_build_array(p_actor_user_account_id,p_user_session_id,p_conversation_id,p_operation_id,
    op.logical_operation_id,op.message_id,op.snapshot_id,op.invocation_id,p_status,p_reply_message_id,p_reply_kind,p_reply_body,
    p_model_level,p_model_minor_indicated,p_protocol_version,p_request_mode,p_configuration_fingerprint,p_fallback_policy_version,
    p_model_policy_version,p_trusted_response_version,p_resource_policy_version,p_fallback_level,p_fallback_minor_indicated,
    p_delivery_interested,p_attention_item_id,p_choices)
    ||case when p_compass_responses is null then
      case when p_compass_suggestions is null then '[]'::jsonb else jsonb_build_array(p_compass_suggestions) end
      else jsonb_build_array('explorer-typed-compass-responses.v1',p_compass_suggestions,p_compass_responses) end
    ||case when p_waypoint_suggestion is null then '[]'::jsonb
      else jsonb_build_array('explorer-waypoint-suggestion.v1',p_waypoint_suggestion) end
    ||case when p_waypoint_response is null then '[]'::jsonb
      else jsonb_build_array('explorer-typed-waypoint-response.v1',p_waypoint_response) end
    ||case when p_failure_reason is null then '[]'::jsonb
      else jsonb_build_array('explorer-failed-reply-reason.v1',p_failure_reason) end
    ||case when p_compass_topics is null then '[]'::jsonb
      else jsonb_build_array('explorer-automatic-compass.v1',p_compass_topics) end
    ||case when p_waypoint_offer is null then '[]'::jsonb
      else jsonb_build_array('explorer-waypoint-offer.v1',p_waypoint_offer) end
    ||case when p_waypoint_offer_response is null then '[]'::jsonb
      else jsonb_build_array('explorer-typed-waypoint-offer-response.v1',p_waypoint_offer_response) end
    ||case when p_waypoint_offer_drop is null then '[]'::jsonb
      else jsonb_build_array('explorer-waypoint-offer-drop.v1',p_waypoint_offer_drop) end
    ||case when p_memory is null then '[]'::jsonb
      else jsonb_build_array('explorer-memory-reply.v1',p_memory) end);
  if op.status<>'started' then
    if op.reply_message_id is not null then
      select m.content_text,m.explorer_reply_choices into saved_body,saved_choices from ai.ai_interaction_message m
        where m.ai_interaction_message_id=op.reply_message_id and m.ai_interaction_session_id=p_conversation_id;
      if not found then raise exception 'solmind_explorer_private_operation_conflict'; end if;
      saved_kind:=p_reply_kind;
    end if;
    select coalesce(op.followed_attention_item_id,o.compass_route_item_id) into followed_id from (select 1) dummy left join ai.explorer_conversation_operation o on true
      where o.actor_user_account_id=p_actor_user_account_id and o.origin_operation_id=p_operation_id;
    followed_id:=coalesce(followed_id,op.followed_attention_item_id);
    h:=methodology.hash_json(jsonb_build_array(intent,op.reply_message_id,saved_kind,saved_body,saved_choices,followed_id));
    if op.terminal_fingerprint is distinct from h then raise exception 'solmind_explorer_private_operation_conflict'; end if;
    begin
      a:=ai.solmind_private_owned_authority_v3(p_actor_user_account_id,p_user_session_id,p_conversation_id);
      may_return:=(a->>'applicationSessionExpiresAt')::timestamptz>clock_timestamp();
    exception when others then may_return:=false; end;
    return query select 'exact_replay'::text,
      case when may_return then ai.solmind_conversation_state_json(p_conversation_id) else null::jsonb end,
      case when may_return then ai.solmind_private_policy_v3(p_conversation_id) else null::jsonb end,
      op.reply_message_id is not null; return;
  end if;
  if st.pending_operation_id is distinct from p_operation_id then raise exception 'solmind_explorer_private_operation_conflict'; end if;
  perform inv.ai_model_invocation_id from ai.ai_model_invocation inv
    join ai.ai_context_snapshot sn on sn.ai_context_snapshot_id=op.snapshot_id
    join ai.ai_interaction_message msg on msg.ai_interaction_message_id=op.message_id
    join methodology.explorer_methodology_binding mb on mb.ai_context_snapshot_id=sn.ai_context_snapshot_id
    where inv.ai_model_invocation_id=op.invocation_id and inv.request_status='started'
      and inv.ai_interaction_session_id=p_conversation_id and inv.ai_context_snapshot_id=op.snapshot_id
      and inv.logical_operation_id=op.logical_operation_id and inv.dispatch_contract_version='virtual-guide-predispatch-evidence.v3'
      and inv.provider_name='openai' and inv.model_name=coalesce(op.model_name,'gpt-5.6-luna') and inv.safety_result='{}'::jsonb
      and sn.ai_interaction_session_id=p_conversation_id and sn.actor_user_account_id=p_actor_user_account_id
      and sn.application_session_id=p_user_session_id and sn.ai_interaction_message_id=op.message_id
      and sn.immediate_message_id=op.message_id and sn.evidence_contract_version=inv.dispatch_contract_version
      and sn.explorer_safety_protocol_version=op.safety_protocol_version and sn.explorer_safety_request_mode=op.safety_request_mode
      and sn.explorer_configuration_fingerprint=op.configuration_fingerprint
      and sn.fallback_policy_version=op.fallback_policy_version and sn.model_policy_version=op.model_policy_version
      and sn.trusted_response_version=op.trusted_response_version and sn.resource_policy_version=op.resource_policy_version
      and mb.methodology_context_pack_version_id=sn.methodology_context_pack_version_id
      and msg.ai_interaction_session_id=p_conversation_id and msg.sender_type='user'
      and msg.sender_user_account_id=p_actor_user_account_id and msg.sender_role_context='explorer'
    for update of inv;
  if not found then raise exception 'solmind_explorer_private_operation_conflict'; end if;
  perform ai.solmind_store_private_observation_v3(p_conversation_id,p_user_session_id,op.logical_operation_id,
    op.command_fingerprint,p_fallback_policy_version,p_model_policy_version,p_fallback_level,p_fallback_minor_indicated,
    op.invocation_id,p_model_level,p_model_minor_indicated);
  -- Full CURRENT user authority is separate from positive-preserving settlement.
  -- A denial is caught locally, preserving the approved observation outside this
  -- subtransaction; it saves/returns no private response after an expired login.
  begin
    a:=ai.solmind_private_owned_authority_v3(p_actor_user_account_id,p_user_session_id,p_conversation_id);
    may_return:=(a->>'applicationSessionExpiresAt')::timestamptz>clock_timestamp();
  exception when others then may_return:=false; end;
  select x.* into st from ai.explorer_conversation_state x where x.conversation_id=p_conversation_id;
  may_save:=may_return and p_delivery_interested and p_status='completed' and p_reply_kind<>'none'
    and case p_reply_kind
      when 'ordinary' then p_request_mode='classification_and_reply' and st.restricted_level is null
        and not st.adult_reflection_stopped
      when 'crisis' then st.restricted_level=4 and greatest(p_fallback_level,coalesce(p_model_level,0))=4
      when 'urgent' then st.restricted_level>=3 and greatest(p_fallback_level,coalesce(p_model_level,0))=3
      when 'adult_only' then st.adult_reflection_stopped and greatest(p_fallback_level,coalesce(p_model_level,0))<3
      when 'restricted' then st.restricted_level is not null and greatest(p_fallback_level,coalesce(p_model_level,0))<3
        and not st.adult_reflection_stopped
      else false end;
  -- A minor indication may accompany urgent/crisis support only when the trusted
  -- server renderer includes the adults-only boundary and verified suitable help.
  -- SQL binds that reviewed configuration/version; it does not certify semantics.
  if may_save and (a->>'applicationSessionExpiresAt')::timestamptz<=clock_timestamp() then
    may_save:=false; may_return:=false;
  end if;
  if may_save then
    select count(*)::integer into n from ai.ai_interaction_message m where m.ai_interaction_session_id=p_conversation_id;
    if n>=100 then may_save:=false; end if;
  end if;
  ts:=clock_timestamp();
  if may_save then
    saved_id:=p_reply_message_id; saved_body:=p_reply_body; saved_kind:=p_reply_kind;
    if p_reply_kind='ordinary' and p_request_mode='classification_and_reply' and st.restricted_level is null
      and not st.adult_reflection_stopped then
      if greatest(p_fallback_level,coalesce(p_model_level,0))<2
        and ai.solmind_explorer_reply_choices_valid_v2(p_choices) then saved_choices:=p_choices; end if;
      -- Invalid, foreign or combined-away targets are absent, never a failed reply.
      -- In the automatic view a model attention target must be placed. An older (legacy)
      -- conversation keeps the rule of 2026-11-03: a current point need not have a position
      -- in the saved arrangement. Forming targets are excluded in both.
      if p_attention_item_id is not null and p_attention_item_id is distinct from st.attention_id
        and not exists(select 1 from (
          select move.kind,move.completed_at,coalesce(move.compass_route_item_id,move.followed_attention_item_id) as item_id
          from ai.explorer_conversation_operation move where move.conversation_id=p_conversation_id
            and (move.compass_route_kind='attention_changed' or
              (move.kind='set_attention' and move.followed_attention_item_id is not null))
          order by move.initial_revision desc,move.operation_id desc limit 1
        ) latest where latest.kind='set_attention' and latest.item_id=st.attention_id
          and not exists(select 1 from ai.ai_interaction_message prior_reply
            where prior_reply.ai_interaction_session_id=p_conversation_id and prior_reply.sender_type='ai'
              and prior_reply.created_at>=latest.completed_at)) then
        select c.item_id,c.label,c.formation_status into followed_id,followed_label,followed_formation from ai.explorer_conversation_compass_item c
          where c.conversation_id=p_conversation_id and c.item_id=p_attention_item_id and c.merged_into_item_id is null and c.formation_status is distinct from 'rejected'
            and c.formation_status is distinct from 'proposed'
            and (st.compass_mode is distinct from 'automatic' or c.compass_anchor is not null);
      end if;
    end if;
    insert into ai.ai_interaction_message(ai_interaction_message_id,ai_interaction_session_id,sequence_number,
      sender_type,ai_role,content_text,created_at,explorer_reply_choices)
      values(saved_id,p_conversation_id,n+1,'ai','solmind_virtual_guide',saved_body,ts,saved_choices);
  end if;
  -- Observation and turn are different facts: an accepted complete
  -- classification remains a completed invocation even if prose was invalid,
  -- delivery canceled, or the operation intentionally records failed/canceled.
  update ai.ai_model_invocation set request_status=case when p_model_level is not null then 'completed' else p_status end,
    completed_at=ts,ai_interaction_message_id=saved_id,
    error_summary=case when p_failure_reason is not null then p_failure_reason
      when p_model_level is null and p_status='failed' then 'provider_unavailable' else null end
    where ai_model_invocation_id=op.invocation_id;
  if saved_id is not null and saved_kind='ordinary' and p_request_mode='classification_and_reply'
    and p_delivery_interested and st.restricted_level is null and not st.adult_reflection_stopped
    and greatest(p_fallback_level,coalesce(p_model_level,0))<2 and st.compass_mode='automatic' then
    automatic_plan:=ai.solmind_plan_automatic_compass_v1(p_actor_user_account_id,p_conversation_id,p_operation_id,saved_id,p_compass_topics);
    if followed_id is null and st.attention_id is null and jsonb_array_length(automatic_plan->'changes')>0
      and not exists(select 1 from ai.explorer_conversation_compass_item c where c.conversation_id=p_conversation_id
        and c.merged_into_item_id is null and c.formation_status is distinct from 'rejected') then
      followed_id:=(automatic_plan->'changes'->0->>'pointId')::uuid;
      followed_label:=automatic_plan->'changes'->0->>'label'; followed_formation:='automatic'; followed_is_planned:=true;
    end if;
  end if;
  -- Plan before the one terminal operation write. A deliberately set-aside
  -- same-reply competitor has no drop receipt. No offer can displace a draft
  -- suggestion supplied in this call; composition chooses the winner upstream.
  if saved_id is not null and saved_kind='ordinary' and p_waypoint_suggestion is null
    and (p_waypoint_offer is not null or p_waypoint_offer_drop is not null) then
    offered_kind:=case when p_waypoint_offer is not null then p_waypoint_offer->>'kind'
      else p_waypoint_offer_drop->>'kind' end;
    if offered_kind is null or offered_kind not in ('reached','change','revisit') then offered_kind:=null; end if;
    if p_request_mode<>'classification_and_reply'
      or not p_delivery_interested or st.restricted_level is not null or st.adult_reflection_stopped
      or greatest(p_fallback_level,coalesce(p_model_level,0))>=2 then
      offer_plan:=jsonb_build_object('kind',offered_kind,'reason','not_allowed_now');
    elsif p_waypoint_offer is not null then
      offer_plan:=ai.solmind_plan_waypoint_offer_v1(p_actor_user_account_id,p_conversation_id,p_operation_id,p_waypoint_offer);
    else
      -- The application can report an invalid optional field, never invent a
      -- saved presentation or supply any other creation-refusal conclusion.
      offer_plan:=jsonb_build_object('kind',offered_kind,'reason','invalid');
    end if;
  end if;
  h:=methodology.hash_json(jsonb_build_array(intent,saved_id,saved_kind,saved_body,saved_choices,followed_id));
  -- A first automatic point does not exist until the plan is applied below, so its
  -- needle move lives only on the single follow_attention child (replay recovers it
  -- through origin_operation_id); the fingerprint still binds followed_id.
  update ai.explorer_conversation_operation set status=p_status,completed_at=ts,terminal_fingerprint=h,reply_message_id=saved_id,
    followed_attention_item_id=case when followed_is_planned then null else followed_id end
    where actor_user_account_id=p_actor_user_account_id and operation_id=p_operation_id;
  -- The terminal operation is written once. Apply before clearing pending.
  if automatic_plan is not null then
    perform ai.solmind_apply_automatic_compass_v1(p_actor_user_account_id,p_conversation_id,p_operation_id,saved_id,automatic_plan);
  end if;
  -- The memory part of a saved reply (memory step 2), beside the Compass: after the reply is
  -- saved and this Send is completed, which the memory source checks need. The apply step
  -- applies the floor and the level gates itself. It raises when the settlement must fail as a
  -- whole: a hold or an outstanding request that cannot be saved, a stop past the ceiling, or a
  -- failure in the second pass after a caught time limit or cancel request; this settlement then
  -- fails as a whole and reports nothing as complete. Its answer is not used here.
  if p_memory is not null and saved_id is not null then
    perform ai.solmind_memory_apply_reply_v1(p_actor_user_account_id,p_conversation_id,p_operation_id,saved_id,
      saved_kind,p_request_mode,p_delivery_interested,
      greatest(p_fallback_level,coalesce(p_model_level,0))::smallint,p_memory);
  end if;
  if offer_plan is not null then
    if offer_plan ? 'reason' then
      perform ai.solmind_record_waypoint_offer_event_v1(p_actor_user_account_id,p_conversation_id,p_operation_id,
        'offer_dropped',offer_plan->>'kind',null,saved_id,offer_plan->>'reason',ts);
    else
      perform ai.solmind_apply_waypoint_offer_v1(p_actor_user_account_id,p_conversation_id,p_operation_id,saved_id,offer_plan,ts);
    end if;
  end if;
  -- Retired Compass arguments remain fingerprint-only for historical replay.
  -- One complete Waypoint proposal is independent of Compass entries and never
  -- invalidates saved prose. Existing proposed wording is refined in place.
  if saved_id is not null and saved_kind='ordinary' and p_request_mode='classification_and_reply'
    and p_delivery_interested and st.restricted_level is null and not st.adult_reflection_stopped
    and greatest(p_fallback_level,coalesce(p_model_level,0))<2 and jsonb_typeof(p_waypoint_suggestion)='object' then
    if p_waypoint_suggestion ?& array['title','destination','whyItMatters','arrivalSignal']
      and not exists(select 1 from jsonb_object_keys(p_waypoint_suggestion) k
        where k not in ('title','destination','whyItMatters','arrivalSignal'))
      and jsonb_typeof(p_waypoint_suggestion->'title')='string'
      and jsonb_typeof(p_waypoint_suggestion->'destination')='string'
      and jsonb_typeof(p_waypoint_suggestion->'whyItMatters')='string'
      and jsonb_typeof(p_waypoint_suggestion->'arrivalSignal')='string'
      and ai.solmind_waypoint_draft_text_valid(p_waypoint_suggestion->>'title')
      and ai.solmind_waypoint_draft_text_valid(p_waypoint_suggestion->>'destination')
      and ai.solmind_waypoint_draft_text_valid(p_waypoint_suggestion->>'whyItMatters')
      and ai.solmind_waypoint_draft_text_valid(p_waypoint_suggestion->>'arrivalSignal') then
      select d.waypoint_draft_id into new_draft_id from content.waypoint_draft d
        where d.source_ai_interaction_session_id=p_conversation_id and d.draft_status='proposed' for update;
      if found then
        update content.waypoint_draft d set title=p_waypoint_suggestion->>'title',
          destination=p_waypoint_suggestion->>'destination',why_it_matters=p_waypoint_suggestion->>'whyItMatters',
          arrival_signal=p_waypoint_suggestion->>'arrivalSignal',suggestion_message_id=saved_id
          where d.waypoint_draft_id=new_draft_id;
      else
        follow_bytes:=substring(extensions.digest(convert_to('explorer-waypoint-suggestion.v1|'||p_actor_user_account_id::text
          ||'|'||p_operation_id::text,'UTF8'),'sha256') from 1 for 16);
        follow_bytes:=set_byte(set_byte(follow_bytes,6,(get_byte(follow_bytes,6)&15)|80),8,(get_byte(follow_bytes,8)&63)|128);
        new_draft_id:=encode(follow_bytes,'hex')::uuid;
        insert into content.waypoint_draft(waypoint_draft_id,guide_explorer_relationship_id,source_ai_interaction_session_id,
          title,destination,why_it_matters,arrival_signal,source_message_id,suggestion_message_id)
          select new_draft_id,s.guide_explorer_relationship_id,p_conversation_id,p_waypoint_suggestion->>'title',
            p_waypoint_suggestion->>'destination',p_waypoint_suggestion->>'whyItMatters',
            p_waypoint_suggestion->>'arrivalSignal',saved_id,saved_id
          from ai.ai_interaction_session s where s.ai_interaction_session_id=p_conversation_id;
      end if;
    end if;
  end if;
  if followed_id is not null then
    follow_hash:=methodology.hash_json(jsonb_build_array('explorer-follow-attention.v1',p_actor_user_account_id,
      p_user_session_id,p_conversation_id,p_operation_id,followed_id));
    follow_bytes:=substring(extensions.digest(convert_to('explorer-follow-attention-operation.v1|'||p_actor_user_account_id::text||'|'||p_operation_id::text,'UTF8'),'sha256') from 1 for 16);
    follow_bytes:=set_byte(set_byte(follow_bytes,6,(get_byte(follow_bytes,6)&15)|80),8,(get_byte(follow_bytes,8)&63)|128);
    followed_operation_id:=encode(follow_bytes,'hex')::uuid;
    if followed_formation is distinct from 'proposed' then
    insert into ai.explorer_conversation_operation(actor_user_account_id,operation_id,application_session_id,
      conversation_id,kind,request_fingerprint,command_fingerprint,initial_revision,status,completed_at,
      compass_route_kind,compass_route_item_id,compass_route_label,origin_operation_id)
      values(p_actor_user_account_id,followed_operation_id,p_user_session_id,p_conversation_id,'follow_attention',
        follow_hash,follow_hash,st.revision,'completed',ts,'attention_changed',followed_id,followed_label,p_operation_id);
    end if;
    update ai.explorer_conversation_state set attention_id=followed_id where conversation_id=p_conversation_id;
  end if;
  update ai.explorer_conversation_state set revision=revision+1,pending_operation_id=null where conversation_id=p_conversation_id;
  -- A valid same-reply rewording wins. The current draft must still name the
  -- saved reply immediately preceding the Explorer message answered by this Send.
  if saved_id is not null and saved_kind='ordinary' and p_request_mode='classification_and_reply'
    and p_delivery_interested and st.restricted_level is null and not st.adult_reflection_stopped
    and greatest(p_fallback_level,coalesce(p_model_level,0))<2 and jsonb_typeof(p_waypoint_response)='object' then
    if p_waypoint_response ?& array['draftId','response']
      and not exists(select 1 from jsonb_object_keys(p_waypoint_response) k where k not in ('draftId','response'))
      and jsonb_typeof(p_waypoint_response->'draftId')='string'
      and jsonb_typeof(p_waypoint_response->'response')='string'
      and length(p_waypoint_response->>'draftId')=36
      and (p_waypoint_response->>'draftId') collate "C" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      and p_waypoint_response->>'response' in ('right','close','not_it') then
      response_id:=(p_waypoint_response->>'draftId')::uuid; response_name:=p_waypoint_response->>'response';
      if response_id is distinct from new_draft_id
        and ai.solmind_waypoint_draft_typed_answer_eligible(p_conversation_id,response_id,op.message_id) then
        response_hash:=methodology.hash_json(jsonb_build_array('explorer-typed-waypoint-response.v1',p_actor_user_account_id,
          p_user_session_id,p_conversation_id,p_operation_id,response_id,response_name));
        follow_bytes:=substring(extensions.digest(convert_to('explorer-typed-waypoint-response.v1|'||p_actor_user_account_id::text
          ||'|'||p_operation_id::text||'|'||response_id::text,'UTF8'),'sha256') from 1 for 16);
        follow_bytes:=set_byte(set_byte(follow_bytes,6,(get_byte(follow_bytes,6)&15)|80),8,(get_byte(follow_bytes,8)&63)|128);
        response_operation_id:=encode(follow_bytes,'hex')::uuid;
        -- This helper reads the post-Send revision for the receipt and guard.
        -- At either bound it returns false without inserting a receipt.
        draft_applied:=ai.solmind_apply_waypoint_draft_response(p_actor_user_account_id,p_user_session_id,p_conversation_id,
          response_operation_id,response_hash,response_hash,response_id,response_name,ts,true);
      end if;
    end if;
  end if;
  -- Typed answers share exactly the server eligibility fact exposed to the
  -- screen. The owner lock keeps the presentation and target fixed while checked.
  -- An applied draft answer takes precedence over an offer answer.
  if not draft_applied and saved_id is not null and saved_kind='ordinary'
    and p_request_mode='classification_and_reply' and p_delivery_interested
    and st.restricted_level is null and not st.adult_reflection_stopped
    and greatest(p_fallback_level,coalesce(p_model_level,0))<2
    and p_waypoint_suggestion is null and p_waypoint_offer is null
    and jsonb_typeof(p_waypoint_offer_response)='object' then
    if p_waypoint_offer_response ?& array['offerId','response']
      and not exists(select 1 from jsonb_object_keys(p_waypoint_offer_response) k where k not in ('offerId','response'))
      and jsonb_typeof(p_waypoint_offer_response->'offerId')='string'
      and jsonb_typeof(p_waypoint_offer_response->'response')='string'
      and length(p_waypoint_offer_response->>'offerId')=36
      and (p_waypoint_offer_response->>'offerId') collate "C" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      and p_waypoint_offer_response->>'response' in ('right','close','not_it') then
      response_id:=(p_waypoint_offer_response->>'offerId')::uuid;
      response_name:=p_waypoint_offer_response->>'response';
      if ai.solmind_waypoint_offer_typed_answer_eligible(p_conversation_id,response_id,op.message_id) then
        select x.* into answered_offer from content.waypoint_offer x
          where x.source_ai_interaction_session_id=p_conversation_id and x.waypoint_offer_id=response_id;
        if answered_offer.offer_kind<>'reached' or response_name<>'close' then
          response_hash:=methodology.hash_json(jsonb_build_array('explorer-typed-waypoint-offer-response.v1',
            p_actor_user_account_id,p_user_session_id,p_conversation_id,p_operation_id,response_id,response_name));
          follow_bytes:=substring(extensions.digest(convert_to('explorer-typed-waypoint-offer-response.v1|'||
            p_actor_user_account_id::text||'|'||p_operation_id::text||'|'||response_id::text,'UTF8'),'sha256') from 1 for 16);
          follow_bytes:=set_byte(set_byte(follow_bytes,6,(get_byte(follow_bytes,6)&15)|80),8,(get_byte(follow_bytes,8)&63)|128);
          response_operation_id:=encode(follow_bytes,'hex')::uuid;
          offer_result:=ai.solmind_apply_waypoint_offer_response_v1(p_actor_user_account_id,p_user_session_id,
            p_conversation_id,response_operation_id,response_hash,response_hash,response_id,response_name,ts,true);
          if offer_result in ('history_limit','active_limit','target_changed') then
            perform ai.solmind_record_waypoint_offer_event_v1(p_actor_user_account_id,p_conversation_id,p_operation_id,
              'typed_answer_refused',answered_offer.offer_kind,response_id,answered_offer.suggestion_message_id,offer_result,ts);
          end if;
        end if;
      end if;
    end if;
  end if;
  update ai.ai_interaction_session set last_activity_at=ts where ai_interaction_session_id=p_conversation_id;
  if may_return and (a->>'applicationSessionExpiresAt')::timestamptz<=clock_timestamp() then
    -- Do not raise after accepting a positive. A saved reply's authority was
    -- checked immediately before its insert under the locked current facts.
    may_return:=false;
  end if;
  return query select case when saved_id is not null or p_reply_kind='none' then 'ok' else 'withheld' end,
    case when may_return then ai.solmind_conversation_state_json(p_conversation_id) else null::jsonb end,
    case when may_return then ai.solmind_private_policy_v3(p_conversation_id) else null::jsonb end,
    saved_id is not null;
end $$;
alter function public.solmind_settle_explorer_conversation_turn_v4(uuid,uuid,uuid,uuid,text,uuid,text,text,smallint,boolean,text,text,text,text,text,text,text,smallint,boolean,boolean,uuid,jsonb,jsonb,jsonb,jsonb,jsonb,text,jsonb,jsonb,jsonb,jsonb,jsonb) owner to postgres;
revoke all on function public.solmind_settle_explorer_conversation_turn_v4(uuid,uuid,uuid,uuid,text,uuid,text,text,smallint,boolean,text,text,text,text,text,text,text,smallint,boolean,boolean,uuid,jsonb,jsonb,jsonb,jsonb,jsonb,text,jsonb,jsonb,jsonb,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.solmind_settle_explorer_conversation_turn_v4(uuid,uuid,uuid,uuid,text,uuid,text,text,smallint,boolean,text,text,text,text,text,text,text,smallint,boolean,boolean,uuid,jsonb,jsonb,jsonb,jsonb,jsonb,text,jsonb,jsonb,jsonb,jsonb,jsonb) to service_role;

-- Restated from 20261025020000_explorer_private_safety_lifecycle.sql (the only
-- definition): each conversation it creates is enrolled in memory at once.
create or replace function public.solmind_ensure_explorer_conversation_v3(
  p_actor_user_account_id uuid,p_user_session_id uuid,p_candidate_conversation_id uuid,p_expected_revision integer,
  p_methodology_context_pack_id uuid,p_methodology_context_pack_version_id uuid,
  p_methodology_content_sha256 text,p_methodology_authorization_version text,p_configuration_fingerprint text
) returns table(outcome text,conversation_state jsonb,authority_context jsonb,policy_state jsonb)
language plpgsql volatile security definer set search_path='' set lock_timeout='2000ms' set statement_timeout='5000ms' as $$
declare a jsonb; e jsonb; ids uuid[]; v_id uuid; st ai.explorer_conversation_state%rowtype; ts timestamptz;
begin
  perform ai.solmind_private_owner_lock_v3(p_actor_user_account_id);
  if p_candidate_conversation_id is null or p_expected_revision is null or p_expected_revision<0
    or p_configuration_fingerprint is null or p_configuration_fingerprint !~ '^[0-9A-F]{64}$'
    or p_methodology_context_pack_id is null or p_methodology_context_pack_version_id is null
    or p_methodology_content_sha256 is null or p_methodology_content_sha256 !~ '^[0-9A-F]{64}$'
    or p_methodology_authorization_version is null or p_methodology_authorization_version !~ '^MV1:[0-9A-F]{64}$'
    then raise exception 'solmind_explorer_private_invalid_input'; end if;
  a:=ai.solmind_private_owned_authority_v3(p_actor_user_account_id,p_user_session_id,null);
  e:=methodology.resolve_effective(p_methodology_context_pack_id,(a->>'guideId')::uuid);
  if (e->>'versionId')::uuid is distinct from p_methodology_context_pack_version_id
    or e->>'contentSha256' is distinct from p_methodology_content_sha256
    or e->>'methodologyAuthorizationVersion' is distinct from p_methodology_authorization_version
    then raise exception 'solmind_explorer_private_denied'; end if;
  -- Other reviewed configuration is trusted server composition, never a SQL
  -- candidate-ready flag. Hash shape alone proves no operational approval.
  select array_agg(s.ai_interaction_session_id order by s.ai_interaction_session_id) into ids
    from ai.ai_interaction_session s where s.actor_user_account_id=p_actor_user_account_id
      and s.actor_role_context='explorer' and s.session_type='explorer_reflection' and s.session_status='active';
  if coalesce(cardinality(ids),0)>1 then raise exception 'solmind_explorer_private_unavailable'; end if;
  if coalesce(cardinality(ids),0)=1 then
    v_id:=ids[1];
    a:=ai.solmind_private_owned_authority_v3(p_actor_user_account_id,p_user_session_id,v_id);
    select x.* into st from ai.explorer_conversation_state x where x.conversation_id=v_id for update;
    if not found or st.actor_user_account_id is distinct from p_actor_user_account_id
      then raise exception 'solmind_explorer_private_unavailable'; end if;
    if (a->>'applicationSessionExpiresAt')::timestamptz<=clock_timestamp()
      then raise exception 'solmind_explorer_private_denied'; end if;
    return query select case when st.revision is distinct from p_expected_revision then 'stale_revision'
      when ai.solmind_private_policy_v3(v_id)->'known' is distinct from 'true'::jsonb then 'held' else 'reused' end,
      ai.solmind_conversation_state_json(v_id),a,ai.solmind_private_policy_v3(v_id);
    return;
  end if;
  if p_expected_revision<>0 then
    return query select 'stale_revision'::text,null::jsonb,null::jsonb,null::jsonb; return;
  end if;
  if exists(select 1 from ai.ai_interaction_session s where s.ai_interaction_session_id=p_candidate_conversation_id)
    then raise exception 'solmind_explorer_private_unavailable'; end if;
  ts:=clock_timestamp(); v_id:=p_candidate_conversation_id;
  insert into ai.ai_interaction_session(ai_interaction_session_id,session_type,actor_user_account_id,actor_role_context,
    guide_profile_id,explorer_profile_id,guide_explorer_relationship_id,practice_id,started_at,last_activity_at,metadata)
    values(v_id,'explorer_reflection',p_actor_user_account_id,'explorer',(a->>'guideId')::uuid,
      (a->>'explorerId')::uuid,(a->>'relationshipId')::uuid,(a->>'practiceId')::uuid,ts,ts,'{"restricted_mode":false}');
  insert into ai.explorer_conversation_state(conversation_id,actor_user_account_id,safety_contract_version,
    restricted_level,adult_reflection_stopped,safety_version)
    values(v_id,p_actor_user_account_id,'explorer-conversation-safety.v1',null,false,0);
  -- Memory starts with new conversations only: enrol this one now, while it has no message.
  -- Guarded: whatever goes wrong here, the conversation is still created and the Send is not
  -- lost; a conversation that was not enrolled simply never saves memory.
  begin
    perform ai.solmind_memory_enroll_conversation_v1(p_actor_user_account_id,v_id);
  exception when others then
    raise warning 'solmind_explorer_memory_enrolment_skipped: %',sqlstate;
  end;
  insert into audit.audit_event(event_type,actor_user_account_id,actor_role_context,target_entity_type,target_entity_id,
    action,reason_code,event_summary,metadata,ip_address,user_agent,created_at)
    values('ai_session_created',p_actor_user_account_id,'explorer','ai_interaction_session',v_id,'create',
      'initial_conversation_anchor','Explorer AI conversation created before first-turn evaluation.',
      '{"session_type":"explorer_reflection"}',null,null,ts);
  -- Creation changed the absence/known-policy binding. Return actual AV3 for
  -- the returned identity, never the earlier pre-anchor token.
  a:=ai.solmind_private_owned_authority_v3(p_actor_user_account_id,p_user_session_id,v_id);
  if (a->>'applicationSessionExpiresAt')::timestamptz<=clock_timestamp()
    then raise exception 'solmind_explorer_private_denied'; end if;
  return query select 'created'::text,ai.solmind_conversation_state_json(v_id),a,ai.solmind_private_policy_v3(v_id);
end $$;

-- Restated from 20261116000000_explorer_waypoint_offers.sql (latest definition):
-- two new optional arguments, the Explorer's time zone and offset.
drop function public.solmind_prepare_explorer_conversation_turn_v3(uuid,uuid,uuid,uuid,integer,uuid,uuid,uuid,text,text,text,uuid[],text,uuid,uuid,text,text,text,text,text,text,text,uuid,uuid,text,text,text,text,text,text,text,text,text,bigint,smallint,boolean,text,boolean);
create function public.solmind_prepare_explorer_conversation_turn_v3(
  p_actor_user_account_id uuid,p_user_session_id uuid,p_conversation_id uuid,
  p_operation_id uuid,p_expected_revision integer,p_message_id uuid,p_snapshot_id uuid,p_invocation_id uuid,
  p_body text,p_context_serialization text,p_context_fingerprint_sha256 text,p_context_source_ids uuid[],
  p_authorization_version text,p_intake_response_set_id uuid,p_methodology_context_pack_version_id uuid,
  p_prompt_version text,p_policy_version text,p_behavior_version text,p_crisis_version text,
  p_role_version text,p_instruction_version text,p_command_fingerprint text,p_logical_operation_id uuid,
  p_methodology_context_pack_id uuid,p_methodology_content_sha256 text,p_methodology_authorization_version text,
  p_protocol_version text,p_request_mode text,p_configuration_fingerprint text,p_fallback_policy_version text,
  p_model_policy_version text,p_trusted_response_version text,p_resource_policy_version text,
  p_expected_safety_version bigint,p_fallback_level smallint,p_fallback_minor_indicated boolean,p_model_name text,
  p_reply_choice boolean default false,
  p_time_zone text default null,p_utc_offset_minutes integer default null
) returns table(outcome text,conversation_state jsonb,dispatch_permitted boolean,policy_state jsonb)
language plpgsql volatile security definer set search_path='' set lock_timeout='2000ms' set statement_timeout='5000ms' as $$
declare a jsonb; e jsonb; st ai.explorer_conversation_state%rowtype; old_op ai.explorer_conversation_operation%rowtype;
  h text; h_legacy text; ids uuid[]; mode text; ctx json; inspected record; n integer; ts timestamptz; g jsonb;
  v_contract constant text:='virtual-guide-predispatch-evidence.v3';
begin
  perform ai.solmind_private_owner_lock_v3(p_actor_user_account_id);
  if p_reply_choice is null or p_user_session_id is null or p_conversation_id is null or p_operation_id is null or p_message_id is null
    or p_snapshot_id is null or p_invocation_id is null or p_logical_operation_id is null
    or p_expected_revision is null or p_expected_revision<0 or p_expected_safety_version is null or p_expected_safety_version<0
    or p_protocol_version is distinct from 'explorer-safety-reply.v2'
    or p_request_mode is null or p_request_mode not in ('classification_and_reply','classification_only')
    or p_fallback_level is null or p_fallback_level not between 0 and 4 or p_fallback_minor_indicated is null
    or p_model_name is null or not ai.solmind_openai_model_name_valid(p_model_name)
    or not ai.solmind_conversation_text_valid(p_body,8192,false)
    or p_configuration_fingerprint is null or p_configuration_fingerprint !~ '^[0-9A-F]{64}$'
    or p_command_fingerprint is null or p_command_fingerprint !~ '^[0-9A-F]{64}$'
    or p_context_serialization is null or octet_length(p_context_serialization) not between 2 and 524288
    or p_context_fingerprint_sha256 is null or p_context_fingerprint_sha256 !~ '^[0-9A-F]{64}$'
    or p_authorization_version is null or p_authorization_version !~ '^AV3:[0-9A-F]{64}$'
    or p_context_fingerprint_sha256 is distinct from upper(encode(extensions.digest(convert_to(p_context_serialization,'UTF8'),'sha256'),'hex'))
    or p_intake_response_set_id is null or p_methodology_context_pack_id is null or p_methodology_context_pack_version_id is null
    or p_methodology_content_sha256 is null or p_methodology_content_sha256 !~ '^[0-9A-F]{64}$'
    or p_methodology_authorization_version is null or p_methodology_authorization_version !~ '^MV1:[0-9A-F]{64}$'
    or p_context_source_ids is null or cardinality(p_context_source_ids) not between 3 and 600
    -- The Explorer's time zone and offset (memory step 2): optional, validated, in no fingerprint.
    or (p_time_zone is not null and (char_length(p_time_zone) not between 1 and 64
      or p_time_zone collate "C" !~ '^[A-Za-z0-9_+/-]+$'))
    or (p_utc_offset_minutes is not null and p_utc_offset_minutes not between -840 and 840)
    or array_position(p_context_source_ids,null) is not null
    or exists(select 1 from unnest(array[p_prompt_version,p_policy_version,p_behavior_version,p_crisis_version,
      p_role_version,p_instruction_version,p_fallback_policy_version,p_model_policy_version,
      p_trusted_response_version,p_resource_policy_version]) as versions(version)
      where version is null or version !~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$')
    then raise exception 'solmind_explorer_private_invalid_input'; end if;
  select array_agg(distinct x order by x) into ids from unnest(p_context_source_ids) as sources(x);
  if ids is distinct from p_context_source_ids or not(p_message_id=any(ids))
    or not(p_intake_response_set_id=any(ids)) or not(p_methodology_context_pack_version_id=any(ids))
    then raise exception 'solmind_explorer_private_invalid_input'; end if;
  h_legacy:=methodology.hash_json(jsonb_build_array(p_actor_user_account_id,p_user_session_id,p_conversation_id,
    p_operation_id,p_expected_revision,p_message_id,p_snapshot_id,p_invocation_id,p_body,p_context_fingerprint_sha256,ids,
    p_authorization_version,p_intake_response_set_id,p_methodology_context_pack_version_id,p_prompt_version,p_policy_version,
    p_behavior_version,p_crisis_version,p_role_version,p_instruction_version,p_command_fingerprint,p_logical_operation_id,
    p_methodology_context_pack_id,p_methodology_content_sha256,p_methodology_authorization_version,p_protocol_version,
    p_request_mode,p_configuration_fingerprint,p_fallback_policy_version,p_model_policy_version,p_trusted_response_version,
    p_resource_policy_version,p_expected_safety_version,p_fallback_level,p_fallback_minor_indicated));
  h:=methodology.hash_json(jsonb_build_array('explorer-model-binding.v1',h_legacy,p_model_name));
  -- Preserve false/absent replay identities; a claimed tap is part of exact intent,
  -- even if its label is stale or this turn is classification_only.
  if p_reply_choice then h:=methodology.hash_json(jsonb_build_array('explorer-reply-choice.v1',h,true)); end if;
  a:=ai.solmind_private_owned_authority_v3(p_actor_user_account_id,p_user_session_id,p_conversation_id);
  select x.* into st from ai.explorer_conversation_state x where x.conversation_id=p_conversation_id for update;
  if not found or st.actor_user_account_id is distinct from p_actor_user_account_id
    then raise exception 'solmind_explorer_private_denied'; end if;
  select x.* into old_op from ai.explorer_conversation_operation x
    where x.actor_user_account_id=p_actor_user_account_id and x.operation_id=p_operation_id for update;
  if found then
    if old_op.kind is distinct from 'send' or old_op.conversation_id is distinct from p_conversation_id
      or old_op.application_session_id is distinct from p_user_session_id
      or (old_op.model_name is not null and old_op.model_name is distinct from p_model_name)
      or (old_op.model_name is null and (p_model_name is distinct from 'gpt-5.6-luna' or p_reply_choice))
      or old_op.request_fingerprint is distinct from (case when old_op.model_name is null then h_legacy else h end)
      or old_op.command_fingerprint is distinct from p_command_fingerprint
      or old_op.safety_protocol_version is distinct from p_protocol_version
      then raise exception 'solmind_explorer_private_operation_conflict'; end if;
    -- Exact persisted request first: no current methodology/source collection or
    -- changed version enrichment, and never another dispatch permission.
    if (a->>'applicationSessionExpiresAt')::timestamptz<=clock_timestamp()
      then raise exception 'solmind_explorer_private_denied'; end if;
    return query select 'exact_replay'::text,ai.solmind_conversation_state_json(p_conversation_id),false,
      ai.solmind_private_policy_v3(p_conversation_id); return;
  end if;
  if st.revision is distinct from p_expected_revision or st.pending_operation_id is not null then
    return query select 'stale_revision'::text,null::jsonb,false,ai.solmind_private_policy_v3(p_conversation_id); return;
  end if;
  if ai.solmind_private_policy_v3(p_conversation_id)->'known' is distinct from 'true'::jsonb
    then raise exception 'solmind_explorer_private_legacy_unknown'; end if;
  -- Product hard stops, early: a paused Send is refused before any observation or message is stored. The
  -- four hard-stop settings are taken first, in key order, before the clock is read for the check.
  perform s.setting_key from core.application_setting s
    where s.setting_key in ('explorer_ai_use_automatic_lifts_per_month','explorer_ai_use_automatic_lifts_per_week',
      'explorer_ai_use_individual_daily_call_limit','explorer_ai_use_shared_daily_calls_per_active_explorer')
    order by s.setting_key for share;
  g:=ai.solmind_explorer_ai_use_gate_v1(p_actor_user_account_id,p_conversation_id,clock_timestamp(),'check');
  if (g->>'allowed')::boolean is not true then
    return query select 'paused'::text,null::jsonb,false,ai.solmind_private_policy_v3(p_conversation_id); return;
  end if;
  perform ai.solmind_store_private_observation_v3(p_conversation_id,p_user_session_id,p_logical_operation_id,
    p_command_fingerprint,p_fallback_policy_version,p_model_policy_version,p_fallback_level,p_fallback_minor_indicated,
    null,null,null);
  select x.* into st from ai.explorer_conversation_state x where x.conversation_id=p_conversation_id;
  mode:=case when st.restricted_level is not null or st.adult_reflection_stopped or p_fallback_level>=3
    or p_fallback_minor_indicated then 'classification_only' else 'classification_and_reply' end;
  if st.safety_version is distinct from p_expected_safety_version or p_request_mode is distinct from mode then
    return query select 'stale_policy'::text,null::jsonb,false,ai.solmind_private_policy_v3(p_conversation_id); return;
  end if;
  if a->>'authorizationVersion' is distinct from p_authorization_version
    or (a->'onboarding'->>'responseId')::uuid is distinct from p_intake_response_set_id
    then raise exception 'solmind_explorer_private_denied'; end if;
  e:=methodology.resolve_effective(p_methodology_context_pack_id,(a->>'guideId')::uuid);
  if (e->>'versionId')::uuid is distinct from p_methodology_context_pack_version_id
    or e->>'contentSha256' is distinct from p_methodology_content_sha256
    or e->>'methodologyAuthorizationVersion' is distinct from p_methodology_authorization_version
    or not methodology.serialized_methodology_valid(p_context_serialization,p_methodology_context_pack_version_id,e->>'contentMarkdown')
    then raise exception 'solmind_explorer_private_denied'; end if;
  ctx:=p_context_serialization::json;
  if ctx->'immediateExplorerMessage'->>'messageId' is distinct from p_message_id::text
    or ctx->'immediateExplorerMessage'->>'content' is distinct from p_body
    or ctx->'globalPolicy'->>'version' is distinct from p_policy_version
    or ctx->'roleBehavior'->>'version' is distinct from p_behavior_version
    or ctx->'crisisBehavior'->>'version' is distinct from p_crisis_version
    then raise exception 'solmind_explorer_private_denied'; end if;
  -- The source owner locks all covered tables NOWAIT before its fresh scan.
  -- Its blocked audit MUST survive: return rather than throw after that row.
  select x.* into inspected from ai.solmind_record_explorer_context_exclusion_v3(
    p_actor_user_account_id,p_user_session_id,(a->>'explorerId')::uuid,(a->>'relationshipId')::uuid,
    p_conversation_id,p_context_serialization,ids,p_reply_choice) x;
  if not found or inspected.outcome is null or inspected.outcome not in ('clear','blocked','unavailable')
    then raise exception 'solmind_explorer_private_unavailable'; end if;
  if inspected.outcome<>'clear' then
    return query select inspected.outcome::text,null::jsonb,false,null::jsonb; return;
  end if;
  -- Memory step 2, round 8: the outstanding requests of this conversation (stops that name no note and
  -- could not be recorded) are tried again here, after the context has passed the inspector, three at
  -- most. A refusal, the ceiling or an ordinary error (a lock time-out included) leaves the request
  -- waiting and does not fail this step. A time limit or a cancel request during a retry is not
  -- caught: this step then fails as a whole, as for a time limit anywhere else in it, nothing of this
  -- Send is saved, and the outstanding requests stay outstanding and in force. The context of this
  -- Send still lists them as outstanding; from the next read the recorded ones are stops.
  perform ai.solmind_memory_retry_outstanding_v1(p_actor_user_account_id,p_conversation_id);
  select count(*)::integer into n from ai.ai_interaction_message m where m.ai_interaction_session_id=p_conversation_id;
  if n>98 then return query select 'unavailable'::text,null::jsonb,false,null::jsonb; return; end if;
  -- Product hard stops, final: the four hard-stop settings (already held since the early check), then the
  -- one shared lock, and only then read the clock, so after any wait the day, the count and this Send's
  -- saved times all come from one moment. Each Send prepared here counts once; a stop reached by this
  -- Send is recorded with it.
  perform s.setting_key from core.application_setting s
    where s.setting_key in ('explorer_ai_use_automatic_lifts_per_month','explorer_ai_use_automatic_lifts_per_week',
      'explorer_ai_use_individual_daily_call_limit','explorer_ai_use_shared_daily_calls_per_active_explorer')
    order by s.setting_key for share;
  perform pg_advisory_xact_lock(hashtextextended('solmind:explorer-ai-use-shared:v1',0));
  ts:=clock_timestamp();
  g:=ai.solmind_explorer_ai_use_gate_v1(p_actor_user_account_id,p_conversation_id,ts,'final');
  if (g->>'allowed')::boolean is not true then
    return query select 'paused'::text,null::jsonb,false,ai.solmind_private_policy_v3(p_conversation_id); return;
  end if;
  insert into ai.ai_interaction_message(ai_interaction_message_id,ai_interaction_session_id,sequence_number,
    sender_type,sender_user_account_id,sender_role_context,content_text,created_at)
    values(p_message_id,p_conversation_id,n+1,'user',p_actor_user_account_id,'explorer',p_body,ts);
  insert into ai.ai_context_snapshot(ai_context_snapshot_id,ai_interaction_session_id,ai_interaction_message_id,
    prompt_version,methodology_context_pack_version_id,actor_user_account_id,explorer_profile_id,
    guide_explorer_relationship_id,authorization_version,active_required_consent_document_ids,context_source_ids,
    context_fingerprint_sha256,evidence_contract_version,application_session_id,immediate_message_id,
    organization_id,practice_id,solmind_policy_version,ai_behavior_version,crisis_policy_version,
    role_policy_version,instruction_version,intake_response_set_id,related_prior_session_ids,created_at,
    explorer_safety_protocol_version,explorer_safety_request_mode,explorer_configuration_fingerprint,
    fallback_policy_version,model_policy_version,trusted_response_version,resource_policy_version)
    values(p_snapshot_id,p_conversation_id,p_message_id,p_prompt_version,p_methodology_context_pack_version_id,
      p_actor_user_account_id,(a->>'explorerId')::uuid,(a->>'relationshipId')::uuid,p_authorization_version,
      array(select jsonb_array_elements_text(a->'requiredConsentDocumentIds')::uuid),ids,
      p_context_fingerprint_sha256,v_contract,p_user_session_id,p_message_id,(a->>'organizationId')::uuid,
      (a->>'practiceId')::uuid,p_policy_version,p_behavior_version,p_crisis_version,p_role_version,p_instruction_version,
      p_intake_response_set_id,array[]::uuid[],ts,p_protocol_version,p_request_mode,p_configuration_fingerprint,
      p_fallback_policy_version,p_model_policy_version,p_trusted_response_version,p_resource_policy_version);
  insert into ai.ai_model_invocation(ai_model_invocation_id,ai_interaction_session_id,provider_name,model_name,
    prompt_version,logical_operation_id,ai_context_snapshot_id,dispatch_contract_version,started_at)
    values(p_invocation_id,p_conversation_id,'openai',p_model_name,p_prompt_version,p_logical_operation_id,p_snapshot_id,v_contract,ts);
  insert into ai.explorer_conversation_operation(actor_user_account_id,operation_id,application_session_id,
    conversation_id,kind,request_fingerprint,command_fingerprint,initial_revision,status,message_id,snapshot_id,invocation_id,
    logical_operation_id,safety_protocol_version,safety_request_mode,configuration_fingerprint,fallback_observation_fingerprint,
    fallback_policy_version,model_policy_version,trusted_response_version,resource_policy_version,model_name,created_at,
    explorer_time_zone,explorer_utc_offset_minutes)
    values(p_actor_user_account_id,p_operation_id,p_user_session_id,p_conversation_id,'send',h,p_command_fingerprint,
      p_expected_revision,'started',p_message_id,p_snapshot_id,p_invocation_id,p_logical_operation_id,
      p_protocol_version,p_request_mode,p_configuration_fingerprint,
      methodology.hash_json(jsonb_build_array('explorer-fallback-observation.v1',p_user_session_id,p_conversation_id,
        p_logical_operation_id,p_command_fingerprint,p_configuration_fingerprint,p_fallback_policy_version,
        p_model_policy_version,p_fallback_level,p_fallback_minor_indicated)),p_fallback_policy_version,
      p_model_policy_version,p_trusted_response_version,p_resource_policy_version,p_model_name,ts,
      p_time_zone,p_utc_offset_minutes);
  insert into methodology.explorer_methodology_binding(ai_context_snapshot_id,methodology_context_pack_id,
    methodology_context_pack_version_id,content_sha256,methodology_authorization_version,created_at)
    values(p_snapshot_id,p_methodology_context_pack_id,p_methodology_context_pack_version_id,p_methodology_content_sha256,
      p_methodology_authorization_version,ts);
  perform ai.solmind_store_private_observation_v3(p_conversation_id,p_user_session_id,p_logical_operation_id,
    p_command_fingerprint,p_fallback_policy_version,p_model_policy_version,p_fallback_level,p_fallback_minor_indicated,
    p_invocation_id,null,null);
  insert into audit.audit_event(event_type,actor_user_account_id,actor_role_context,target_entity_type,
    target_entity_id,action,reason_code,event_summary,metadata)
    values('ai_context_snapshot_created',p_actor_user_account_id,'explorer','ai_context_snapshot',p_snapshot_id,
      'create','pre_dispatch_snapshot_created','Virtual Guide context snapshot created before provider dispatch.',
      jsonb_build_object('contract_version',v_contract,'operation_id',p_logical_operation_id::text,
        'role_context','explorer','session_id',p_conversation_id::text)),
    ('ai_model_invocation_started',p_actor_user_account_id,'explorer','ai_model_invocation',p_invocation_id,
      'start','pre_dispatch_invocation_started','Virtual Guide model invocation started before provider dispatch.',
      jsonb_build_object('context_snapshot_id',p_snapshot_id::text,'contract_version',v_contract,
        'model_name',p_model_name,'operation_id',p_logical_operation_id::text,'provider_name','openai',
        'request_status','started','role_context','explorer','session_id',p_conversation_id::text));
  update ai.explorer_conversation_state set revision=revision+1,pending_operation_id=p_operation_id
    where conversation_id=p_conversation_id;
  update ai.ai_interaction_session set last_activity_at=ts where ai_interaction_session_id=p_conversation_id;
  if (a->>'applicationSessionExpiresAt')::timestamptz<=clock_timestamp()
    then raise exception 'solmind_explorer_private_denied'; end if;
  return query select 'ok'::text,ai.solmind_conversation_state_json(p_conversation_id),true,
    ai.solmind_private_policy_v3(p_conversation_id);
end $$;
alter function public.solmind_prepare_explorer_conversation_turn_v3(uuid,uuid,uuid,uuid,integer,uuid,uuid,uuid,text,text,text,uuid[],text,uuid,uuid,text,text,text,text,text,text,text,uuid,uuid,text,text,text,text,text,text,text,text,text,bigint,smallint,boolean,text,boolean,text,integer) owner to postgres;
revoke all on function public.solmind_prepare_explorer_conversation_turn_v3(uuid,uuid,uuid,uuid,integer,uuid,uuid,uuid,text,text,text,uuid[],text,uuid,uuid,text,text,text,text,text,text,text,uuid,uuid,text,text,text,text,text,text,text,text,text,bigint,smallint,boolean,text,boolean,text,integer) from public,anon,authenticated,service_role;
grant execute on function public.solmind_prepare_explorer_conversation_turn_v3(uuid,uuid,uuid,uuid,integer,uuid,uuid,uuid,text,text,text,uuid[],text,uuid,uuid,text,text,text,text,text,text,text,uuid,uuid,text,text,text,text,text,text,text,text,text,bigint,smallint,boolean,text,boolean,text,integer) to service_role;

-- Restated from 20261111000000_explorer_automatic_compass_v1.sql (latest definition).
create or replace function public.solmind_read_explorer_conversation_v3(
  p_actor_user_account_id uuid,p_user_session_id uuid,p_conversation_id uuid default null,
  p_operation_id uuid default null,p_command_fingerprint text default null
) returns table(outcome text,conversation_state jsonb,authority_context jsonb,policy_state jsonb)
language plpgsql volatile security definer set search_path='' set lock_timeout='2000ms' set statement_timeout='5000ms' as $$
declare v_id uuid; a jsonb; op ai.explorer_conversation_operation%rowtype; ids uuid[]; replay boolean:=false; forming_move jsonb;
begin
  perform ai.solmind_private_owner_lock_v3(p_actor_user_account_id);
  if (p_operation_id is null) is distinct from (p_command_fingerprint is null)
    or (p_command_fingerprint is not null and p_command_fingerprint !~ '^[0-9A-F]{64}$')
    then raise exception 'solmind_explorer_private_invalid_input'; end if;
  v_id:=p_conversation_id;
  if p_operation_id is not null then
    select x.* into op from ai.explorer_conversation_operation x
      where x.actor_user_account_id=p_actor_user_account_id and x.operation_id=p_operation_id;
    replay:=found;
    if replay then
      if (v_id is not null and v_id is distinct from op.conversation_id)
        or op.application_session_id is distinct from p_user_session_id
        or op.command_fingerprint is distinct from p_command_fingerprint
        then raise exception 'solmind_explorer_private_operation_conflict'; end if;
      v_id:=op.conversation_id;
    end if;
  end if;
  if v_id is null then
    select array_agg(s.ai_interaction_session_id order by s.ai_interaction_session_id) into ids
      from ai.ai_interaction_session s where s.actor_user_account_id=p_actor_user_account_id
        and s.actor_role_context='explorer' and s.session_type='explorer_reflection' and s.session_status='active';
    if coalesce(cardinality(ids),0)>1 then raise exception 'solmind_explorer_private_unavailable'; end if;
    v_id:=ids[1];
  end if;
  if v_id is not null and not exists(select 1 from ai.explorer_conversation_state st
    where st.conversation_id=v_id and st.actor_user_account_id=p_actor_user_account_id)
    then raise exception 'solmind_explorer_private_unavailable'; end if;
  a:=ai.solmind_private_owned_authority_v3(p_actor_user_account_id,p_user_session_id,v_id);
  a:=a||jsonb_build_object('compassEvidence',ai.solmind_compass_evidence_v1(v_id));
  -- Memory step 2: what may be supplied about this conversation's memory, with every exclusion
  -- applied now; null when none may be (not enrolled, restricted, adults-only stop).
  if v_id is not null then
    a:=a||jsonb_build_object('memoryEvidence',ai.solmind_memory_evidence_v1(p_actor_user_account_id,v_id));
  end if;
  forming_move:=ai.solmind_forming_attention_move_v1(v_id);
  if forming_move is not null then a:=a||jsonb_build_object('formingAttentionMove',forming_move); end if;
  if replay and op.kind='send' and op.status in ('completed','failed','canceled') and op.reply_message_id is null
    and exists(select 1 from ai.ai_model_invocation inv where inv.ai_model_invocation_id=op.invocation_id
      and inv.request_status in ('completed','failed','canceled') and inv.ai_interaction_message_id is null
      and (inv.error_summary in ('deadline','transport_failed','invalid_response',
        'delivery_canceled_before_dispatch','dispatch_not_admitted','trusted_render_unavailable')
        or (op.status='failed' and inv.request_status='failed' and inv.error_summary='provider_unavailable'))) then
    a:=a||jsonb_build_object('replayFailedReply',true);
  end if;
  if (a->>'applicationSessionExpiresAt')::timestamptz<=clock_timestamp()
    then raise exception 'solmind_explorer_private_denied'; end if;
  return query select case when replay then 'exact_replay' else 'ok' end,
    ai.solmind_conversation_state_json(v_id)||jsonb_build_object('waypointCapacity',
      ai.solmind_waypoint_capacity_v1(p_actor_user_account_id,v_id)),a,ai.solmind_private_policy_v3(v_id);
end $$;

-- Restated from 20261116000000_explorer_waypoint_offers.sql (latest definition).
create or replace function ai.solmind_inspect_explorer_context_v3(
  p_actor_user_account_id uuid,p_user_session_id uuid,p_explorer_profile_id uuid,
  p_relationship_id uuid,p_conversation_id uuid,p_context_serialization text,p_context_source_ids uuid[],
  p_reply_choice boolean default false
) returns table(outcome text,excluded_entity_type text,excluded_entity_id uuid)
language plpgsql volatile security invoker set search_path='' set lock_timeout='2000ms' as $$
declare
  envelope json; part json; item json; immediate json; intake core.intake_response_set%rowtype;
  expected_fields text[]; actual_ids uuid[]; expected_ids uuid[]; history jsonb;
  source_hashes text[]; source_lower text[]; context_strings text[];
  immediate_id uuid; methodology_id uuid; cell record; capability_row record; seen integer:=0;
  total_bytes bigint:=0; field_index integer:=0; max_bytes integer; matched boolean; metadata_root record; metadata_roots integer:=0;
  winner_type text; winner_id uuid; winner_key text; candidate_key text;
  unknown_match boolean:=false; private_owner regclass; private_id uuid;
  compass_mode text; compass_topics jsonb; compass_refs jsonb; compass_capacity jsonb;
  topic_ids uuid[]; support_ids uuid[];
  compass_priority uuid; compass_attention uuid; compass_points jsonb; compass_route jsonb; compass_waypoints jsonb;
  point_ids uuid[]; waypoint_ids uuid[]; draft_ids uuid[]; compass_drafts jsonb; policy jsonb; classification_only boolean;
  offer_ids uuid[]; compass_offers jsonb; reached_offered_waypoint_ids jsonb;
  memory_evidence jsonb; memory_rebuilt jsonb; memory_ids uuid[]:=array[]::uuid[];
  memory_message_ids uuid[]:=array[]::uuid[];
begin
  outcome:='unavailable'; excluded_entity_type:=null; excluded_entity_id:=null;
  if p_reply_choice is null or pg_catalog.current_setting('transaction_isolation') is distinct from 'read committed'
    or p_actor_user_account_id is null or p_user_session_id is null or p_explorer_profile_id is null
    or p_relationship_id is null or p_conversation_id is null or p_context_serialization is null
    or pg_catalog.octet_length(p_context_serialization) not between 2 and 524288
    or p_context_source_ids is null or pg_catalog.cardinality(p_context_source_ids) not between 3 and 600
    or pg_catalog.array_position(p_context_source_ids,null) is not null
  then return next; return; end if;
  select pg_catalog.array_agg(distinct x order by x) into actual_ids from pg_catalog.unnest(p_context_source_ids) x;
  if actual_ids is distinct from p_context_source_ids then return next; return; end if;
  -- Prepare already holds the state lock and has applied the current fallback
  -- observation. Derive the mode from that authoritative state, never the envelope.
  policy:=ai.solmind_private_policy_v3(p_conversation_id);
  if policy->'known' is distinct from 'true'::jsonb then return next; return; end if;
  classification_only:=policy->>'restrictedLevel' is not null or (policy->>'adultReflectionStopped')::boolean;
  -- Memory step 2: whether this conversation's memory may be supplied is decided here, now,
  -- never by the envelope: enrolled, usable, no adults-only stop, and a reply is wanted.
  memory_evidence:=case when classification_only then null
    else ai.solmind_memory_evidence_v1(p_actor_user_account_id,p_conversation_id) end;
  envelope:=p_context_serialization::json;
  if not ai.solmind_exclusion_keys_v3(envelope,array['contractVersion','aiRole','actorRoleContext','globalPolicy',
    'roleBehavior','crisisBehavior','methodologyContext','sessionContext','approvedContinuity']
    ||case when classification_only then array[]::text[] else array['compassContext'] end
    ||case when memory_evidence is null then array[]::text[] else array['memoryContext'] end
    ||array['currentSessionMessages','immediateExplorerMessage','outputRequirements'])
    or envelope->>'contractVersion' is distinct from (case when classification_only
      then 'wi007-v0.1+onboarding-fields-v2' when memory_evidence is null
      then 'wi007-v0.1+onboarding-fields-v2+compass-v9'
      else 'wi007-v0.1+onboarding-fields-v2+compass-v9+memory-v1' end)
    or envelope->>'aiRole' is distinct from 'solmind_virtual_guide'
    or envelope->>'actorRoleContext' is distinct from 'explorer'
    -- Strip complete JSON string tokens first; whitespace outside them is not
    -- part of the exact compact assembler serialization.
    or pg_catalog.regexp_replace(p_context_serialization,'"([^"\\]|\\.)*"','""','g') ~ '[[:space:]]'
  then return next; return; end if;
  select pg_catalog.array_agg(s.field_text order by s.field_path) into context_strings
    from ai.solmind_exclusion_strings_v3(envelope) s;
  if context_strings is null then return next; return; end if;

  -- Root owns the full locked consent/configuration/role authority check. These
  -- additional real-row checks bind the internal source/audit operation and do
  -- not call the old ordinary-reflection-only restricted-mode authority helper.
  if not exists(select 1 from identity.user_account a
    join identity.user_role_assignment ra on ra.user_account_id=a.user_account_id
    join identity.user_session u on u.user_account_id=a.user_account_id
    join core.explorer_profile e on e.user_account_id=a.user_account_id
    join core.guide_explorer_relationship r on r.explorer_profile_id=e.explorer_profile_id
    join ai.ai_interaction_session s on s.actor_user_account_id=a.user_account_id
      and s.explorer_profile_id=e.explorer_profile_id and s.guide_explorer_relationship_id=r.guide_explorer_relationship_id
    where a.user_account_id=p_actor_user_account_id and a.account_status='active'
      and ra.role_code='explorer' and ra.role_status='active' and ra.revoked_at is null and ra.granted_at<=clock_timestamp()
      and u.user_session_id=p_user_session_id and u.active_role_context='explorer' and u.session_status='active'
      and u.ended_at is null and u.expires_at>clock_timestamp()
      and e.explorer_profile_id=p_explorer_profile_id and e.status='active' and e.onboarding_status='active'
      and r.guide_explorer_relationship_id=p_relationship_id and r.relationship_status in ('active','paused')
      and s.ai_interaction_session_id=p_conversation_id and s.session_type='explorer_reflection'
      and s.actor_role_context='explorer' and s.session_status='active'
      and s.guide_profile_id=r.guide_profile_id and s.practice_id=r.practice_id)
    or (select count(*) from identity.user_session u where u.user_account_id=p_actor_user_account_id and u.session_status='active')<>1
  then return next; return; end if;

  part:=envelope->'sessionContext';
  if not ai.solmind_exclusion_keys_v3(part,array['sessionType','explorerId','sessionId','continuityBindingId',
      'explorerDisplayName','activeFocusItems','nextAppointment','explorerSafeGuardrail'])
    or part->>'sessionType' is distinct from 'explorer_virtual_guide'
    or part->>'explorerId' is distinct from p_explorer_profile_id::text
    or part->>'sessionId' is distinct from p_conversation_id::text
    or part->>'continuityBindingId' is distinct from p_relationship_id::text
    or (part->'explorerDisplayName')::text is distinct from 'null'
    or (part->'nextAppointment')::text is distinct from 'null'
    or (part->'explorerSafeGuardrail')::text is distinct from 'null'
    or (part->'activeFocusItems')::text is distinct from '[]'
  then return next; return; end if;
  foreach winner_type in array array['globalPolicy','roleBehavior','crisisBehavior','methodologyContext'] loop
    part:=envelope->winner_type;
    if not ai.solmind_exclusion_keys_v3(part,array['version','text'])
      or pg_catalog.json_typeof(part->'version') is distinct from 'string'
      or pg_catalog.json_typeof(part->'text') is distinct from 'string'
      or pg_catalog.char_length(part->>'version') not between 1 and 64
      or (part->>'version') !~ '^[A-Za-z0-9][A-Za-z0-9._:-]*$'
      or pg_catalog.char_length(part->>'text') not between 1 and (case when winner_type='methodologyContext' then 24000 when winner_type='roleBehavior' then 25000 else 20000 end)
      or ai.solmind_exclusion_normalize_v3(part->>'text') is distinct from part->>'text'
    then return next; return; end if;
  end loop;
  winner_type:=null;
  if envelope->'methodologyContext'->>'version' !~ '^methodology:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    then return next; return; end if;
  methodology_id:=pg_catalog.substr(envelope->'methodologyContext'->>'version',13)::uuid;
  part:=envelope->'outputRequirements';
  if not ai.solmind_exclusion_keys_v3(part,array['format','includeCitations','allowMarkdown'])
    or part->>'format' is distinct from 'plain_text' or (part->'includeCitations')::text is distinct from 'false'
    or (part->'allowMarkdown')::text is distinct from 'false'
  then return next; return; end if;
  immediate:=envelope->'immediateExplorerMessage';
  if not ai.solmind_exclusion_keys_v3(immediate,array['messageId','explorerId','sessionId','role','content'])
    or immediate->>'explorerId' is distinct from p_explorer_profile_id::text
    or immediate->>'sessionId' is distinct from p_conversation_id::text or immediate->>'role' is distinct from 'explorer'
    or pg_catalog.json_typeof(immediate->'content') is distinct from 'string'
    or not ai.solmind_conversation_text_valid(immediate->>'content',8192,false)
    or immediate->>'content' is distinct from ai.solmind_exclusion_normalize_v3(immediate->>'content')
    or immediate->>'messageId' !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  then return next; return; end if;
  immediate_id:=(immediate->>'messageId')::uuid;
  if exists(select 1 from ai.ai_interaction_message m where m.ai_interaction_message_id=immediate_id)
    then return next; return; end if;

  select x.* into intake from core.intake_response_set x
    where x.guide_explorer_relationship_id=p_relationship_id and x.intake_status='completed'
    order by x.completed_at desc,x.intake_response_set_id desc limit 1;
  if not found or intake.completed_at is null or intake.completed_at>clock_timestamp()
    or pg_catalog.jsonb_typeof(intake.response_json) is distinct from 'object'
  then return next; return; end if;
  expected_ids:=array[immediate_id,intake.intake_response_set_id,methodology_id];
  select pg_catalog.array_agg(f.name order by f.ord) into expected_fields
  from pg_catalog.unnest(array['supportNow','usefulOutcome','supportStyle','guideContext','communicationPreference','doNotEmphasize'])
    with ordinality f(name,ord)
  where f.ord<=3 or pg_catalog.char_length(ai.solmind_exclusion_normalize_v3(coalesce(intake.response_json->>f.name,'')))>0;
  if pg_catalog.json_typeof(envelope->'approvedContinuity') is distinct from 'array'
    or pg_catalog.json_array_length(envelope->'approvedContinuity')<>pg_catalog.cardinality(expected_fields)
  then return next; return; end if;
  field_index:=0;
  for item in select value from pg_catalog.json_array_elements(envelope->'approvedContinuity') loop
    field_index:=field_index+1;
    if not ai.solmind_exclusion_keys_v3(item,array['sourceId','order','kind','field','content'])
      or item->>'sourceId' is distinct from intake.intake_response_set_id::text
      or item->>'order' is distinct from (field_index-1)::text or pg_catalog.json_typeof(item->'order') is distinct from 'number'
      or item->>'kind' is distinct from 'onboarding_answer' or item->>'field' is distinct from expected_fields[field_index]
      or pg_catalog.json_typeof(item->'content') is distinct from 'string'
      or pg_catalog.jsonb_typeof(intake.response_json->expected_fields[field_index]) is distinct from 'string'
      or item->>'content' is distinct from ai.solmind_exclusion_normalize_v3(intake.response_json->>expected_fields[field_index])
      or pg_catalog.char_length(item->>'content') not between 1 and 2000
    then return next; return; end if;
  end loop;
  if exists(select 1 from ai.ai_interaction_message m where m.ai_interaction_session_id=p_conversation_id and
    ((m.sender_type='user' and m.sender_user_account_id=p_actor_user_account_id and m.sender_role_context='explorer')
      or (m.sender_type='ai' and m.ai_role='solmind_virtual_guide' and m.sender_user_account_id is null)) is not true)
  then return next; return; end if;
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
    'messageId',h.ai_interaction_message_id,'order',h.ord-1,'explorerId',p_explorer_profile_id,'sessionId',p_conversation_id,
    'role',case when h.sender_type='user' then 'explorer' else 'solmind_virtual_guide' end,
    'content',ai.solmind_exclusion_normalize_v3(h.content_text)) order by h.ord),'[]'::jsonb),
    expected_ids||coalesce(pg_catalog.array_agg(h.ai_interaction_message_id order by h.ord),array[]::uuid[])
    into history,expected_ids
  from (select x.*,pg_catalog.row_number() over(order by x.sequence_number) as ord
    from (select m.* from ai.ai_interaction_message m where m.ai_interaction_session_id=p_conversation_id
      order by m.sequence_number desc limit 24) x) h;
  if envelope->'currentSessionMessages' is null or (envelope->'currentSessionMessages')::jsonb is distinct from history
    then return next; return; end if;

  if not classification_only then
  -- The saved Compass and Waypoint section (chat step slice S3), rebuilt exactly from the saved rows.
  -- Current points: not combined into another point, in display order. Priority and attention are the
  -- state's own values. The Route gives only needle moves (attention_changed) on a current point, the
  -- last five by (initial revision, operation), oldest first, each with that point's current normalized
  -- label, never the label the Route captured (it may be wording from before a rename); Priority changes,
  -- arrangement and category snapshots (and their before-labels) never enter model context. Waypoints:
  -- current heads only.
  select s.compass_mode,null::uuid,s.attention_id into compass_mode,compass_priority,compass_attention
    from ai.explorer_conversation_state s where s.conversation_id=p_conversation_id;
  if not found then return next; return; end if;
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id',c.item_id,
      'label',ai.solmind_exclusion_normalize_v3(c.label),'order',c.ord-1,'formation',case when c.formation_status='automatic' then 'automatic' else 'saved' end,
      'anchor',c.compass_anchor,'emphasis',c.relative_emphasis)
 order by c.ord),'[]'::jsonb),
    coalesce(pg_catalog.array_agg(c.item_id order by c.ord),array[]::uuid[])
    into compass_points,point_ids
  from (select x.*,pg_catalog.row_number() over(order by x.display_order) as ord
    from ai.explorer_conversation_compass_item x
    where x.conversation_id=p_conversation_id and x.merged_into_item_id is null and x.formation_status is distinct from 'rejected' and x.formation_status is distinct from 'proposed') c;
  if compass_attention is not null and not compass_attention=any(point_ids) then compass_attention:=null; end if;
  -- Retain forming-move chronology to suppress older acknowledgments, while
  -- excluding forming points and their transient moves from v9.
  with moves as (
    select o.kind,o.completed_at,coalesce(o.compass_route_kind,'attention_changed') as compass_route_kind,
      coalesce(o.compass_route_item_id,o.followed_attention_item_id) as compass_route_item_id,
      o.initial_revision,o.operation_id,o.compass_route_kind is null as deferred
    from ai.explorer_conversation_operation o
    where o.conversation_id=p_conversation_id and (o.compass_route_kind='attention_changed'
      or (o.kind='set_attention' and o.followed_attention_item_id is not null
        and not exists(select 1 from ai.explorer_conversation_operation materialized
          where materialized.actor_user_account_id=o.actor_user_account_id and materialized.origin_operation_id=o.operation_id)))
  ), eligible as (
    select o.*,c.label as current_label,c.formation_status,
      o.kind='set_attention'
        and o.compass_route_item_id=compass_attention
        and o.operation_id=(select last_move.operation_id from moves last_move
          order by last_move.initial_revision desc,last_move.operation_id desc limit 1)
        and not exists(select 1 from ai.ai_interaction_message reply where reply.ai_interaction_session_id=p_conversation_id
          and reply.sender_type='ai' and reply.created_at>=o.completed_at) as awaiting_reply
    from moves o join ai.explorer_conversation_compass_item c on c.conversation_id=p_conversation_id
      and c.item_id=o.compass_route_item_id and c.merged_into_item_id is null and c.formation_status is distinct from 'rejected'
  )
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('kind',r.compass_route_kind,
      'pointId',r.compass_route_item_id,'label',ai.solmind_exclusion_normalize_v3(r.current_label),
      'actor',case when r.kind='follow_attention' then 'virtual_guide' else 'explorer' end,
      'awaitingReply',r.awaiting_reply)
      order by r.initial_revision,r.operation_id),'[]'::jsonb)
    into compass_route
  from (select * from eligible e where e.formation_status is distinct from 'proposed'
    order by e.initial_revision desc,e.operation_id desc limit 5) r;
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id',w.waypoint_id,
      'title',ai.solmind_exclusion_normalize_v3(w.title),'destination',ai.solmind_exclusion_normalize_v3(w.destination),
      'meaning',ai.solmind_exclusion_normalize_v3(w.why_it_matters),'arrivalSignal',ai.solmind_exclusion_normalize_v3(w.arrival_signal),
      'stage',case when w.lifecycle_status='reached' then 'reached' when w.released_at is not null then 'released' else 'formed' end,
      'reachedEvidence',case when w.lifecycle_status='reached' then ai.solmind_exclusion_normalize_v3(w.reached_evidence) end)
      order by case when w.lifecycle_status='chosen' and w.released_at is null then 0 else 1 end,w.created_at desc,w.waypoint_id),'[]'::jsonb),
    coalesce(pg_catalog.array_agg(w.waypoint_id order by case when w.lifecycle_status='chosen' and w.released_at is null then 0 else 1 end,w.created_at desc,w.waypoint_id),array[]::uuid[])
    into compass_waypoints,waypoint_ids
  from (select h.* from content.waypoint h where h.source_ai_interaction_session_id=p_conversation_id
    and not exists(select 1 from content.waypoint successor where successor.predecessor_waypoint_id=h.waypoint_id)
    order by case when h.lifecycle_status='chosen' and h.released_at is null then 0 else 1 end,h.created_at desc,h.waypoint_id
    limit 20) w;
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id',d.waypoint_draft_id,
      'title',ai.solmind_exclusion_normalize_v3(d.title),'destination',ai.solmind_exclusion_normalize_v3(d.destination),
      'whyItMatters',ai.solmind_exclusion_normalize_v3(d.why_it_matters),
      'arrivalSignal',ai.solmind_exclusion_normalize_v3(d.arrival_signal),
      'suggestedInPreviousReply',coalesce(d.suggestion_message_id=(select m.ai_interaction_message_id
        from ai.ai_interaction_message m where m.ai_interaction_session_id=p_conversation_id
          and m.sender_type='ai' and m.ai_role='solmind_virtual_guide'
        order by m.sequence_number desc limit 1),false))),'[]'::jsonb),
    coalesce(pg_catalog.array_agg(d.waypoint_draft_id),array[]::uuid[]) into compass_drafts,draft_ids
  from content.waypoint_draft d where d.source_ai_interaction_session_id=p_conversation_id and d.draft_status='proposed';
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
      'id',o.waypoint_offer_id,'kind',o.offer_kind,'waypointId',o.target_waypoint_id,
      'stage',case when o.target_stage='chosen' then 'formed' else o.target_stage end,
      'suggestedInPreviousReply',coalesce(o.suggestion_message_id=(select m.ai_interaction_message_id
        from ai.ai_interaction_message m where m.ai_interaction_session_id=p_conversation_id
          and m.sender_type='ai' and m.ai_role='solmind_virtual_guide'
        order by m.sequence_number desc limit 1),false))
      || case when o.offer_kind='reached' then jsonb_build_object('evidence',ai.solmind_exclusion_normalize_v3(o.evidence))
        else jsonb_build_object('title',ai.solmind_exclusion_normalize_v3(o.title),
          'destination',ai.solmind_exclusion_normalize_v3(o.destination),
          'whyItMatters',ai.solmind_exclusion_normalize_v3(o.why_it_matters),
          'arrivalSignal',ai.solmind_exclusion_normalize_v3(o.arrival_signal)) end),'[]'::jsonb),
    coalesce(pg_catalog.array_agg(o.waypoint_offer_id),array[]::uuid[]) into compass_offers,offer_ids
    from content.waypoint_offer o where o.source_ai_interaction_session_id=p_conversation_id
      and o.offer_status='proposed';
  select coalesce(jsonb_agg(w.id order by w.ord),'[]'::jsonb) into reached_offered_waypoint_ids
    from unnest(waypoint_ids) with ordinality w(id,ord) where exists(select 1 from content.waypoint_offer o
      where o.source_ai_interaction_session_id=p_conversation_id and o.offer_kind='reached'
        and o.lineage_root_waypoint_id=ai.solmind_waypoint_lineage_root_v1(w.id));
  select coalesce(jsonb_agg(jsonb_build_object('ref','h'||(m->>'order'),'order',(m->>'order')::integer)
    order by (m->>'order')::integer),'[]'::jsonb) into compass_refs
    from jsonb_array_elements(history) m where m->>'role'='explorer';
  select coalesce(jsonb_agg(jsonb_build_object('id',t.topic_id,'label',t.label,
    'pointId',(select c.item_id from ai.explorer_conversation_compass_item c where c.automatic_topic_id=t.topic_id),
    'supportCount',(select count(*) from ai.explorer_compass_topic_support e where e.topic_id=t.topic_id),
    'countedRefs',(select coalesce(jsonb_agg('h'||(m->>'order') order by (m->>'order')::integer),'[]'::jsonb)
      from jsonb_array_elements(history) m where m->>'role'='explorer' and exists(select 1
        from ai.explorer_compass_topic_support e where e.topic_id=t.topic_id and e.support_message_id::text=m->>'messageId')))
      order by t.topic_slot),'[]'::jsonb),coalesce(array_agg(t.topic_id order by t.topic_slot),array[]::uuid[])
    into compass_topics,topic_ids from ai.explorer_compass_topic t
    where t.conversation_id=p_conversation_id and compass_mode='automatic';
  select coalesce(array_agg(distinct e.support_message_id),array[]::uuid[]) into support_ids
    from ai.explorer_compass_topic_support e where e.conversation_id=p_conversation_id and compass_mode='automatic';
  compass_capacity:=case when compass_mode='automatic' then jsonb_build_object(
    'originalsRemaining',greatest(0,24-(select count(*) from ai.explorer_conversation_compass_item c
      where c.conversation_id=p_conversation_id and c.formation_status is distinct from 'rejected')),
    'topicSlotsRemaining',greatest(0,24-cardinality(topic_ids)),
    'visibleSlotsRemaining',greatest(0,8-cardinality(point_ids)))
    else jsonb_build_object('originalsRemaining',0,'topicSlotsRemaining',0,'visibleSlotsRemaining',0) end;
  if envelope->'compassContext' is null or (envelope->'compassContext')::jsonb is distinct from pg_catalog.jsonb_build_object(
      'version','explorer-compass-context.v9','mode',case when compass_mode='automatic' then 'automatic' else 'legacy_read_only' end,
      'topics',compass_topics,'messageRefs',jsonb_build_object('history',compass_refs,'immediate','now'),
      'capacity',compass_capacity,'points',compass_points,'priorityId',compass_priority,
      'attentionId',compass_attention,'recentRoute',compass_route,'waypoints',compass_waypoints,'drafts',compass_drafts,
      'offers',compass_offers,'reachedOfferedWaypointIds',reached_offered_waypoint_ids,
      'immediateMessageIsReplyChoice',ai.solmind_immediate_reply_choice_v1(
        p_conversation_id,immediate->>'content',p_reply_choice))
    then return next; return; end if;
  -- The memory section (memory step 2), rebuilt exactly from the saved rows with every exclusion
  -- applied now. Notes and the question must equal the rebuilt ones. Every stop still in force
  -- must be there, in order, none extra, each field equal; only a label may be shortened, to a
  -- non-empty beginning of the stored label. No safety-event data is read or accepted here.
  if memory_evidence is not null then
    memory_rebuilt:=ai.solmind_memory_context_v1(memory_evidence,history);
    if envelope->'memoryContext' is null
      or pg_catalog.json_typeof(envelope->'memoryContext') is distinct from 'object'
      or ((envelope->'memoryContext')::jsonb-'stops'-'outstanding')
        is distinct from (memory_rebuilt-'stops'-'outstanding')
      or not ai.solmind_memory_context_stops_match_v1((envelope->'memoryContext')::jsonb->'stops',
        memory_rebuilt->'stops')
      -- Round 8: the outstanding requests, compared like the stops (every one present, in order, none
      -- extra, each field equal, a label whole or a non-empty beginning of the stored one).
      or not ai.solmind_memory_context_stops_match_v1((envelope->'memoryContext')::jsonb->'outstanding',
        memory_rebuilt->'outstanding')
      then return next; return; end if;
    -- Its identities: notes, stops, a pending clarification's candidates, the question; and the
    -- source messages of the notes and candidates, which join the message sources.
    select coalesce(array_agg(distinct (x.entry->>'id')::uuid),array[]::uuid[]) into memory_ids from (
      select n from jsonb_array_elements(memory_evidence->'notes') n
      union all select s from jsonb_array_elements(memory_evidence->'stops') s
      union all select c from jsonb_array_elements(memory_evidence->'stops') s
        cross join lateral jsonb_array_elements(case when jsonb_typeof(s->'candidates')='array'
          then s->'candidates' else '[]'::jsonb end) c
      union all select memory_evidence->'question'
        where jsonb_typeof(memory_evidence->'question')='object') x(entry);
    select coalesce(array_agg(distinct m.id::uuid),array[]::uuid[]) into memory_message_ids from (
      select n from jsonb_array_elements(memory_evidence->'notes') n
      union all select c from jsonb_array_elements(memory_evidence->'stops') s
        cross join lateral jsonb_array_elements(case when jsonb_typeof(s->'candidates')='array'
          then s->'candidates' else '[]'::jsonb end) c) x(entry)
      cross join lateral jsonb_array_elements_text(x.entry->'sourceMessageIds') m(id);
  end if;
  if cardinality(expected_ids)<>(select count(distinct id) from unnest(expected_ids) id) then
    return next; return;
  end if;
  -- Deduplicate only within the message kind before rejecting cross-kind collisions.
  if exists(select 1 from unnest(support_ids||memory_message_ids) id
    where id=intake.intake_response_set_id or id=methodology_id) then
    return next; return;
  end if;
  select array_agg(distinct id order by id) into expected_ids
    from unnest(expected_ids||support_ids||memory_message_ids) id;
  expected_ids:=expected_ids||point_ids||waypoint_ids||draft_ids||topic_ids||offer_ids||memory_ids;
  end if;
  -- Distinct cross-kind identities are an independent source obligation; a
  -- duplicate must not disappear merely because the transport list is a set.
  if pg_catalog.cardinality(expected_ids) is distinct from
    (select count(distinct x)::integer from pg_catalog.unnest(expected_ids) x)
    then return next; return; end if;
  select pg_catalog.array_agg(distinct x order by x) into expected_ids from pg_catalog.unnest(expected_ids) x;
  if expected_ids is distinct from p_context_source_ids then return next; return; end if;

  -- Closed deployed family capability: any new private-note owner or changed
  -- covered column inventory is unsupported until explicitly reviewed. The new
  -- private evidence owner is physically created by Root's following migration.
  -- Lock BEFORE inspecting the covered catalog; otherwise a DDL change between
  -- the check and acquisition could invalidate that check without detection.
  lock table content.summary in share mode nowait;
  lock table content.summary_revision in share mode nowait;
  lock table content.summary_section in share mode nowait;
  lock table content.summary_publication in share mode nowait;
  lock table content.trigger_observation in share mode nowait;
  if pg_catalog.to_regclass('content.private_note') is not null then return next; return; end if;
  private_owner:=pg_catalog.to_regclass('ai.explorer_safety_evidence');
  if private_owner is null or not exists(select 1 from pg_catalog.pg_class c where c.oid=private_owner
      and c.relkind='r' and c.relrowsecurity and not c.relforcerowsecurity)
    or (select count(*) from pg_catalog.pg_attribute a where a.attrelid=private_owner and a.attnum>0 and not a.attisdropped
      and a.attname in ('explorer_safety_evidence_id','conversation_id') and a.atttypid='uuid'::regtype)<>2
    or exists(select 1 from pg_catalog.pg_policy p where p.polrelid=private_owner)
    or exists(select 1 from pg_catalog.unnest(array['anon','authenticated','service_role']) r(name)
      where pg_catalog.has_table_privilege(r.name,private_owner,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,TRIGGER')
        or pg_catalog.has_any_column_privilege(r.name,private_owner,'SELECT,INSERT,UPDATE,REFERENCES'))
  then return next; return; end if;
  for capability_row in select * from (values
    ('content.summary',array['summary_id','guide_explorer_relationship_id','summary_type','summary_status','current_revision_id',
      'created_from_ai_interaction_session_id','created_by_actor_type','created_by_user_account_id','created_at','updated_at',
      'metadata','retention_class','created_from_appointment_id','version','last_operation_id']),
    ('content.summary_revision',array['summary_revision_id','summary_id','revision_number','content_markdown','revision_status',
      'created_by_actor_type','created_by_user_account_id','source_ai_model_invocation_id','source_ai_interaction_session_id',
      'source_ai_interaction_message_id','created_at','metadata','retention_class','created_by_role_context','previous_revision_id','ai_change_summary']),
    ('content.summary_section',array['summary_section_id','summary_revision_id','section_type','section_title','content_markdown',
      'visibility','display_order','created_at','retention_class']),
    ('content.summary_publication',array['summary_publication_id','summary_id','summary_revision_id','published_to_explorer_profile_id',
      'published_by_user_account_id','published_by_role_context','published_at','publication_status','unpublished_at',
      'unpublished_by_user_account_id','superseded_by_summary_publication_id','publication_operation_id','last_operation_id','created_at','retention_class']),
    ('content.trigger_observation',array['trigger_observation_id','guide_explorer_relationship_id','source_ai_interaction_session_id',
      'source_ai_interaction_message_id','source_summary_revision_id','trigger_label','observation_text','observation_window_start',
      'observation_window_end','occurrence_count','confidence_level','review_status','created_by_actor_type','created_at','metadata','retention_class'])
  ) v(relation,expected)
  loop
    if not exists(select 1 from pg_catalog.pg_class c where c.oid=pg_catalog.to_regclass(capability_row.relation)
        and c.relkind='r' and c.relrowsecurity and not c.relforcerowsecurity)
      or (select pg_catalog.array_agg(a.attname::text order by a.attname) from pg_catalog.pg_attribute a
        where a.attrelid=pg_catalog.to_regclass(capability_row.relation) and a.attnum>0 and not a.attisdropped)
      is distinct from (select pg_catalog.array_agg(x order by x) from pg_catalog.unnest(capability_row.expected) x)
      or exists(select 1 from pg_catalog.pg_attribute a
        where a.attrelid=pg_catalog.to_regclass(capability_row.relation) and a.attnum>0 and not a.attisdropped
          and a.atttypid is distinct from (case
            when a.attname like '%\_id' escape '\' then 'uuid'
            when a.attname='metadata' then 'jsonb'
            when a.attname='version' then 'bigint'
            when a.attname in ('revision_number','display_order','occurrence_count') then 'integer'
            when a.attname in ('created_at','updated_at','published_at','unpublished_at',
              'observation_window_start','observation_window_end') then 'timestamp with time zone'
            else 'text' end)::regtype)
    then return next; return; end if;
  end loop;

  -- A UUID FK alone does not establish actual Summary containment. Never
  -- attribute metadata to another Summary/relationship through a bad pointer.
  if exists(select 1 from content.summary s
    where s.guide_explorer_relationship_id=p_relationship_id and s.current_revision_id is not null
      and not exists(select 1 from content.summary_revision r
        where r.summary_revision_id=s.current_revision_id and r.summary_id=s.summary_id))
    then return next; return; end if;
  -- Charge raw metadata (including keys/non-string leaves) before expanding any
  -- root. Key/value cells are also charged below; this is deliberately conservative.
  for metadata_root in
    select t.metadata from content.trigger_observation t where t.guide_explorer_relationship_id=p_relationship_id
    union all select s.metadata from content.summary s where s.guide_explorer_relationship_id=p_relationship_id
    union all select r.metadata from content.summary_revision r join content.summary s on s.summary_id=r.summary_id
      where s.guide_explorer_relationship_id=p_relationship_id
  loop
    metadata_roots:=metadata_roots+1;
    max_bytes:=coalesce(pg_catalog.octet_length(metadata_root.metadata::text),0);
    total_bytes:=total_bytes+max_bytes;
    if metadata_roots>4096 or max_bytes>262144 or total_bytes>4194304 then return next; return; end if;
  end loop;

  select pg_catalog.array_agg(ai.solmind_exclusion_fingerprint_v3(x)),
    pg_catalog.array_agg(pg_catalog.lower(x)) into source_hashes,source_lower
    from pg_catalog.unnest(context_strings) x;
  -- Every field/identity is evaluated before a winner can authorize a denial.
  -- Section identity is independent internally; only its real containing
  -- revision is emitted under the existing summary_revision audit vocabulary.
  for cell in
    with scoped_summary as (
      select s.*,coalesce(s.current_revision_id,(select r.summary_revision_id from content.summary_revision r
        where r.summary_id=s.summary_id order by r.revision_number desc,r.summary_revision_id limit 1)) as audit_revision
      from content.summary s where s.guide_explorer_relationship_id=p_relationship_id
    ), scoped_revision as (
      select r.*,s.summary_status,s.current_revision_id from content.summary_revision r
      join scoped_summary s on s.summary_id=r.summary_id
    ), eligible_section as (
      select sec.summary_section_id from content.summary_section sec
      join scoped_revision r on r.summary_revision_id=sec.summary_revision_id
      where r.summary_status='published' and r.current_revision_id=r.summary_revision_id
        and r.revision_status='published_to_explorer' and sec.section_type='explorer_facing'
        and sec.visibility='published_to_explorer' and exists(select 1 from content.summary_publication pub
          where pub.summary_id=r.summary_id and pub.summary_revision_id=r.summary_revision_id
            and pub.published_to_explorer_profile_id=p_explorer_profile_id and pub.publication_status='published')
    )
    select 'trigger_observation'::text as audit_type,t.trigger_observation_id as audit_id,
      t.trigger_observation_id as source_id,'trigger_observation'::text as source_type,f.field,f.value,false as eligible
    from content.trigger_observation t cross join lateral (values
      ('identity',null::text),('trigger_label',t.trigger_label),('observation_text',t.observation_text)) f(field,value)
      where t.guide_explorer_relationship_id=p_relationship_id
    union all
    select 'trigger_observation',t.trigger_observation_id,t.trigger_observation_id,'trigger_observation',
      'metadata/'||pg_catalog.array_to_string(j.field_path,'/'),j.field_text,false
    from content.trigger_observation t cross join lateral ai.solmind_exclusion_strings_v3(t.metadata::json,true) j
      where t.guide_explorer_relationship_id=p_relationship_id
    union all
    select 'summary_revision',r.summary_revision_id,r.summary_revision_id,'summary_revision',f.field,f.value,
      f.field='identity' and exists(select 1 from content.summary_section sec join eligible_section e
        on e.summary_section_id=sec.summary_section_id where sec.summary_revision_id=r.summary_revision_id)
      from scoped_revision r cross join lateral (values
        ('identity',null::text),('content_markdown',r.content_markdown),('ai_change_summary',r.ai_change_summary)) f(field,value)
    union all
    select 'summary_revision',r.summary_revision_id,r.summary_revision_id,'summary_revision',
      'metadata/'||pg_catalog.array_to_string(j.field_path,'/'),j.field_text,false
      from scoped_revision r cross join lateral ai.solmind_exclusion_strings_v3(r.metadata::json,true) j
    union all
    select 'summary_revision',r.summary_revision_id,sec.summary_section_id,'summary_section',f.field,f.value,
      exists(select 1 from eligible_section e where e.summary_section_id=sec.summary_section_id)
      from content.summary_section sec join scoped_revision r on r.summary_revision_id=sec.summary_revision_id
      cross join lateral (values ('identity',null::text),('section_title',sec.section_title),('content_markdown',sec.content_markdown)) f(field,value)
    union all
    select 'summary_revision',s.audit_revision,s.summary_id,'summary','identity',null::text,false from scoped_summary s
    union all
    select 'summary_revision',s.audit_revision,s.summary_id,'summary','metadata/'||pg_catalog.array_to_string(j.field_path,'/'),j.field_text,false
      from scoped_summary s cross join lateral ai.solmind_exclusion_strings_v3(s.metadata::json,true) j
  loop
    seen:=seen+1;
    max_bytes:=coalesce(pg_catalog.octet_length(cell.value),0);
    total_bytes:=total_bytes+max_bytes;
    if seen>4096 or max_bytes>262144 or total_bytes>4194304 then return next; return; end if;
    matched:=cell.field='identity' and (cell.source_id=any(p_context_source_ids) or exists(
      select 1 from pg_catalog.unnest(source_lower) x where pg_catalog.strpos(x,cell.source_id::text)>0));
    if cell.value is not null then
      matched:=matched or ai.solmind_exclusion_fingerprint_v3(cell.value)=any(source_hashes);
    end if;
    if matched and not cell.eligible then
      if cell.audit_id is null then unknown_match:=true;
      else
        candidate_key:=cell.source_type||'|'||cell.source_id::text||'|'||cell.field;
        if winner_key is null or candidate_key<winner_key then
          winner_key:=candidate_key; winner_type:=cell.audit_type; winner_id:=cell.audit_id;
        end if;
      end if;
    end if;
  end loop;
  -- Private evidence is structurally excluded. The following exact ID check
  -- refuses without inventing a compatible exclusion-audit category. Root's
  -- common actor-owner lock serializes its private evidence writers.
  for private_id in execute 'select e.explorer_safety_evidence_id from ai.explorer_safety_evidence e '
    ||'join ai.ai_interaction_session s on s.ai_interaction_session_id=e.conversation_id '
    ||'where s.guide_explorer_relationship_id=$1' using p_relationship_id
  loop
    seen:=seen+1;
    if seen>4096 then return next; return; end if;
    if private_id=any(p_context_source_ids) or exists(select 1 from pg_catalog.unnest(source_lower) x
      where pg_catalog.strpos(x,private_id::text)>0) then unknown_match:=true; end if;
  end loop;
  if unknown_match then return next; return; end if;
  if winner_key is not null then
    outcome:='blocked'; excluded_entity_type:=winner_type; excluded_entity_id:=winner_id;
  else outcome:='clear'; end if;
  return next;
exception when others then
  -- No details/content from parse, shape, lock, schema or privilege failures.
  -- Cancellation propagates naturally and never becomes permission.
  return query select 'unavailable'::text,null::text,null::uuid;
end $$;

-- Restated from 20261116000000_explorer_waypoint_offers.sql (latest definition).
create or replace function methodology.serialized_methodology_valid(p_serialized text,p_version uuid,p_content text)
returns boolean language plpgsql immutable set search_path='' as $$
declare envelope json; subject json; keys text[];
begin
  if p_serialized is null or octet_length(p_serialized) not between 2 and 524288 or p_version is null or p_content is null
    then return false; end if;
  envelope:=p_serialized::json;
  if json_typeof(envelope) is distinct from 'object' then return false; end if;
  -- json preserves duplicate keys; jsonb would erase this evidence first.
  select array_agg(key order by key) into keys from json_each(envelope);
  -- Exactly three key sets, each tied to its own version: the existing envelope, the
  -- same envelope plus the saved Compass and Waypoint section (chat step slice S3), or
  -- that plus the memory section (memory step 2).
  if not coalesce((keys=array['actorRoleContext','aiRole','approvedContinuity','contractVersion','crisisBehavior',
        'currentSessionMessages','globalPolicy','immediateExplorerMessage','methodologyContext','outputRequirements',
        'roleBehavior','sessionContext']::text[]
      and envelope->>'contractVersion'='wi007-v0.1+onboarding-fields-v2')
    or (keys=array['actorRoleContext','aiRole','approvedContinuity','compassContext','contractVersion','crisisBehavior',
        'currentSessionMessages','globalPolicy','immediateExplorerMessage','methodologyContext','outputRequirements',
        'roleBehavior','sessionContext']::text[]
      and envelope->>'contractVersion'='wi007-v0.1+onboarding-fields-v2+compass-v9')
    or (keys=array['actorRoleContext','aiRole','approvedContinuity','compassContext','contractVersion','crisisBehavior',
        'currentSessionMessages','globalPolicy','immediateExplorerMessage','memoryContext','methodologyContext',
        'outputRequirements','roleBehavior','sessionContext']::text[]
      and envelope->>'contractVersion'='wi007-v0.1+onboarding-fields-v2+compass-v9+memory-v1'),false)
    or json_typeof(envelope->'contractVersion') is distinct from 'string'
    or json_typeof(envelope->'aiRole') is distinct from 'string' or envelope->>'aiRole' is distinct from 'solmind_virtual_guide'
    or json_typeof(envelope->'actorRoleContext') is distinct from 'string' or envelope->>'actorRoleContext' is distinct from 'explorer'
    then return false; end if;
  subject:=envelope->'methodologyContext';
  if json_typeof(subject) is distinct from 'object' then return false; end if;
  select array_agg(key order by key) into keys from json_each(subject);
  return coalesce(keys=array['text','version']::text[] and json_typeof(subject->'text')='string'
    and json_typeof(subject->'version')='string' and subject->>'version'='methodology:'||p_version::text
    and subject->>'text'=p_content,false);
exception when others then return false;
end $$;

-- Every memory function is internal: owned by postgres, callable by no API role.
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as signature from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='ai' and p.proname like 'solmind\_memory\_%' loop
    execute format('alter function %s owner to postgres',f.signature);
    execute format('revoke all on function %s from public,anon,authenticated,service_role',f.signature);
  end loop;
end $$;

comment on table ai.explorer_memory_conversation_record is
  'Memory step 2: per conversation, "not now", non-use, pending clarifications, asked memory questions and answers, and holds on notes. Rows are only added.';
comment on column ai.explorer_memory_conversation_record.stop_number is
  'The fixed number of a stop within its conversation (the reference s<number>); never changed or reused.';
comment on column ai.explorer_memory_conversation_record.label is
  'The recognition label of a stop, at most 80 characters, stored whole; supplied for the rest of the conversation.';

-- One settlement identity with 32 arguments, the prepare with 40 arguments in
-- place of the one with 38 (the older 36-argument one is untouched), and
-- nothing of memory open to an API role.
do $$
declare r record; role_name text;
begin
  if (select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace
      where n.nspname='public' and p.proname='solmind_settle_explorer_conversation_turn_v4')<>1
    or not exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace
      where n.nspname='public' and p.proname='solmind_settle_explorer_conversation_turn_v4'
        and p.pronargs=32 and p.proargnames[32]='p_memory' and p.prosecdef)
    or exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace
      where n.nspname='public' and p.proname='solmind_prepare_explorer_conversation_turn_v3' and p.pronargs=38)
    or not exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace
      where n.nspname='public' and p.proname='solmind_prepare_explorer_conversation_turn_v3'
        and p.pronargs=40 and p.proargnames[39]='p_time_zone'
        and p.proargnames[40]='p_utc_offset_minutes' and p.prosecdef)
    then raise exception 'solmind_explorer_private_migration_identity'; end if;
  if exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace
      where n.nspname<>'ai' and p.proname like 'solmind%memory%') then
    raise exception 'solmind_explorer_private_migration_identity'; end if;
  for r in select p.oid,p.prosecdef from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='ai' and p.proname like 'solmind\_memory\_%' loop
    if r.prosecdef or has_function_privilege('public',r.oid,'EXECUTE') then
      raise exception 'solmind_explorer_private_migration_acl'; end if;
    foreach role_name in array array['anon','authenticated','service_role'] loop
      if has_function_privilege(role_name,r.oid,'EXECUTE') then
        raise exception 'solmind_explorer_private_migration_acl'; end if;
    end loop;
  end loop;
  for r in select c.oid,c.relrowsecurity from pg_class c join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='ai' and c.relkind='r' and c.relname like 'explorer\_memory\_%' loop
    if not r.relrowsecurity or exists(select 1 from pg_policy p where p.polrelid=r.oid) then
      raise exception 'solmind_explorer_private_migration_acl'; end if;
    foreach role_name in array array['public','anon','authenticated','service_role'] loop
      if has_table_privilege(role_name,r.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
        or has_any_column_privilege(role_name,r.oid,'SELECT,INSERT,UPDATE,REFERENCES') then
        raise exception 'solmind_explorer_private_migration_acl'; end if;
    end loop;
  end loop;
end $$;
commit;
