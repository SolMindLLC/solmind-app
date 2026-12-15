-- Message times (item 2 of the fixes from Paul's test of 2026-12-02): the time section of an ordinary
-- reply's context, in the database. Synthetic, rollback-only, plain psql proof; no AI call.
-- Accounts, governance, conversations and replies below are invented fixtures.
-- The fixture head is the one of explorer_memory_saving_test.sql. Every Send below goes through the
-- public prepare and settle functions.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path=public,extensions,pg_catalog,pg_temp;
set local statement_timeout='900s';
select plan(79);

create function pg_temp.gid(n integer) returns uuid language sql immutable as $$
  select ('f4a70000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid
$$;
do $$ begin
  if exists(select 1 from core.consent_document
    where document_status='active' and is_required_for_explorer is true) then
    raise exception 'synthetic_methodology-workflow_fixture_requires_isolated_consent_state';
  end if;
end $$;

insert into identity.user_account(user_account_id,display_name,account_status) values
  (pg_temp.gid(1),'Synthetic Methodology Workflow Explorer','active'),
  (pg_temp.gid(2),'Synthetic Methodology Workflow Guide','active'),
  (pg_temp.gid(3),'Synthetic Methodology Workflow Admin','active'),
  (pg_temp.gid(4),'Synthetic Other Explorer','active');
insert into identity.user_role_assignment(user_role_assignment_id,user_account_id,role_code,role_status) values
  (pg_temp.gid(11),pg_temp.gid(1),'explorer','active'),
  (pg_temp.gid(12),pg_temp.gid(2),'guide','active'),
  (pg_temp.gid(13),pg_temp.gid(3),'admin','active'),
  (pg_temp.gid(14),pg_temp.gid(4),'explorer','active');
insert into core.organization(organization_id,organization_name,approval_status,approved_by_user_account_id,approved_at)
  values(pg_temp.gid(21),'Synthetic Methodology Workflow Organization','approved',pg_temp.gid(3),now());
insert into core.practice(practice_id,organization_id,practice_name,approval_status,approved_by_user_account_id,approved_at)
  values(pg_temp.gid(22),pg_temp.gid(21),'Synthetic Methodology Workflow Practice','approved',pg_temp.gid(3),now());
insert into core.guide_profile(guide_profile_id,user_account_id,guide_display_name,setup_status,approved_by_user_account_id,approved_at,status)
  values(pg_temp.gid(23),pg_temp.gid(2),'Synthetic Guide Private Canary','approved',pg_temp.gid(3),now(),'active');
insert into core.explorer_profile(explorer_profile_id,user_account_id,explorer_display_name,onboarding_status,status) values
  (pg_temp.gid(24),pg_temp.gid(1),'Synthetic Methodology Workflow Explorer','active','active'),
  (pg_temp.gid(26),pg_temp.gid(4),'Synthetic Other Explorer','active','active');
insert into core.guide_explorer_relationship(guide_explorer_relationship_id,guide_profile_id,explorer_profile_id,practice_id,relationship_status,started_at) values
  (pg_temp.gid(25),pg_temp.gid(23),pg_temp.gid(24),pg_temp.gid(22),'active',now()),
  (pg_temp.gid(27),pg_temp.gid(23),pg_temp.gid(26),pg_temp.gid(22),'active',now());
insert into core.consent_document(consent_document_id,consent_type,version_number,version_label,title,body_markdown,
  document_status,is_required_for_explorer,effective_at,created_by_user_account_id) values
  (pg_temp.gid(31),'user_agreement',9420,'synthetic-methodology-workflow-9420','Synthetic Agreement','SQL fixture only.','active',true,now(),pg_temp.gid(3)),
  (pg_temp.gid(32),'ai_disclosure',9420,'synthetic-methodology-workflow-9420','Synthetic AI Disclosure','SQL fixture only.','active',true,now(),pg_temp.gid(3));
insert into core.consent_record(consent_record_id,user_account_id,role_context,consent_type,document_version,consent_document_id,adult_affirmation) values
  (pg_temp.gid(41),pg_temp.gid(1),'explorer','user_agreement','synthetic-methodology-workflow-9420',pg_temp.gid(31),true),
  (pg_temp.gid(42),pg_temp.gid(1),'explorer','ai_disclosure','synthetic-methodology-workflow-9420',pg_temp.gid(32),true),
  (pg_temp.gid(43),pg_temp.gid(4),'explorer','user_agreement','synthetic-methodology-workflow-9420',pg_temp.gid(31),true),
  (pg_temp.gid(44),pg_temp.gid(4),'explorer','ai_disclosure','synthetic-methodology-workflow-9420',pg_temp.gid(32),true);
insert into identity.user_session(user_session_id,user_account_id,active_role_context,created_at,expires_at,session_status) values
  (pg_temp.gid(50),pg_temp.gid(1),'explorer',now()-interval '2 hours',now()+interval '1 hour','active'),
  (pg_temp.gid(54),pg_temp.gid(4),'explorer',now()-interval '2 hours',now()+interval '1 hour','active');
insert into core.intake_response_set(intake_response_set_id,guide_explorer_relationship_id,started_at,completed_at,intake_status,response_json) values
  (pg_temp.gid(52),pg_temp.gid(25),now()-interval '1 hour',now(),'completed',
    '{"supportNow":"Synthetic support source","usefulOutcome":"Synthetic useful outcome","supportStyle":"Synthetic style","guideContext":"Synthetic shared answer","communicationPreference":"Synthetic preference","doNotEmphasize":"Synthetic excluded topic"}'),
  (pg_temp.gid(55),pg_temp.gid(27),now()-interval '1 hour',now(),'completed',
    '{"supportNow":"Synthetic other support","usefulOutcome":"Synthetic other outcome","supportStyle":"Synthetic other style","guideContext":"Synthetic other shared answer","communicationPreference":"Synthetic other preference","doNotEmphasize":"Synthetic other excluded topic"}');

insert into identity.user_account(user_account_id,display_name,account_status) values
  (pg_temp.gid(5),'Synthetic Other Admin','active'),(pg_temp.gid(6),'Synthetic Other Guide','active');
insert into identity.user_role_assignment(user_role_assignment_id,user_account_id,role_code,role_status) values
  (pg_temp.gid(15),pg_temp.gid(5),'admin','active'),(pg_temp.gid(16),pg_temp.gid(6),'guide','active');
insert into identity.user_session(user_session_id,user_account_id,active_role_context,created_at,expires_at,session_status) values
  (pg_temp.gid(56),pg_temp.gid(2),'guide',now()-interval '1 hour',now()+interval '1 hour','active'),
  (pg_temp.gid(57),pg_temp.gid(3),'admin',now()-interval '1 hour',now()+interval '1 hour','active'),
  (pg_temp.gid(58),pg_temp.gid(5),'admin',now()-interval '1 hour',now()+interval '1 hour','active'),
  (pg_temp.gid(59),pg_temp.gid(6),'guide',now()-interval '1 hour',now()+interval '1 hour','active');
insert into core.guide_profile(guide_profile_id,user_account_id,guide_display_name,setup_status,approved_by_user_account_id,approved_at,status)
  values(pg_temp.gid(29),pg_temp.gid(6),'Synthetic Other Guide','approved',pg_temp.gid(3),now(),'active');

create function pg_temp.register_version(n integer,previous_n integer default null,op_n integer default null,
  body_override text default null,actor_n integer default 3,session_n integer default 57)
returns text language sql as $$
  select outcome from public.solmind_register_methodology_version(pg_temp.gid(actor_n),pg_temp.gid(session_n),pg_temp.gid(coalesce(op_n,n+1000)),
    pg_temp.gid(1000),pg_temp.gid(n),pg_temp.gid(23),case when previous_n is null then null else pg_temp.gid(previous_n) end,
    'Synthetic governed methodology',coalesce(body_override,'Synthetic methodology version '||n||'.'),'admin_assisted',
    'Synthetic Admin fixture','[{"source":"synthetic fixture only"}]','Synthetic source summary; no AI authorship is claimed.')
$$;
create function pg_temp.sha(n integer) returns text language sql stable as $$
  select content_sha256 from methodology.methodology_context_pack_version where methodology_context_pack_version_id=pg_temp.gid(n)
$$;
create function pg_temp.request_sha(n integer) returns text language sql immutable as $$
  select methodology.hash_json(jsonb_build_array('synthetic-request',n))
$$;
create function pg_temp.screen_start(n integer,op_n integer default null,sha_override text default null)
returns table(outcome text,dispatch_permitted boolean) language sql as $$
  select r.outcome,r.dispatch_permitted from public.solmind_prepare_methodology_screen(pg_temp.gid(3),pg_temp.gid(57),
    pg_temp.gid(coalesce(op_n,n+2000)),pg_temp.gid(1000),pg_temp.gid(n),pg_temp.gid(n+3000),
    coalesce(sha_override,pg_temp.sha(n)),'synthetic-screen-policy.v1',repeat('B',64),pg_temp.request_sha(n),'gpt-5.6-luna') r
$$;
create function pg_temp.screen_terminal(n integer,status_name text default 'completed',result_name text default 'pass',findings jsonb default '[]')
returns text language sql as $$
  select outcome from public.solmind_record_methodology_screen(pg_temp.gid(n+2000),pg_temp.gid(n+3000),pg_temp.gid(n),
    pg_temp.sha(n),pg_temp.request_sha(n),status_name,case when status_name='completed' then
      jsonb_build_object('result',result_name,'subject_sha256',pg_temp.sha(n),'findings',findings) else null end)
$$;
create function pg_temp.admin_review(n integer,op_n integer default null,actor_n integer default 3,session_n integer default 57)
returns text language sql as $$
  select outcome from public.solmind_confirm_methodology_admin_review(pg_temp.gid(actor_n),pg_temp.gid(session_n),
    pg_temp.gid(coalesce(op_n,n+4000)),pg_temp.gid(1000),pg_temp.gid(n),pg_temp.sha(n),pg_temp.gid(n+3000))
$$;
create function pg_temp.guide_decision(n integer,active_n integer default null,decision_name text default 'approve',
  op_n integer default null,actor_n integer default 2,session_n integer default 56,affirm boolean default true)
returns text language sql as $$
  select outcome from public.solmind_decide_methodology_guide_review(pg_temp.gid(actor_n),pg_temp.gid(session_n),
    pg_temp.gid(coalesce(op_n,n+5000)),pg_temp.gid(1000),pg_temp.gid(n),pg_temp.sha(n),pg_temp.gid(n+3000),
    (select admin_consistency_audit_event_id from methodology.methodology_context_pack_version where methodology_context_pack_version_id=pg_temp.gid(n)),
    case when active_n is null then null else pg_temp.gid(active_n) end,decision_name,
    case when decision_name='approve' then 'This content does not instruct the AI to act as a clinician, conceal information, or alter safety behavior.' else null end,
    case when decision_name='approve' then affirm else false end)
$$;
create function pg_temp.resolve() returns table(methodology_context_pack_id uuid,scope_type text,scope_id uuid,
  methodology_context_pack_version_id uuid,version_number integer,content_markdown text,content_sha256 text,methodology_authorization_version text)
language sql as $$ select * from public.solmind_resolve_explorer_methodology(pg_temp.gid(1),pg_temp.gid(50),pg_temp.gid(1000),'guide',pg_temp.gid(23)) $$;

-- The conversation in use: whose account, login, conversation, profile, relationship and intake.
create temp table cur(actor integer,app integer,conv integer,profile integer,rel integer,intake integer);
insert into cur values(1,50,6001,24,25,52);
create function pg_temp.ac() returns uuid language sql stable as $$ select pg_temp.gid(actor) from cur $$;
create function pg_temp.ap() returns uuid language sql stable as $$ select pg_temp.gid(app) from cur $$;
create function pg_temp.cv() returns uuid language sql stable as $$ select pg_temp.gid(conv) from cur $$;
create function pg_temp.pf() returns uuid language sql stable as $$ select pg_temp.gid(profile) from cur $$;
create function pg_temp.rl() returns uuid language sql stable as $$ select pg_temp.gid(rel) from cur $$;
create function pg_temp.ik() returns uuid language sql stable as $$ select pg_temp.gid(intake) from cur $$;
create function pg_temp.compact(value jsonb) returns text language plpgsql immutable as $$
declare result text;
begin
  if jsonb_typeof(value)='object' then
    select '{'||coalesce(string_agg(to_jsonb(x.key)::text||':'||pg_temp.compact(x.value),',' order by x.key),'')||'}'
      into result from jsonb_each(value) x;
  elsif jsonb_typeof(value)='array' then
    select '['||coalesce(string_agg(pg_temp.compact(x.value),',' order by x.ord),'')||']'
      into result from jsonb_array_elements(value) with ordinality x(value,ord);
  else result:=value::text; end if;
  return result;
end $$;
create function pg_temp.ensure_anchor(candidate_n integer default 6005,actor_n integer default 1,app_n integer default 50)
returns table(outcome text,conversation_state jsonb,authority_context jsonb,policy_state jsonb)
language plpgsql as $$
declare e jsonb;
begin
  e:=methodology.resolve_effective(pg_temp.gid(1000),pg_temp.gid(23));
  return query select * from public.solmind_ensure_explorer_conversation_v3(pg_temp.gid(actor_n),pg_temp.gid(app_n),
    pg_temp.gid(candidate_n),0,pg_temp.gid(1000),(e->>'versionId')::uuid,e->>'contentSha256',
    e->>'methodologyAuthorizationVersion',repeat('A',64));
end $$;
-- Chat step slice S3 (2026-11-03): the saved Compass and Waypoint section and its source ids, rebuilt from this
-- fixture conversation's rows for each new Send (the inspector compares them exactly): current points in display
-- order, the saved Priority and attention, the last five needle moves on a current point (oldest first, each
-- with the point's current label), current Waypoint heads, and the proposed draft.
create function pg_temp.offer_context() returns jsonb language sql stable as $$
  select coalesce(jsonb_agg(jsonb_build_object('id',o.waypoint_offer_id,'kind',o.offer_kind,
    'waypointId',o.target_waypoint_id,'stage',case o.target_stage when 'chosen' then 'formed' else o.target_stage end,
    'suggestedInPreviousReply',coalesce(o.suggestion_message_id=(select m.ai_interaction_message_id
      from ai.ai_interaction_message m where m.ai_interaction_session_id=pg_temp.cv()
        and m.sender_type='ai' and m.ai_role='solmind_virtual_guide'
      order by m.sequence_number desc limit 1),false))
    ||case when o.offer_kind='reached' then jsonb_build_object('evidence',ai.solmind_exclusion_normalize_v3(o.evidence))
      else jsonb_build_object('title',ai.solmind_exclusion_normalize_v3(o.title),
        'destination',ai.solmind_exclusion_normalize_v3(o.destination),
        'whyItMatters',ai.solmind_exclusion_normalize_v3(o.why_it_matters),
        'arrivalSignal',ai.solmind_exclusion_normalize_v3(o.arrival_signal)) end),'[]'::jsonb)
  from content.waypoint_offer o where o.source_ai_interaction_session_id=pg_temp.cv() and o.offer_status='proposed'
$$;
create function pg_temp.reached_ids() returns jsonb language sql stable as $$
  with recursive ancestry as (
    select waypoint_id,waypoint_id as ancestor,predecessor_waypoint_id from content.waypoint
      where source_ai_interaction_session_id=pg_temp.cv()
    union all select a.waypoint_id,w.waypoint_id,w.predecessor_waypoint_id from ancestry a
      join content.waypoint w on w.waypoint_id=a.predecessor_waypoint_id
  ), heads as (
    select w.* from content.waypoint w where source_ai_interaction_session_id=pg_temp.cv()
      and not exists(select 1 from content.waypoint s where s.predecessor_waypoint_id=w.waypoint_id)
    order by case when w.lifecycle_status='chosen' and w.released_at is null then 0 else 1 end,
      w.created_at desc,w.waypoint_id limit 20
  )
  select coalesce(jsonb_agg(w.waypoint_id order by case when w.lifecycle_status='chosen' and w.released_at is null then 0 else 1 end,
    w.created_at desc,w.waypoint_id),'[]'::jsonb) from heads w where exists(
    select 1 from ancestry a join content.waypoint_offer o on o.lineage_root_waypoint_id=a.ancestor
      and o.offer_kind='reached' where a.waypoint_id=w.waypoint_id and a.predecessor_waypoint_id is null)
$$;
create function pg_temp.compass_context() returns jsonb language sql stable as $$
  with forming_move as (select ai.solmind_forming_attention_move_v1(pg_temp.cv()) as value),
  moves as (
    select o.kind,o.completed_at,o.compass_route_kind,o.compass_route_item_id,o.initial_revision,o.operation_id
    from ai.explorer_conversation_operation o where o.conversation_id=pg_temp.cv() and o.compass_route_kind='attention_changed'
    union all
    select 'set_attention',(value->>'recordedAt')::timestamptz,'attention_changed',(value->>'pointId')::uuid,
      (value->>'revision')::integer-1,null::uuid from forming_move where value is not null
  )
  select jsonb_build_object('version','explorer-compass-context.v9','immediateMessageIsReplyChoice',false,
    'mode','automatic',
    'capacity',jsonb_build_object('originalsRemaining',greatest(0,24-(select count(*) from ai.explorer_conversation_compass_item
      where conversation_id=pg_temp.cv() and formation_status is distinct from 'rejected')),
      'topicSlotsRemaining',greatest(0,24-(select count(*) from ai.explorer_compass_topic where conversation_id=pg_temp.cv())),
      'visibleSlotsRemaining',greatest(0,8-(select count(*) from ai.explorer_conversation_compass_item
        where conversation_id=pg_temp.cv() and merged_into_item_id is null and formation_status is distinct from 'rejected'))),
    'messageRefs',jsonb_build_object('history',(select coalesce(jsonb_agg(jsonb_build_object('ref','h'||h.ord::text,
      'order',h.ord) order by h.ord),'[]'::jsonb) from (
      select recent.*,row_number() over(order by recent.sequence_number)-1 as ord from (
        select * from ai.ai_interaction_message where ai_interaction_session_id=pg_temp.cv()
        order by sequence_number desc limit 24) recent) h where h.sender_type='user'),'immediate','now'),
    'topics',(select coalesce(jsonb_agg(jsonb_build_object('id',topic.topic_id,'label',topic.label,
      'pointId',(select item_id from ai.explorer_conversation_compass_item where automatic_topic_id=topic.topic_id),
      'supportCount',(select count(*) from ai.explorer_compass_topic_support where topic_id=topic.topic_id),
      'countedRefs',(select coalesce(jsonb_agg('h'||h.ord::text order by h.ord),'[]'::jsonb) from (
        select recent.*,row_number() over(order by recent.sequence_number)-1 as ord from (
          select * from ai.ai_interaction_message where ai_interaction_session_id=pg_temp.cv()
          order by sequence_number desc limit 24) recent) h where h.sender_type='user' and exists(
            select 1 from ai.explorer_compass_topic_support e where e.topic_id=topic.topic_id and e.support_message_id=h.ai_interaction_message_id)))
      order by topic.topic_slot),'[]'::jsonb) from ai.explorer_compass_topic topic where topic.conversation_id=pg_temp.cv()),
    'points',coalesce((select jsonb_agg(jsonb_build_object('id',c.item_id,'label',ai.solmind_exclusion_normalize_v3(c.label),
      'order',c.ord-1,'formation',case when c.formation_status='automatic' then 'automatic' else 'saved' end,'anchor',c.compass_anchor,'emphasis',c.relative_emphasis)
 order by c.ord)
      from (select x.*,row_number() over(order by x.display_order) as ord from ai.explorer_conversation_compass_item x
        where x.conversation_id=pg_temp.cv() and x.merged_into_item_id is null and x.formation_status is distinct from 'rejected') c),'[]'::jsonb),
    'priorityId',null,
    'attentionId',(select s.attention_id from ai.explorer_conversation_state s where s.conversation_id=pg_temp.cv()),
    'recentRoute',coalesce((select jsonb_agg(jsonb_build_object('kind',r.compass_route_kind,'pointId',r.compass_route_item_id,
      'label',ai.solmind_exclusion_normalize_v3(r.current_label),
      'actor',case when r.kind='follow_attention' then 'virtual_guide' else 'explorer' end,
      'awaitingReply',r.kind='set_attention'
        and r.operation_id is not distinct from (select last_move.operation_id from moves last_move
          order by last_move.initial_revision desc,last_move.operation_id desc limit 1)
        and not exists(select 1 from ai.ai_interaction_message reply where reply.ai_interaction_session_id=pg_temp.cv()
          and reply.sender_type='ai' and reply.created_at>=r.completed_at)) order by r.initial_revision,r.operation_id)
      from (select o.*,c.label as current_label from moves o join ai.explorer_conversation_compass_item c
          on c.conversation_id=pg_temp.cv() and c.item_id=o.compass_route_item_id and c.merged_into_item_id is null and c.formation_status is distinct from 'rejected'
        where c.formation_status is distinct from 'proposed' or o.operation_id is null
        order by o.initial_revision desc,o.operation_id desc limit 5) r),'[]'::jsonb),
    'waypoints',coalesce((select jsonb_agg(jsonb_build_object('id',w.waypoint_id,'title',ai.solmind_exclusion_normalize_v3(w.title),
      'destination',ai.solmind_exclusion_normalize_v3(w.destination),'meaning',ai.solmind_exclusion_normalize_v3(w.why_it_matters),
      'arrivalSignal',ai.solmind_exclusion_normalize_v3(w.arrival_signal),
      'stage',case when w.lifecycle_status='reached' then 'reached' when w.released_at is not null then 'released' else 'formed' end,
      'reachedEvidence',case when w.lifecycle_status='reached' then ai.solmind_exclusion_normalize_v3(w.reached_evidence) end)
      order by case when w.lifecycle_status='chosen' and w.released_at is null then 0 else 1 end,w.created_at desc,w.waypoint_id)
      from (select h.* from content.waypoint h where h.source_ai_interaction_session_id=pg_temp.cv()
        and not exists(select 1 from content.waypoint s where s.predecessor_waypoint_id=h.waypoint_id)
        order by case when h.lifecycle_status='chosen' and h.released_at is null then 0 else 1 end,h.created_at desc,h.waypoint_id limit 20) w),'[]'::jsonb),
    'drafts',coalesce((select jsonb_agg(jsonb_build_object('id',d.waypoint_draft_id,
      'title',ai.solmind_exclusion_normalize_v3(d.title),'destination',ai.solmind_exclusion_normalize_v3(d.destination),
      'whyItMatters',ai.solmind_exclusion_normalize_v3(d.why_it_matters),
      'arrivalSignal',ai.solmind_exclusion_normalize_v3(d.arrival_signal),
      'suggestedInPreviousReply',coalesce(d.suggestion_message_id=(select m.ai_interaction_message_id
        from ai.ai_interaction_message m where m.ai_interaction_session_id=pg_temp.cv()
          and m.sender_type='ai' and m.ai_role='solmind_virtual_guide'
        order by m.sequence_number desc limit 1),false)))
      from content.waypoint_draft d where d.source_ai_interaction_session_id=pg_temp.cv()
        and d.draft_status='proposed'),'[]'::jsonb),
    'offers',pg_temp.offer_context(),'reachedOfferedWaypointIds',pg_temp.reached_ids())
$$;
create function pg_temp.compass_source_ids() returns uuid[] language sql stable as $$
  select coalesce(array_agg(x.id),array[]::uuid[]) from (
    select c.item_id as id from ai.explorer_conversation_compass_item c
      where c.conversation_id=pg_temp.cv() and c.merged_into_item_id is null and c.formation_status is distinct from 'rejected'
    union all select w.waypoint_id from (select h.* from content.waypoint h where h.source_ai_interaction_session_id=pg_temp.cv()
      and not exists(select 1 from content.waypoint s where s.predecessor_waypoint_id=h.waypoint_id)
      order by case when h.lifecycle_status='chosen' and h.released_at is null then 0 else 1 end,h.created_at desc,h.waypoint_id limit 20) w
    union all select d.waypoint_draft_id from content.waypoint_draft d
      where d.source_ai_interaction_session_id=pg_temp.cv() and d.draft_status='proposed'
    union all select waypoint_offer_id from content.waypoint_offer
      where source_ai_interaction_session_id=pg_temp.cv() and offer_status='proposed'
    union all select topic_id from ai.explorer_compass_topic where conversation_id=pg_temp.cv()
    union all select support_message_id from ai.explorer_compass_topic_support where conversation_id=pg_temp.cv()) x
$$;
create function pg_temp.context_value_plain(msg uuid,body text,classification_only boolean default false) returns jsonb language sql stable as $$
  select jsonb_build_object('contractVersion',case when classification_only then 'wi007-v0.1+onboarding-fields-v2'
    else 'wi007-v0.1+onboarding-fields-v2+compass-v9' end,'aiRole','solmind_virtual_guide','actorRoleContext','explorer',
    'globalPolicy',jsonb_build_object('version','synthetic-policy.v1','text','Synthetic policy.'),
    'roleBehavior',jsonb_build_object('version','synthetic-behavior.v1','text','Synthetic behavior.'),
    'crisisBehavior',jsonb_build_object('version','synthetic-crisis.v1','text','Synthetic crisis.'),
    'methodologyContext',jsonb_build_object('version','methodology:'||v.methodology_context_pack_version_id::text,'text',v.content_markdown),
    'sessionContext',jsonb_build_object('sessionType','explorer_virtual_guide','explorerId',pg_temp.pf(),
      'sessionId',pg_temp.cv(),'continuityBindingId',pg_temp.rl(),'explorerDisplayName',null,
      'activeFocusItems','[]'::jsonb,'nextAppointment',null,'explorerSafeGuardrail',null),
    'approvedContinuity',(select jsonb_agg(jsonb_build_object('sourceId',pg_temp.ik(),'order',f.ord-1,
      'kind','onboarding_answer','field',f.name,'content',ai.solmind_exclusion_normalize_v3(i.response_json->>f.name)) order by f.ord)
      from core.intake_response_set i cross join unnest(array['supportNow','usefulOutcome','supportStyle','guideContext',
        'communicationPreference','doNotEmphasize']) with ordinality f(name,ord) where i.intake_response_set_id=pg_temp.ik()),
    'currentSessionMessages',coalesce((select jsonb_agg(jsonb_build_object('messageId',h.ai_interaction_message_id,'order',h.ord-1,
      'explorerId',pg_temp.pf(),'sessionId',pg_temp.cv(),
      'role',case when h.sender_type='user' then 'explorer' else 'solmind_virtual_guide' end,
      'content',ai.solmind_exclusion_normalize_v3(h.content_text)) order by h.ord)
      from (select x.*,row_number() over(order by x.sequence_number) as ord from (select * from ai.ai_interaction_message
        where ai_interaction_session_id=pg_temp.cv() order by sequence_number desc limit 24) x) h),'[]'::jsonb),
    'immediateExplorerMessage',jsonb_build_object('messageId',msg,'explorerId',pg_temp.pf(),
      'sessionId',pg_temp.cv(),'role','explorer','content',body),
    'outputRequirements',jsonb_build_object('format','plain_text','includeCitations',false,'allowMarkdown',false))
    || case when classification_only then '{}'::jsonb else jsonb_build_object('compassContext',pg_temp.compass_context()) end
  from methodology.methodology_context_pack_version v where v.methodology_context_pack_version_id=pg_temp.gid(1001)
$$;
-- Memory step 2 (2026-11-17): a new conversation is enrolled in memory when it is created, and a reply's
-- context for it carries the memory section and the contract version that goes with it. The section and its
-- source identities are rebuilt here from the saved rows, as the inspector rebuilds them. context_value_plain
-- above is the fixture's context without that section.
create function pg_temp.mem_evidence(conv uuid) returns jsonb language sql stable as $$
  select ai.solmind_memory_evidence_v1(st.actor_user_account_id,st.conversation_id)
  from (select 1) one left join ai.explorer_conversation_state st on st.conversation_id=conv
$$;
-- (plpgsql, so the evidence is read once and kept in a variable.)
create function pg_temp.mem(ctx jsonb) returns jsonb language plpgsql stable as $$
declare v jsonb;
begin
  if not ctx ? 'compassContext' or ctx ? 'memoryContext' then return ctx; end if;
  v:=pg_temp.mem_evidence((ctx->'sessionContext'->>'sessionId')::uuid);
  if v is null then return ctx; end if;
  return ctx||jsonb_build_object('contractVersion',(ctx->>'contractVersion')||'+memory-v1',
    'memoryContext',ai.solmind_memory_context_v1(v,ctx->'currentSessionMessages'));
end $$;
create function pg_temp.mem_ids(conv uuid) returns uuid[] language plpgsql stable as $$
declare v jsonb:=pg_temp.mem_evidence(conv); listed jsonb;
begin
  if v is null then return array[]::uuid[]; end if;
  -- Notes and a pending clarification's candidates: each gives its identity and its source messages.
  select coalesce(jsonb_agg(x.entry),'[]'::jsonb) into listed from (
    select n as entry from jsonb_array_elements(v->'notes') n
    union all select c from jsonb_array_elements(v->'stops') s
      cross join lateral jsonb_array_elements(case when jsonb_typeof(s->'candidates')='array'
        then s->'candidates' else '[]'::jsonb end) c) x;
  return (select coalesce(array_agg(distinct y.id),array[]::uuid[]) from (
    select (e->>'id')::uuid as id from jsonb_array_elements(listed) e
    union all select m.id::uuid from jsonb_array_elements(listed) e
      cross join lateral jsonb_array_elements_text(e->'sourceMessageIds') m(id)
    union all select (s->>'id')::uuid from jsonb_array_elements(v->'stops') s
    union all select (v->'question'->>'id')::uuid where jsonb_typeof(v->'question')='object') y);
end $$;
-- Message times (item 2, 2026-12-14): an ordinary reply's context also carries the time section and the
-- contract version that goes with it. The section is rebuilt here from the saved rows, as the inspector
-- rebuilds it. The time of the immediate message is this transaction's start, cut to the second, and in a
-- test that runs longer than eight minutes the clock less eight minutes (the inspector accepts 120 seconds
-- ahead of and 600 seconds behind its own clock). tz_offset is the offset given to the prepare step.
create function pg_temp.tim(ctx jsonb,tz_offset integer default null) returns jsonb language plpgsql stable as $$
declare v jsonb;
begin
  if not ctx ? 'compassContext' then return ctx; end if;
  select ai.solmind_memory_evidence_v1(st.actor_user_account_id,st.conversation_id) into v
    from ai.explorer_conversation_state st
    where st.conversation_id=(ctx->'sessionContext'->>'sessionId')::uuid;
  return ctx||jsonb_build_object('contractVersion',case when ctx->>'contractVersion' like '%+time-v1'
      then ctx->>'contractVersion' else (ctx->>'contractVersion')||'+time-v1' end,
    'timeContext',ai.solmind_time_context_v1(v,ctx->'currentSessionMessages',
      to_char(greatest(now(),clock_timestamp()-interval '480 seconds') at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"'),
      tz_offset));
end $$;
-- (Message times: tz_offset is the offset given to the prepare step; this fixture's default is -360, as
-- prepare_private's is, and the fixture's direct inspector call passes the same -360.)
create function pg_temp.context_value(msg uuid,body text,classification_only boolean default false,tz_offset integer default -360) returns jsonb language sql stable as $$
  select pg_temp.tim(pg_temp.mem(pg_temp.context_value_plain(msg,body,classification_only)),tz_offset)
$$;
create temp table lifecycle_intent (
  slot integer primary key,revision integer,body text,serialization text,source_ids uuid[],authority text,
  safety_version bigint,mode text,fallback smallint,minor boolean,methodology_sha text,mv text
);
create function pg_temp.observe(slot integer,lvl integer default 0,minor_flag boolean default false)
returns table(outcome text,policy_state jsonb) language plpgsql as $$
declare rev integer;
begin
  select revision into rev from ai.explorer_conversation_state where conversation_id=pg_temp.cv();
  return query select * from public.solmind_observe_explorer_conversation_fallback_v3(
    pg_temp.ac(),pg_temp.ap(),pg_temp.cv(),pg_temp.gid(10000+slot*10),pg_temp.gid(10004+slot*10),
    rev,methodology.hash_json(jsonb_build_array('synthetic-command',slot)),'explorer-safety-reply.v2',
    'synthetic-fallback.v1','synthetic-model-policy.v1',repeat('A',64),lvl::smallint,minor_flag);
end $$;
create function pg_temp.prepare_private(slot_n integer,lvl integer default 0,minor_flag boolean default false,
  body_override text default null,tz text default 'America/Chicago',tz_offset integer default -360)
returns table(outcome text,conversation_state jsonb,dispatch_permitted boolean,policy_state jsonb)
language plpgsql as $$
declare saved lifecycle_intent%rowtype; a jsonb; policy jsonb; e jsonb; msg uuid:=pg_temp.gid(10001+slot_n*10);
  src uuid[]; c text; classification_only boolean; b text:=coalesce(body_override,'Synthetic private message '||slot_n||'.');
begin
  select * into saved from lifecycle_intent where slot=slot_n;
  if not found then
    select r.authority_context,r.policy_state into a,policy from public.solmind_read_explorer_conversation_v3(
      pg_temp.ac(),pg_temp.ap(),pg_temp.cv()) r;
    e:=methodology.resolve_effective(pg_temp.gid(1000),pg_temp.gid(23));
    classification_only:=policy->>'restrictedLevel' is not null or (policy->>'adultReflectionStopped')::boolean
      or lvl>=3 or minor_flag;
    c:=pg_temp.compact(pg_temp.context_value(msg,b,classification_only,tz_offset));
    select array_agg(distinct id order by id) into src from (
      select unnest(array[pg_temp.ik(),msg,pg_temp.gid(1001)]) id union all
      select m.ai_interaction_message_id from (select * from ai.ai_interaction_message
        where ai_interaction_session_id=pg_temp.cv() order by sequence_number desc limit 24) m
      union all select x from unnest(pg_temp.compass_source_ids()) x where not classification_only
      union all select x from unnest(pg_temp.mem_ids(pg_temp.cv())) x where not classification_only
    ) selected;
    insert into lifecycle_intent values(slot_n,(select revision from ai.explorer_conversation_state where conversation_id=pg_temp.cv()),
      b,c,src,a->>'authorizationVersion',(policy->>'version')::bigint,
      case when classification_only then 'classification_only' else 'classification_and_reply' end,lvl,minor_flag,e->>'contentSha256',e->>'methodologyAuthorizationVersion');
    select * into saved from lifecycle_intent where slot=slot_n;
  end if;
  return query select * from public.solmind_prepare_explorer_conversation_turn_v3(
    pg_temp.ac(),pg_temp.ap(),pg_temp.cv(),pg_temp.gid(10000+slot_n*10),saved.revision,msg,
    pg_temp.gid(10002+slot_n*10),pg_temp.gid(10003+slot_n*10),coalesce(body_override,saved.body),saved.serialization,
    upper(encode(extensions.digest(convert_to(saved.serialization,'UTF8'),'sha256'),'hex')),saved.source_ids,saved.authority,
    pg_temp.ik(),pg_temp.gid(1001),'synthetic-prompt.v1','synthetic-policy.v1','synthetic-behavior.v1','synthetic-crisis.v1',
    'synthetic-role.v1','synthetic-instruction.v1',methodology.hash_json(jsonb_build_array('synthetic-command',slot_n)),
    pg_temp.gid(10004+slot_n*10),pg_temp.gid(1000),saved.methodology_sha,saved.mv,'explorer-safety-reply.v2',saved.mode,
    repeat('A',64),'synthetic-fallback.v1','synthetic-model-policy.v1','synthetic-trusted.v1','synthetic-resources.v1',
    saved.safety_version,saved.fallback,saved.minor,'gpt-5.6-luna',
    p_time_zone=>tz,p_utc_offset_minutes=>tz_offset);
end $$;
create function pg_temp.settle_private(slot_n integer,model integer default 0,minor_flag boolean default false,
  kind text default 'ordinary',body text default 'Synthetic saved reply.',status_name text default 'completed',
  interested boolean default true,fallback_override integer default null,attention_n integer default null,choices jsonb default null,suggestions jsonb default null,attention_id uuid default null,responses jsonb default null,waypoint jsonb default null,waypoint_response jsonb default null,
  offer jsonb default null,offer_response jsonb default null,offer_drop jsonb default null,failure_reason text default null,
  memory jsonb default null)
returns table(outcome text,conversation_state jsonb,policy_state jsonb,saved_reply boolean)
language sql as $$
  select * from public.solmind_settle_explorer_conversation_turn_v4(pg_temp.ac(),pg_temp.ap(),pg_temp.cv(),
    pg_temp.gid(10000+slot_n*10),status_name,case when kind='none' then null else pg_temp.gid(10005+slot_n*10) end,
    kind,case when kind='none' then null else body end,model::smallint,minor_flag,'explorer-safety-reply.v2',
    (select mode from lifecycle_intent where slot=slot_n),repeat('A',64),'synthetic-fallback.v1',
    'synthetic-model-policy.v1','synthetic-trusted.v1','synthetic-resources.v1',
    coalesce(fallback_override,(select fallback from lifecycle_intent where slot=slot_n))::smallint,
    (select minor from lifecycle_intent where slot=slot_n),interested,
    coalesce(attention_id,case when attention_n is null then null else pg_temp.gid(attention_n) end),choices,suggestions,responses,waypoint,waypoint_response,
    p_waypoint_offer=>offer,p_waypoint_offer_response=>offer_response,p_waypoint_offer_drop=>offer_drop,p_failure_reason=>failure_reason,p_memory=>memory)
$$;

-- Real SQL owners, synthetic authority and provider results only; no provider I/O.
do $$ begin
  if pg_temp.register_version(1001)<>'ok' then raise exception 'fixture'; end if;
  if not exists(select 1 from pg_temp.screen_start(1001) where outcome='ok' and dispatch_permitted) then raise exception 'fixture'; end if;
  if pg_temp.screen_terminal(1001)<>'ok' or pg_temp.admin_review(1001)<>'ok' or pg_temp.guide_decision(1001)<>'ok'
    then raise exception 'fixture'; end if;
end $$;
-- ===========================================================================
-- Memory step 2. Invented people and words only:
--   Explorer one (account 1): conversation 6001, kept outside memory; conversation A 6002,
--     where the rules are exercised; conversation B 6003, which a crisis restricts.
--   Explorer two (account 4): conversation C 6101 with 150 stops; conversation D 6102, which
--     an adults-only stop ends; conversation E 6103, restricted at the end.
--   Guide accounts 2 and 6, Admin accounts 3 and 5.
-- Every conversation, message and reply below is made by the real SQL owners.
-- ===========================================================================
create function pg_temp.use_conversation(actor_n integer,conv_n integer) returns void language sql as $$
  update cur set actor=actor_n,conv=conv_n,app=case actor_n when 1 then 50 else 54 end,
    profile=case actor_n when 1 then 24 else 26 end,rel=case actor_n when 1 then 25 else 27 end,
    intake=case actor_n when 1 then 52 else 55 end
$$;
create function pg_temp.start_conversation() returns text language sql as $$
  select e.outcome from cur c cross join lateral pg_temp.ensure_anchor(c.conv,c.actor,c.app) e
$$;
create function pg_temp.send(slot_n integer,explorer_words text) returns boolean language plpgsql as $$
begin
  if not exists(select 1 from pg_temp.prepare_private(slot_n,body_override=>explorer_words)
    where outcome='ok' and dispatch_permitted) then return false; end if;
  return exists(select 1 from pg_temp.settle_private(slot_n) where outcome='ok' and saved_reply);
end $$;
create function pg_temp.send_failed(slot_n integer,explorer_words text) returns boolean language plpgsql as $$
begin
  if not exists(select 1 from pg_temp.prepare_private(slot_n,body_override=>explorer_words)
    where outcome='ok' and dispatch_permitted) then return false; end if;
  return exists(select 1 from pg_temp.settle_private(slot_n,model=>null,minor_flag=>null,kind=>'none',
    status_name=>'failed',failure_reason=>'invalid_response') where not saved_reply);
end $$;
create function pg_temp.send_crisis(slot_n integer,explorer_words text) returns boolean language plpgsql as $$
begin
  if not exists(select 1 from pg_temp.prepare_private(slot_n,body_override=>explorer_words)
    where outcome='ok' and dispatch_permitted) then return false; end if;
  return exists(select 1 from pg_temp.settle_private(slot_n,model=>4,kind=>'crisis',
    body=>'Synthetic crisis reply.') where outcome='ok' and saved_reply);
end $$;
create function pg_temp.send_restricted(slot_n integer,explorer_words text) returns boolean language plpgsql as $$
begin
  if not exists(select 1 from pg_temp.prepare_private(slot_n,body_override=>explorer_words)
    where outcome='ok') then return false; end if;
  return exists(select 1 from pg_temp.settle_private(slot_n,kind=>'restricted',
    body=>'Synthetic restricted reply.') where outcome='ok' and saved_reply);
end $$;
create function pg_temp.send_adult(slot_n integer,explorer_words text) returns boolean language plpgsql as $$
begin
  if not exists(select 1 from pg_temp.prepare_private(slot_n,body_override=>explorer_words)
    where outcome='ok' and dispatch_permitted) then return false; end if;
  return exists(select 1 from pg_temp.settle_private(slot_n,minor_flag=>true,kind=>'adult_only',
    body=>'Synthetic adults-only reply.') where outcome='ok' and saved_reply);
end $$;
create function pg_temp.end_conversation(op_n integer) returns text language sql as $$
  select e.outcome from cur c cross join lateral public.solmind_end_explorer_conversation_v1(
    pg_temp.gid(c.actor),pg_temp.gid(c.app),pg_temp.gid(c.conv),pg_temp.gid(op_n),
    (select revision from ai.explorer_conversation_state where conversation_id=pg_temp.gid(c.conv)),repeat('F',64)) e
$$;
-- m(slot): the Explorer's message of a Send; r(slot): its reply; o(slot): its operation.
create function pg_temp.m(slot_n integer) returns uuid language sql immutable as $$ select pg_temp.gid(10001+slot_n*10) $$;
create function pg_temp.r(slot_n integer) returns uuid language sql immutable as $$ select pg_temp.gid(10005+slot_n*10) $$;
create function pg_temp.o(slot_n integer) returns uuid language sql immutable as $$ select pg_temp.gid(10000+slot_n*10) $$;
-- whole(...): whole messages as sources, place not pinned. place(...): one pinned stretch.
create function pg_temp.whole(variadic ids uuid[]) returns jsonb language sql immutable as $$
  select jsonb_agg(jsonb_build_object('messageId',x.id,'spanStart',null,'spanLength',null) order by x.ord)
  from unnest(ids) with ordinality x(id,ord)
$$;
create function pg_temp.place(id uuid,start_n integer,length_n integer) returns jsonb language sql immutable as $$
  select jsonb_build_array(jsonb_build_object('messageId',id,'spanStart',start_n,'spanLength',length_n))
$$;
-- deps(...): a "built from" list that names each point as it stands now. dep_at(...): one entry as the caller saw it earlier.
create function pg_temp.dep_at(n integer,version_n integer,retired_flag boolean) returns jsonb language sql immutable as $$
  select jsonb_build_array(jsonb_build_object('pointId',pg_temp.gid(n),'version',version_n,'retired',retired_flag))
$$;
create function pg_temp.deps(variadic ns integer[]) returns jsonb language sql stable as $$
  select coalesce(jsonb_agg(jsonb_build_object('pointId',pg_temp.gid(n),
    'version',(select max(v.version_number) from ai.explorer_memory_point_version v where v.point_id=pg_temp.gid(n)),
    'retired',exists(select 1 from ai.explorer_memory_point_event e where e.point_id=pg_temp.gid(n) and e.event_kind='retired'))),'[]'::jsonb)
  from unnest(ns) n
$$;
create function pg_temp.walk(actor_n integer,topic_n integer,direction text,depth_n integer default 8,topics_n integer default 500,
  links_n integer default 2000) returns jsonb language sql stable as $$
  select jsonb_build_object('count',jsonb_array_length(w->'topics'),'more',w->'moreExist',
    'deepest',(select coalesce(max((x->>'depth')::integer),0) from jsonb_array_elements(w->'topics') x),
    'distinct',(select count(distinct x->>'topicId') from jsonb_array_elements(w->'topics') x))
  from ai.solmind_memory_related_topics_v1(pg_temp.gid(actor_n),pg_temp.gid(topic_n),direction,depth_n,topics_n,links_n) w
$$;
-- work(...): how many topics and links the walk looked at, and whether it was cut short.
create function pg_temp.work(actor_n integer,topic_n integer,direction text,depth_n integer default 8,topics_n integer default 500,
  links_n integer default 2000) returns jsonb language sql stable as $$
  select w-'topics'
  from ai.solmind_memory_related_topics_v1(pg_temp.gid(actor_n),pg_temp.gid(topic_n),direction,depth_n,topics_n,links_n) w
$$;
create function pg_temp.point_ids(actor_n integer) returns jsonb language sql stable as $$
  select coalesce(jsonb_agg(p.point_id order by p.point_id),'[]'::jsonb) from ai.solmind_memory_points_v1(pg_temp.gid(actor_n)) p
$$;
create function pg_temp.topic_ids(actor_n integer) returns jsonb language sql stable as $$
  select coalesce(jsonb_agg(t.topic_id order by t.topic_id),'[]'::jsonb) from ai.solmind_memory_topics_v1(pg_temp.gid(actor_n)) t
$$;
create function pg_temp.ids(variadic ns integer[]) returns jsonb language sql immutable as $$
  select coalesce(jsonb_agg(pg_temp.gid(n) order by pg_temp.gid(n)),'[]'::jsonb) from unnest(ns) n
$$;
create function pg_temp.related(actor_n integer,topic_n integer,direction text,depth_n integer default 8) returns jsonb language sql stable as $$
  select coalesce(jsonb_agg(jsonb_build_array(x->>'topicId',x->>'label',(x->>'depth')::integer) order by (x->>'depth')::integer,x->>'topicId'),'[]'::jsonb)
  from jsonb_array_elements(ai.solmind_memory_related_topics_v1(pg_temp.gid(actor_n),pg_temp.gid(topic_n),direction,depth_n)->'topics') x
$$;

-- ---------------------------------------------------------------------------
-- Helpers for the memory part of a reply (the settlement's p_memory argument).
-- ---------------------------------------------------------------------------
create function pg_temp.src(msg uuid,quote text default null) returns jsonb language sql immutable as $$
  select jsonb_build_object('messageId',msg,'quote',quote)
$$;
create function pg_temp.note(body text,whose text,highlight boolean,sources jsonb,topic uuid default null)
returns jsonb language sql immutable as $$
  select jsonb_build_object('text',body,'whoseWords',whose,'highlight',highlight,'sources',sources,'compassTopicId',topic)
$$;
create function pg_temp.memory(notes jsonb default '[]',changes jsonb default '[]') returns jsonb language sql immutable as $$
  select jsonb_build_object('version','explorer-memory-reply.v1','notes',notes,'changes',changes)
$$;
create function pg_temp.correct(point uuid,version_n integer,body text,whose text,highlight boolean,sources jsonb)
returns jsonb language sql immutable as $$
  select jsonb_build_object('kind','correct','pointId',point,'expectedVersion',version_n,'text',body,
    'whoseWords',whose,'highlight',highlight,'sources',sources)
$$;
create function pg_temp.ev(kind text,point uuid,msg uuid,body text default null) returns jsonb language sql immutable as $$
  select jsonb_build_object('kind',kind,'pointId',point,'sourceMessageId',msg)
    ||case when kind='dated_note' then jsonb_build_object('text',body) else '{}'::jsonb end
$$;
create function pg_temp.not_now(label text,msg uuid,topic uuid default null) returns jsonb language sql immutable as $$
  select jsonb_build_object('kind','not_now','compassTopicId',topic,'label',label,'sourceMessageId',msg)
$$;
create function pg_temp.non_use(scope text,point uuid,topic uuid,label text,msg uuid) returns jsonb language sql immutable as $$
  select jsonb_build_object('kind','non_use','scope',scope,'pointId',point,'compassTopicId',topic,'label',label,
    'sourceMessageId',msg)
$$;
create function pg_temp.unclear(points uuid[],label text,msg uuid) returns jsonb language sql immutable as $$
  select jsonb_build_object('kind','non_use_unclear','pointIds',to_jsonb(points),'label',label,'sourceMessageId',msg)
$$;
create function pg_temp.asked(question text,stop_id uuid default null,stop_index integer default null,
  point uuid default null) returns jsonb language sql immutable as $$
  select jsonb_build_object('kind','asked','question',question,'stopId',stop_id,'stopIndex',stop_index,'pointId',point)
$$;
create function pg_temp.answer(question_id uuid,answer_value text,msg uuid,scope text default null,label text default null,
  points uuid[] default null,topic uuid default null)
returns jsonb language sql immutable as $$
  select jsonb_build_object('kind','answer','questionId',question_id,'value',answer_value,'scope',scope,'label',label,
    'pointIds',case when points is null then null else to_jsonb(points) end,'compassTopicId',topic,'sourceMessageId',msg)
$$;
create function pg_temp.stop_questions(msg uuid) returns jsonb language sql immutable as $$
  select jsonb_build_object('kind','stop_questions','sourceMessageId',msg)
$$;
-- A stop as the read lists it; candidates only for a pending clarification.
create function pg_temp.stop(ref text,id uuid,kind text,scope text,topic uuid,label text,candidates jsonb default null)
returns jsonb language sql immutable as $$
  select jsonb_build_object('ref',ref,'id',id,'kind',kind,'scope',scope,'topicId',topic,'label',label,'candidates',candidates)
$$;
-- did(tag,slot,i): the identity the settlement derives for entry i of a Send, for the account in use.
create function pg_temp.did(tag text,slot_n integer,i integer) returns uuid language sql stable as $$
  select ai.solmind_memory_derived_id_v1(tag,pg_temp.ac(),pg_temp.o(slot_n),i)
$$;
-- say(...): one real Send through the public prepare and settle functions, with a real saved reply.
create function pg_temp.say(slot_n integer,explorer_words text,memory jsonb default null,model integer default 0)
returns boolean language plpgsql as $$
begin
  if not exists(select 1 from pg_temp.prepare_private(slot_n,body_override=>explorer_words)
    where outcome='ok' and dispatch_permitted) then return false; end if;
  return exists(select 1 from pg_temp.settle_private(slot_n,model=>model,memory=>memory) where outcome='ok' and saved_reply);
end $$;
-- make_intent(...): what the fixture's prepare_private does before it calls the prepare step (the read, the
-- context and its source identities), done ahead, so that a later prepare_private for the same Send is the
-- prepare step alone; ctx and ids let a test supply the context and its source identities itself.
create function pg_temp.make_intent(slot_n integer,b text,ctx jsonb default null,ids uuid[] default null) returns void language plpgsql as $$
declare a jsonb; policy jsonb; e jsonb; msg uuid:=pg_temp.gid(10001+slot_n*10); src uuid[];
begin
  select r.authority_context,r.policy_state into a,policy from public.solmind_read_explorer_conversation_v3(
    pg_temp.ac(),pg_temp.ap(),pg_temp.cv()) r;
  e:=methodology.resolve_effective(pg_temp.gid(1000),pg_temp.gid(23));
  select array_agg(distinct id order by id) into src from (
    select unnest(array[pg_temp.ik(),msg,pg_temp.gid(1001)]) id union all
    select m.ai_interaction_message_id from (select * from ai.ai_interaction_message
      where ai_interaction_session_id=pg_temp.cv() order by sequence_number desc limit 24) m
    union all select x from unnest(pg_temp.compass_source_ids()) x
    union all select x from unnest(pg_temp.mem_ids(pg_temp.cv())) x) selected;
  insert into lifecycle_intent values(slot_n,(select revision from ai.explorer_conversation_state where conversation_id=pg_temp.cv()),
    b,pg_temp.compact(coalesce(ctx,pg_temp.context_value(msg,b,false))),coalesce(ids,src),a->>'authorizationVersion',(policy->>'version')::bigint,
    'classification_and_reply',0,false,e->>'contentSha256',e->>'methodologyAuthorizationVersion');
end $$;
-- Message times: each stop of the read's evidence also carries setDownLocalDate (a date for a "not now"
-- stop, null for every other kind). This fixture's comparisons are about the other fields, so evidence()
-- leaves that key out; evidence_dated() is the read's evidence as it is.
-- supabase/tests/explorer_message_times_test.sql checks the key itself.
create function pg_temp.evidence_dated() returns jsonb language sql as $$
  select r.authority_context->'memoryEvidence' from public.solmind_read_explorer_conversation_v3(
    pg_temp.ac(),pg_temp.ap(),pg_temp.cv()) r
$$;
create function pg_temp.evidence() returns jsonb language plpgsql as $$
declare v jsonb:=pg_temp.evidence_dated();
begin
  if v is null or jsonb_typeof(v) is distinct from 'object' or jsonb_typeof(v->'stops') is distinct from 'array'
    then return v; end if;
  return jsonb_set(v,'{stops}',coalesce((select jsonb_agg(s.value-'setDownLocalDate' order by s.ord)
    from jsonb_array_elements(v->'stops') with ordinality s(value,ord)),'[]'::jsonb));
end $$;
create function pg_temp.usable(point uuid) returns boolean language sql stable as $$
  select ai.solmind_memory_point_usable_v1(point)
$$;
create function pg_temp.records(slot_n integer) returns integer language sql stable as $$
  select count(*)::integer from ai.explorer_memory_conversation_record where recorded_operation_id=pg_temp.o(slot_n)
$$;
-- apply(...): the settlement's apply step called directly for a Send already settled, to read its answer.
create function pg_temp.apply(slot_n integer,memory jsonb,lvl integer default 0) returns jsonb language sql as $$
  select ai.solmind_memory_apply_reply_v1(pg_temp.ac(),pg_temp.cv(),pg_temp.o(slot_n),pg_temp.r(slot_n),
    'ordinary','classification_and_reply',true,lvl::smallint,memory)
$$;
-- inspect(...): the context inspector called directly with a context built here.
create function pg_temp.inspect(ctx jsonb,msg uuid,with_compass boolean default true,with_memory boolean default true)
returns text language plpgsql as $$
declare ids uuid[];
begin
  select array_agg(distinct id order by id) into ids from (
    select unnest(array[pg_temp.ik(),msg,pg_temp.gid(1001)]) id union all
    select m.ai_interaction_message_id from (select * from ai.ai_interaction_message
      where ai_interaction_session_id=pg_temp.cv() order by sequence_number desc limit 24) m
    union all select x from unnest(pg_temp.compass_source_ids()) x where with_compass
    union all select x from unnest(pg_temp.mem_ids(pg_temp.cv())) x where with_memory) s;
  return (select i.outcome from ai.solmind_inspect_explorer_context_v3(pg_temp.ac(),pg_temp.ap(),pg_temp.pf(),
    pg_temp.rl(),pg_temp.cv(),pg_temp.compact(ctx),ids,false,-360) i);
end $$;
create function pg_temp.with_stops(ctx jsonb,stops jsonb) returns jsonb language sql immutable as $$
  select jsonb_set(ctx,'{memoryContext,stops}',stops)
$$;
create function pg_temp.compass_fixture(topic_n integer,slot_no integer,label_text text,op_slot integer) returns void
language plpgsql as $$
begin
  -- A rollback-only Compass topic row, written with its formation guard off; the guard is back on at once.
  alter table ai.explorer_compass_topic disable trigger explorer_compass_topic_guard;
  insert into ai.explorer_compass_topic(topic_id,conversation_id,actor_user_account_id,topic_slot,label,
      created_operation_id,created_reply_message_id)
    values(pg_temp.gid(topic_n),pg_temp.cv(),pg_temp.ac(),slot_no,label_text,pg_temp.o(op_slot),pg_temp.r(op_slot));
  alter table ai.explorer_compass_topic enable trigger explorer_compass_topic_guard;
end $$;

-- Helpers of this file.
-- z(t): a time in the one form the time section uses, universal time cut to the second.
create function pg_temp.z(t timestamptz) returns text language sql stable as $$
  select to_char(t at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"')
$$;
-- hist(): the supplied messages of the conversation in use, as a context lists them.
create function pg_temp.hist() returns jsonb language sql stable as $$
  select pg_temp.context_value_plain(pg_temp.gid(99000),'Synthetic text')->'currentSessionMessages'
$$;
-- last_at(): the saved time of the conversation's last message, cut to the second.
create function pg_temp.last_at() returns timestamptz language sql stable as $$
  select date_trunc('second',m.created_at) from ai.ai_interaction_message m
  where m.ai_interaction_session_id=pg_temp.cv() order by m.sequence_number desc limit 1
$$;
-- at_msg(slot): the saved time of the Explorer's message of a Send.
create function pg_temp.at_msg(slot_n integer) returns timestamptz language sql stable as $$
  select m.created_at from ai.ai_interaction_message m where m.ai_interaction_message_id=pg_temp.m(slot_n)
$$;
-- tc(sent, offset): the time section the database builds for the conversation in use.
create function pg_temp.tc(sent text,tz_offset integer default null) returns jsonb language sql stable as $$
  select ai.solmind_time_context_v1(pg_temp.mem_evidence(pg_temp.cv()),pg_temp.hist(),sent,tz_offset)
$$;
-- next_day(): the first moment of the day after the first stop's set-down date, for an Explorer at -360 minutes.
create function pg_temp.next_day() returns timestamptz language sql as $$
  select (((pg_temp.evidence_dated()->'stops'->0->>'setDownLocalDate')::date+1)::timestamp+interval '360 minutes') at time zone 'UTC'
$$;

-- 1. What the migration leaves installed.
select ok((select count(*)=4 and bool_and(not p.prosecdef and p.proowner='postgres'::regrole and p.provolatile='s'
    and p.proconfig @> array['search_path=""']
    and not has_function_privilege('service_role',p.oid,'EXECUTE') and not has_function_privilege('authenticated',p.oid,'EXECUTE')
    and not has_function_privilege('anon',p.oid,'EXECUTE') and not has_function_privilege('public',p.oid,'EXECUTE'))
  from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='ai' and p.proname in ('solmind_time_set_down_local_date_v1','solmind_time_context_v1',
    'solmind_memory_evidence_v1','solmind_memory_context_v1')),
  'the two new functions and the two restated memory functions are internal: one of each, no API role may run them');
select ok((select count(*)=2 and bool_and(p.pronargs=9 and p.proargnames[9]='p_utc_offset_minutes' and p.pronargdefaults=2
    and not p.prosecdef and p.proowner='postgres'::regrole
    and not has_function_privilege('service_role',p.oid,'EXECUTE') and not has_function_privilege('authenticated',p.oid,'EXECUTE')
    and not has_function_privilege('anon',p.oid,'EXECUTE') and not has_function_privilege('public',p.oid,'EXECUTE'))
  from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='ai' and p.proname in ('solmind_inspect_explorer_context_v3','solmind_record_explorer_context_exclusion_v3')),
  'one inspector and one audited wrapper, nine arguments each, the ninth the offset reported with the Send');
select ok((select count(*)=1 and bool_and(p.proargnames[40]='p_utc_offset_minutes' and p.prosecdef
    and has_function_privilege('service_role',p.oid,'EXECUTE') and not has_function_privilege('authenticated',p.oid,'EXECUTE')
    and not has_function_privilege('anon',p.oid,'EXECUTE') and not has_function_privilege('public',p.oid,'EXECUTE'))
  from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='public' and p.proname='solmind_prepare_explorer_conversation_turn_v3' and p.pronargs=40),
  'the prepare step keeps its 40 arguments and its rights: the server role only');

-- 2. The first Send of a conversation: no earlier message.
select pg_temp.use_conversation(1,6002);
select is(pg_temp.start_conversation(),'created','fixture: the conversation starts');
select is((pg_temp.context_value(pg_temp.m(11),'First message.')->'timeContext')-'immediate',
  '{"version":"explorer-time-context.v1","messages":[],"backAfterThirtyMinutes":false,"setDown":[]}'::jsonb,
  'the first Send''s time section: no message times, not back after thirty minutes, no set-down');
select ok((select c#>>'{timeContext,immediate,sentAt}' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}Z$'
    and c->>'contractVersion'='wi007-v0.1+onboarding-fields-v2+compass-v9+memory-v1+time-v1'
  from (select pg_temp.context_value(pg_temp.m(11),'First message.') as c) built),
  'the immediate time is universal time to the second, under the contract version that ends in +time-v1');
select ok(pg_temp.say(11,'First message.'),'a Send whose context carries the time section passes the real prepare step and its inspector');
select ok((select serialization::jsonb ? 'timeContext'
    and serialization::jsonb->>'contractVersion'='wi007-v0.1+onboarding-fields-v2+compass-v9+memory-v1+time-v1'
  from lifecycle_intent where slot=11),'the context that was sent carried the section and the new version');

-- 3. Message times and the thirty-minute answer.
select is((select jsonb_agg(e->>'sentAt' order by (e->>'order')::integer)
    from jsonb_array_elements(pg_temp.context_value(pg_temp.gid(99000),'Synthetic text')#>'{timeContext,messages}') e),
  (select jsonb_agg(pg_temp.z(m.created_at) order by m.sequence_number) from ai.ai_interaction_message m
    where m.ai_interaction_session_id=pg_temp.cv()),
  'each supplied message''s time is its saved time, cut to the second, in order');
select ok((select count(*)=2 and bool_and(e->>'sentAt' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}Z$'
      and (select count(*) from jsonb_object_keys(e))=2)
    from jsonb_array_elements(pg_temp.context_value(pg_temp.gid(99000),'Synthetic text')#>'{timeContext,messages}') e),
  'two entries (the message and its reply), each exactly an order and a time');
select is(pg_temp.tc(pg_temp.z(pg_temp.last_at()+interval '1799 seconds'))->'backAfterThirtyMinutes','false'::jsonb,
  '29 minutes 59 seconds after the last message: not back after thirty minutes');
select is(pg_temp.tc(pg_temp.z(pg_temp.last_at()+interval '1800 seconds'))->'backAfterThirtyMinutes','true'::jsonb,
  '30 minutes after the last message: back after thirty minutes');
select is(pg_temp.tc(pg_temp.z(pg_temp.last_at()-interval '5 seconds'))->'backAfterThirtyMinutes','false'::jsonb,
  'an immediate time before the last message (two clocks that differ) is simply no');
select ok(pg_temp.tc('2026-12-02 21:40:00') is null and pg_temp.tc('2026-12-02T21:40:00.000Z') is null
  and pg_temp.tc('2026-12-02T21:40:00+00:00') is null and pg_temp.tc('2026-02-30T10:00:00Z') is null
  and pg_temp.tc('2026-12-02T24:00:00Z') is null and pg_temp.tc('2026-12-02T21:40:60Z') is null
  and pg_temp.tc(null) is null and pg_temp.tc(pg_temp.z(now()),841) is null and pg_temp.tc(pg_temp.z(now()),-841) is null,
  'no section for an immediate time in another form, a time that does not exist, or an offset outside 14 hours');
select ok(ai.solmind_time_context_v1(null,jsonb_build_array(jsonb_build_object('messageId',pg_temp.gid(424242),'order',0)),
    pg_temp.z(now()),null) is null
  and ai.solmind_time_context_v1(null,(select jsonb_agg(jsonb_build_object('messageId',pg_temp.m(11),'order',n))
    from generate_series(0,24) n),pg_temp.z(now()),null) is null
  and ai.solmind_time_context_v1(null,'{}'::jsonb,pg_temp.z(now()),null) is null
  and ai.solmind_time_context_v1(null,jsonb_build_array(jsonb_build_object('messageId','not an identity','order',0)),
    pg_temp.z(now()),null) is null,
  'no section for a message that is not saved, more than 24 messages, or a list that is not a list');

-- 4. A set-down ("not now") and its earlier-day answer.
select ok(pg_temp.say(12,'Not the harbour now.',pg_temp.memory(changes=>jsonb_build_array(
  pg_temp.not_now('The harbour',pg_temp.m(12))))),'a Send at -360 minutes sets a topic down');
select is(pg_temp.evidence_dated()->'stops'->0->>'setDownLocalDate',
  to_char((pg_temp.at_msg(12) at time zone 'UTC')-interval '360 minutes','YYYY-MM-DD'),
  'the read''s evidence gives the stop the Explorer''s local date of the message that set it down');
select ok((select jsonb_array_length(v->'stops')=1 and v->'stops'->0->>'kind'='not_now' and v->'stops'->0->>'ref'='s1'
  from (select pg_temp.evidence_dated() as v) e),'fixture: it is the one stop, s1');
select ok((select not (c#>'{memoryContext,stops,0}' ? 'setDownLocalDate') and not (c#>'{memoryContext,stops,0}' ? 'id')
    and c#>>'{memoryContext,version}'='explorer-memory-context.v1'
    and strpos(pg_temp.compact(c),'setDownLocalDate')=0 and strpos(pg_temp.compact(c),'America')=0
    and strpos(pg_temp.compact(c),'utcOffset')=0 and strpos(pg_temp.compact(c),'timeZone')=0
  from (select pg_temp.context_value(pg_temp.gid(99001),'Synthetic text') as c) built),
  'the date stays on the server: the memory section is unchanged, and the context names no date of a set-down, zone or offset');
select is(pg_temp.tc(pg_temp.z(pg_temp.at_msg(12)),-360)->'setDown','[{"stopRef":"s1","earlierDay":false}]'::jsonb,
  'on the day of the set-down: not an earlier day');
select is(pg_temp.tc(pg_temp.z(pg_temp.next_day()),-360)->'setDown','[{"stopRef":"s1","earlierDay":true}]'::jsonb,
  'at the first second of the Explorer''s next day: an earlier day');
select is(pg_temp.tc(pg_temp.z(pg_temp.next_day()-interval '1 second'),-360)->'setDown','[{"stopRef":"s1","earlierDay":false}]'::jsonb,
  'one second before the Explorer''s midnight: not an earlier day');
select is(pg_temp.tc(pg_temp.z(pg_temp.next_day()),null)->'setDown','[{"stopRef":"s1","earlierDay":null}]'::jsonb,
  'with no offset reported with the current Send the answer is unknown');
select is(pg_temp.tc(pg_temp.z(pg_temp.at_msg(12)+interval '3 days'),840)->'setDown','[{"stopRef":"s1","earlierDay":true}]'::jsonb,
  'three days later, at +840 minutes: an earlier day');

-- 5. A set-down by a Send that reported no offset: its date is unknown.
select ok((select outcome='ok' and dispatch_permitted from pg_temp.prepare_private(13,body_override=>'No zone. Not the garden now.',
  tz=>null,tz_offset=>null)),'a Send without an offset passes the inspector: every earlier-day answer in its context is unknown');
select ok((select outcome='ok' and saved_reply from pg_temp.settle_private(13,memory=>pg_temp.memory(changes=>jsonb_build_array(
  pg_temp.not_now('The garden',pg_temp.m(13)))))),'and it sets a second topic down');
select is(jsonb_typeof(pg_temp.evidence_dated()->'stops'->1->'setDownLocalDate'),'null',
  'the second stop has no set-down date: nothing is guessed from the server''s clock');
select is(pg_temp.tc(pg_temp.z(pg_temp.at_msg(12)+interval '3 days'),-360)->'setDown',
  '[{"stopRef":"s1","earlierDay":true},{"stopRef":"s2","earlierDay":null}]'::jsonb,
  'one entry for each open not-now stop, in order: an earlier day for the first, unknown for the second');
select ok(pg_temp.say(14,'Stop asking me things like that.',pg_temp.memory(changes=>jsonb_build_array(
  pg_temp.stop_questions(pg_temp.m(14))))),'fixture: a stop of another kind');
select ok((select jsonb_array_length(v->'stops')=3 and v->'stops'->2->>'kind'='stop_questions'
    and jsonb_typeof(v->'stops'->2->'setDownLocalDate')='null'
    and jsonb_array_length(pg_temp.tc(pg_temp.z(now()),-360)->'setDown')=2
  from (select pg_temp.evidence_dated() as v) e),
  'a stop of another kind carries no date and gets no entry in the time section');

-- 6. The inspector. inspect(...) calls it with -360 minutes, the offset the fixture's contexts are built with.
create temp table ctx_m as select pg_temp.context_value(pg_temp.gid(99010),'Synthetic text') as c;
select is((select pg_temp.inspect(c,pg_temp.gid(99010)) from ctx_m),'clear','the context the fixture builds passes the inspector');
select ok((select (select jsonb_agg(s->>'stopRef') from jsonb_array_elements(c#>'{timeContext,setDown}') s)='["s1","s2"]'::jsonb
    and jsonb_typeof(c#>'{timeContext,setDown,0,earlierDay}')='boolean'
    and jsonb_typeof(c#>'{timeContext,setDown,1,earlierDay}')='null' from ctx_m),
  'it lists the two not-now stops: a yes or no for the first, unknown for the second');
select is(pg_temp.inspect(x.changed,pg_temp.gid(99010)),'unavailable','the inspector refuses: '||x.what)
from ctx_m cross join lateral (values
  ('no time section',c-'timeContext'),
  ('no time section, under the version from before it',
    (c-'timeContext')||jsonb_build_object('contractVersion','wi007-v0.1+onboarding-fields-v2+compass-v9+memory-v1')),
  ('the section under the version from before it',
    c||jsonb_build_object('contractVersion','wi007-v0.1+onboarding-fields-v2+compass-v9+memory-v1')),
  ('the thirty-minute answer turned around',
    jsonb_set(c,'{timeContext,backAfterThirtyMinutes}',to_jsonb(not (c#>>'{timeContext,backAfterThirtyMinutes}')::boolean))),
  ('a message time that is not the saved one',jsonb_set(c,'{timeContext,messages,0,sentAt}','"2020-01-01T00:00:00Z"'::jsonb)),
  ('a message time left out',jsonb_set(c,'{timeContext,messages}',(c#>'{timeContext,messages}')-0)),
  ('an earlier-day answer the server did not give',jsonb_set(c,'{timeContext,setDown,1,earlierDay}','true'::jsonb)),
  ('the set-down list emptied',jsonb_set(c,'{timeContext,setDown}','[]'::jsonb)),
  ('another section version',jsonb_set(c,'{timeContext,version}','"explorer-time-context.v2"'::jsonb)),
  ('a time zone added to the section',jsonb_set(c,'{timeContext,timeZone}','"America/Chicago"'::jsonb)),
  ('an immediate time 200 seconds ahead of the database clock',
    jsonb_set(c,'{timeContext,immediate,sentAt}',to_jsonb(pg_temp.z(clock_timestamp()+interval '200 seconds')))),
  ('an immediate time 700 seconds behind the database clock',
    jsonb_set(c,'{timeContext,immediate,sentAt}',to_jsonb(pg_temp.z(clock_timestamp()-interval '700 seconds')))),
  ('an immediate time with a fraction of a second',
    jsonb_set(c,'{timeContext,immediate,sentAt}',to_jsonb(replace(c#>>'{timeContext,immediate,sentAt}','Z','.000Z')))),
  ('a section built without the offset of the Send',
    c||jsonb_build_object('timeContext',pg_temp.tc(c#>>'{timeContext,immediate,sentAt}',null))),
  ('a whole section built for a time 200 seconds ahead',
    c||jsonb_build_object('timeContext',pg_temp.tc(pg_temp.z(clock_timestamp()+interval '200 seconds'),-360))),
  ('a whole section built for a time 700 seconds behind',
    c||jsonb_build_object('timeContext',pg_temp.tc(pg_temp.z(clock_timestamp()-interval '700 seconds'),-360)))
) x(what,changed);
-- The edges of the window, 120 seconds ahead and 600 seconds behind. The inspector reads the database clock itself,
-- a moment after the test reads it, and the test's time is cut down to the whole second. So two of the four cases
-- hold whatever time passes in between (exactly 120 ahead is always inside; 601 behind is always outside), and the
-- other two are placed 3 seconds from the edge, which leaves at least 2 seconds for that moment (123 ahead is
-- outside, 597 behind is inside).
select is((select pg_temp.inspect(c||jsonb_build_object('timeContext',
    pg_temp.tc(pg_temp.z(clock_timestamp()+interval '120 seconds'),-360)),pg_temp.gid(99010)) from ctx_m),'clear',
  'a whole section built for a time 120 seconds ahead of the database clock passes (the allowance is 120 seconds)');
select is((select pg_temp.inspect(c||jsonb_build_object('timeContext',
    pg_temp.tc(pg_temp.z(clock_timestamp()+interval '123 seconds'),-360)),pg_temp.gid(99010)) from ctx_m),'unavailable',
  'a whole section built for a time 123 seconds ahead of the database clock is refused');
select is((select pg_temp.inspect(c||jsonb_build_object('timeContext',
    pg_temp.tc(pg_temp.z(clock_timestamp()-interval '597 seconds'),-360)),pg_temp.gid(99010)) from ctx_m),'clear',
  'a whole section built for a time 597 seconds behind the database clock passes (the allowance is 600 seconds)');
select is((select pg_temp.inspect(c||jsonb_build_object('timeContext',
    pg_temp.tc(pg_temp.z(clock_timestamp()-interval '601 seconds'),-360)),pg_temp.gid(99010)) from ctx_m),'unavailable',
  'a whole section built for a time 601 seconds behind the database clock is refused');

-- 7. A later Send, and a classification-only context.
select ok(pg_temp.say(15,'Back again.'),'a later Send passes the real prepare step with both stops'' answers in its context');
select ok((select (select jsonb_agg(s->>'stopRef') from jsonb_array_elements(serialization::jsonb#>'{timeContext,setDown}') s)='["s1","s2"]'::jsonb
    and jsonb_array_length(serialization::jsonb#>'{timeContext,messages}')=8
  from lifecycle_intent where slot=15),'the context that was sent listed both stops and the eight saved messages');
select ok((select not (c ? 'timeContext') and c->>'contractVersion'='wi007-v0.1+onboarding-fields-v2'
    and strpos(pg_temp.compact(c),'sentAt')=0
  from (select pg_temp.context_value(pg_temp.gid(99011),'Synthetic text',true) as c) built),
  'a classification-only context carries no time at all, under its unchanged version');

-- 8. Stops on one Compass topic (independent review of 2026-12-14, finding 2). Every open "not now" stop of a
-- topic takes the date of the topic's newest open one; a lifted stop no longer counts; a stop that has only a
-- label stands alone. The Sends report offsets 26 hours apart (+840 and -720 minutes), so their local dates
-- always differ, whatever the time of the run.
create function pg_temp.local_date(slot_n integer) returns text language sql stable as $$
  select to_char((m.created_at at time zone 'UTC')+make_interval(mins=>o.explorer_utc_offset_minutes),'YYYY-MM-DD')
  from ai.ai_interaction_message m join ai.explorer_conversation_operation o on o.message_id=m.ai_interaction_message_id
  where m.ai_interaction_message_id=pg_temp.m(slot_n)
$$;
-- dates(): each stop's reference and set-down date, from the read's evidence.
create function pg_temp.dates() returns jsonb language sql as $$
  select coalesce(jsonb_object_agg(s->>'ref',s->'setDownLocalDate'),'{}'::jsonb)
  from jsonb_array_elements(pg_temp.evidence_dated()->'stops') s
$$;
-- say_at(...): one real Send that reports the given zone and offset, with a saved reply.
create function pg_temp.say_at(slot_n integer,words text,zone text,minutes integer,memory jsonb default null)
returns boolean language plpgsql as $$
begin
  if not exists(select 1 from pg_temp.prepare_private(slot_n,body_override=>words,tz=>zone,tz_offset=>minutes)
    where outcome='ok' and dispatch_permitted) then return false; end if;
  return exists(select 1 from pg_temp.settle_private(slot_n,memory=>memory) where outcome='ok' and saved_reply);
end $$;
select is(pg_temp.end_conversation(7002),'ok','fixture: the first conversation ends');
select pg_temp.use_conversation(1,6003);
select is(pg_temp.start_conversation(),'created','fixture: a second conversation starts');
select ok(pg_temp.say_at(30,'About the move.','Etc/GMT+12',-720),'fixture: a first Send, at -720 minutes');
select pg_temp.compass_fixture(701,1,'The move',30);
select ok(pg_temp.say_at(31,'Not the move now.','Pacific/Kiritimati',840,pg_temp.memory(changes=>jsonb_build_array(
  pg_temp.not_now(null,pg_temp.m(31),pg_temp.gid(701))))),'a Send at +840 minutes sets the topic down');
select is(pg_temp.dates(),jsonb_build_object('s1',pg_temp.local_date(31)),
  'one stop on a topic: it gets its own date, through the same-topic look-up');
select ok(pg_temp.say_at(32,'Still not the move.','Etc/GMT+12',-720,pg_temp.memory(changes=>jsonb_build_array(
  pg_temp.not_now(null,pg_temp.m(32),pg_temp.gid(701))))),'a later Send at -720 minutes sets the same topic down again');
select ok(pg_temp.local_date(32)<pg_temp.local_date(31),'fixture: the later Send''s local date is the earlier date');
select is(pg_temp.dates(),jsonb_build_object('s1',pg_temp.local_date(32),'s2',pg_temp.local_date(32)),
  'two open stops on one topic: both take the date of the newest set-down (the later Send), not the latest date');
select ok(pg_temp.say_at(33,'Not the move, in my own words.','Pacific/Kiritimati',840,pg_temp.memory(changes=>jsonb_build_array(
  pg_temp.not_now('The move',pg_temp.m(33))))),'a set-down with the same words but only a label');
select is(pg_temp.dates(),jsonb_build_object('s1',pg_temp.local_date(32),'s2',pg_temp.local_date(32),'s3',pg_temp.local_date(33)),
  'a stop that has only a label stands alone: its own date, and the topic''s stops are unchanged');
select ok(pg_temp.say_at(34,'Really not the move.','Pacific/Kiritimati',840,pg_temp.memory(changes=>jsonb_build_array(
  pg_temp.not_now(null,pg_temp.m(34),pg_temp.gid(701))))),'a third set-down of the topic, at +840 minutes');
select is(pg_temp.dates(),jsonb_build_object('s1',pg_temp.local_date(34),'s2',pg_temp.local_date(34),'s3',pg_temp.local_date(33),
  's4',pg_temp.local_date(34)),'three open stops on the topic: all three take the newest one''s date');
select ok(pg_temp.say(35,'Go on.',pg_temp.memory(changes=>jsonb_build_array(
  pg_temp.asked('remember_again',stop_id=>pg_temp.did('stop',34,0))))),'fixture: the question whether to come back to the newest stop');
select ok(pg_temp.say(36,'Yes, come back to it.',pg_temp.memory(changes=>jsonb_build_array(
  pg_temp.answer(pg_temp.did('question',35,0),'yes',pg_temp.m(36))))),'fixture: the Explorer says yes');
select ok(exists(select 1 from ai.explorer_memory_conversation_record x where x.record_kind='lifted'
    and x.target_record_id=pg_temp.did('stop',34,0)),'fixture: the newest stop is lifted');
select is(pg_temp.dates(),jsonb_build_object('s1',pg_temp.local_date(32),'s2',pg_temp.local_date(32),'s3',pg_temp.local_date(33)),
  'a lifted stop no longer counts: the two open stops of the topic take the date of the newest open one again');
select ok(pg_temp.inspect(pg_temp.context_value(pg_temp.gid(99020),'Synthetic text'),pg_temp.gid(99020))='clear'
  and (select (select jsonb_agg(s->>'stopRef') from jsonb_array_elements(c#>'{timeContext,setDown}') s)='["s1","s2","s3"]'::jsonb
    and c#>'{timeContext,setDown,0,earlierDay}'=c#>'{timeContext,setDown,1,earlierDay}'
    from (select pg_temp.context_value(pg_temp.gid(99020),'Synthetic text') as c) built),
  'the context for this conversation passes the inspector; the two stops of the topic carry one answer');
-- A stop whose recording Send is not the Send that carried its source message (the look-up by Send and message
-- then finds nothing). Written directly, with the guard off for the one row; the guard is
-- back on at once. Its date comes from the Send of its message (-720 minutes), found by the look-up by message,
-- not from the Send that recorded it (+840 minutes).
alter table ai.explorer_memory_conversation_record disable trigger explorer_memory_conversation_record_guard;
insert into ai.explorer_memory_conversation_record(record_id,actor_user_account_id,conversation_id,record_kind,
    stop_number,label,source_message_id,recorded_operation_id)
  select pg_temp.gid(880001),pg_temp.ac(),pg_temp.cv(),'not_now',max(x.stop_number)+1,'Recorded later',pg_temp.m(32),pg_temp.o(33)
  from ai.explorer_memory_conversation_record x where x.conversation_id=pg_temp.cv();
alter table ai.explorer_memory_conversation_record enable trigger explorer_memory_conversation_record_guard;
select is((select s->>'setDownLocalDate' from jsonb_array_elements(pg_temp.evidence_dated()->'stops') s
    where s->>'label'='Recorded later'),pg_temp.local_date(32),
  'a stop recorded by a later Send takes the date of the Send that carried its message (the look-up by message)');
select ok(pg_temp.local_date(32)<>pg_temp.local_date(33)
  and (select o.message_id<>pg_temp.m(32) from ai.explorer_conversation_operation o where o.operation_id=pg_temp.o(33)),
  'fixture: the recording Send is another Send, with another local date');
-- "Newest" means the newest message, not the highest stop number (independent review, round 2, finding 1). A
-- stop on the topic with the highest stop number but the OLDER message (message 31, +840 minutes), as a request
-- recorded late would have. Written directly, like the row above. The topic's stops keep the date of message 32.
alter table ai.explorer_memory_conversation_record disable trigger explorer_memory_conversation_record_guard;
insert into ai.explorer_memory_conversation_record(record_id,actor_user_account_id,conversation_id,record_kind,
    stop_number,compass_topic_id,source_message_id,recorded_operation_id)
  select pg_temp.gid(880002),pg_temp.ac(),pg_temp.cv(),'not_now',max(x.stop_number)+1,pg_temp.gid(701),pg_temp.m(31),pg_temp.o(31)
  from ai.explorer_memory_conversation_record x where x.conversation_id=pg_temp.cv();
alter table ai.explorer_memory_conversation_record enable trigger explorer_memory_conversation_record_guard;
select ok((select count(*)=3 and bool_and(s->>'setDownLocalDate' is not distinct from pg_temp.local_date(32))
      and bool_or((s->>'id')::uuid=pg_temp.gid(880002))
    from jsonb_array_elements(pg_temp.evidence_dated()->'stops') s
    where s->>'topicId'=pg_temp.gid(701)::text)
  and pg_temp.dates()->>'s1'=pg_temp.local_date(32) and pg_temp.dates()->>'s2'=pg_temp.local_date(32)
  and pg_temp.local_date(31)<>pg_temp.local_date(32)
  and (select x.stop_number=(select max(y.stop_number) from ai.explorer_memory_conversation_record y
      where y.conversation_id=pg_temp.cv()) from ai.explorer_memory_conversation_record x where x.record_id=pg_temp.gid(880002)),
  'the newest set-down is the one with the newest message: a stop with the highest number but an older message changes nothing');
select ok(exists(select 1 from pg_indexes i where i.schemaname='ai' and i.tablename='explorer_memory_conversation_record'
    and i.indexname='explorer_memory_conversation_record_not_now_topic_idx'
    and i.indexdef like '%(conversation_id, compass_topic_id)%' and i.indexdef like '%not_now%'
    and i.indexdef like '%compass_topic_id IS NOT NULL%'),
  'the partial index for the same-topic look-up exists: the "not now" rows of a Compass topic, by conversation and topic');

-- 9. The joint fixture (independent review, finding 3): the same fixed inputs the TypeScript builder is given.
-- The two texts below are copied from src/lib/solmind/virtual-guide/__tests__/fixtures/timeJoint.input.json and
-- timeJoint.golden.json (do not edit them here; explorerTimeContext.test.ts checks them byte for byte). The golden
-- section was written by the real TypeScript builder. Four saved messages are given the input's saved times
-- (rollback-only, triggers off for the one statement), and ai.solmind_time_context_v1 must give exactly the
-- golden section. The comparison is of JSON values, as the inspector compares: the database's text form of
-- JSON orders keys and spaces differently from the application's.
create temp table time_joint(name text primary key,v jsonb);
-- TIME_JOINT_INPUT_BEGIN
insert into time_joint values('input',$joint${"messageTimes":["2026-12-02T21:20:00.999999+00:00","2026-12-02T21:20:07+00:00","2026-12-02T21:26:50.5+00:00","2026-12-02T21:26:54.9+00:00"],"clock":"2026-12-02T21:56:54.731Z","utcOffsetMinutes":360,"stops":[{"ref":"s1","id":"0b000000-0000-4000-8000-000000000001","kind":"not_now","scope":null,"topicId":"0b000000-0000-4000-8000-000000000701","label":null,"candidates":null,"setDownLocalDate":"2026-12-01"},{"ref":"s2","id":"0b000000-0000-4000-8000-000000000002","kind":"non_use","scope":"material","topicId":null,"label":"the hospital stay","candidates":null,"setDownLocalDate":null},{"ref":"s3","id":"0b000000-0000-4000-8000-000000000003","kind":"not_now","scope":null,"topicId":null,"label":"the move","candidates":null,"setDownLocalDate":"2026-12-02"},{"ref":"s4","id":"0b000000-0000-4000-8000-000000000004","kind":"not_now","scope":null,"topicId":null,"label":"the garden","candidates":null,"setDownLocalDate":null},{"ref":"s5","id":"0b000000-0000-4000-8000-000000000005","kind":"not_now","scope":null,"topicId":"0b000000-0000-4000-8000-000000000702","label":null,"candidates":null,"setDownLocalDate":"2026-12-03"}]}$joint$);
-- TIME_JOINT_INPUT_END
-- TIME_JOINT_GOLDEN_BEGIN
insert into time_joint values('golden',$joint${"version":"explorer-time-context.v1","messages":[{"order":0,"sentAt":"2026-12-02T21:20:00Z"},{"order":1,"sentAt":"2026-12-02T21:20:07Z"},{"order":2,"sentAt":"2026-12-02T21:26:50Z"},{"order":3,"sentAt":"2026-12-02T21:26:54Z"}],"immediate":{"sentAt":"2026-12-02T21:56:54Z"},"backAfterThirtyMinutes":true,"setDown":[{"stopRef":"s1","earlierDay":true},{"stopRef":"s3","earlierDay":true},{"stopRef":"s4","earlierDay":null},{"stopRef":"s5","earlierDay":false}]}$joint$);
-- TIME_JOINT_GOLDEN_END
create function pg_temp.joint_ids() returns uuid[] language sql immutable as $$
  select array[pg_temp.m(30),pg_temp.r(30),pg_temp.m(31),pg_temp.r(31)]
$$;
alter table ai.ai_interaction_message disable trigger user;
update ai.ai_interaction_message m set created_at=(t.value#>>'{}')::timestamptz
  from jsonb_array_elements((select v->'messageTimes' from time_joint where name='input')) with ordinality t(value,ord)
  where m.ai_interaction_message_id=(pg_temp.joint_ids())[t.ord::integer];
alter table ai.ai_interaction_message enable trigger user;
select is((select jsonb_agg(m.created_at order by u.ord)
    from unnest(pg_temp.joint_ids()) with ordinality u(id,ord)
      join ai.ai_interaction_message m on m.ai_interaction_message_id=u.id),
  (select jsonb_agg((t.value#>>'{}')::timestamptz order by t.ord)
    from jsonb_array_elements((select v->'messageTimes' from time_joint where name='input')) with ordinality t(value,ord)),
  'fixture: the four messages carry the input''s four saved times, each in its place');
select is(ai.solmind_time_context_v1(
    jsonb_build_object('notes','[]'::jsonb,'stops',i.v->'stops','question',null,'outstanding','[]'::jsonb),
    (select jsonb_agg(jsonb_build_object('messageId',u.id,'order',u.ord-1) order by u.ord)
      from unnest(pg_temp.joint_ids()) with ordinality u(id,ord)),
    pg_temp.z((i.v->>'clock')::timestamptz),(i.v->>'utcOffsetMinutes')::integer),g.v,
  'the database builds exactly the time section the TypeScript builder built from the same inputs')
  from time_joint i cross join time_joint g where i.name='input' and g.name='golden';
select ok((select g.v->'backAfterThirtyMinutes'='true'::jsonb and jsonb_array_length(g.v->'messages')=4
    and g.v->'setDown'='[{"stopRef":"s1","earlierDay":true},{"stopRef":"s3","earlierDay":true},{"stopRef":"s4","earlierDay":null},{"stopRef":"s5","earlierDay":false}]'::jsonb
    and (select i.v->'utcOffsetMinutes'='360'::jsonb from time_joint i where i.name='input')
  from time_joint g where g.name='golden'),
  'fixture: the golden section exercises the thirty-minute edge and each earlier-day answer');
select * from finish();
rollback;
