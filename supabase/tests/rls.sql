-- Two families, invented data. Any failed expectation raises an error.
insert into auth.users values ('00000000-0000-0000-0000-00000000000a'), ('00000000-0000-0000-0000-00000000000b');
create function pg_temp.expect(ok boolean, what text) returns void language plpgsql
  as $$ begin if ok is not true then raise exception 'FAILED: %', what; end if; raise notice 'ok: %', what; end $$;
create function pg_temp.denied(q text) returns boolean language plpgsql
  as $$ begin execute q; return false; exception when insufficient_privilege then return true; end $$;

set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
insert into families (id) values ('00000000-0000-0000-0000-0000000000fa');
insert into families (owner_user_id, setup) values (auth.uid(), '{"notes":"x"}')
  on conflict (owner_user_id) do update set setup = excluded.setup;
select pg_temp.expect((select count(*) from families) = 1, 'saving the family again updates it');
insert into sessions (id, family_id, started_at) values ('session_aaa', '00000000-0000-0000-0000-0000000000fa', now());
insert into transcript_turns values ('session_aaa', 0, 'grandparent', 'סיפור', '12:00:00');
insert into transcript_turns values ('session_aaa', 0, 'grandparent', 'סיפור ארוך', '12:00:00')
  on conflict (session_id, seq) do update set text = excluded.text;
select pg_temp.expect((select text from transcript_turns) = 'סיפור ארוך', 'saving a turn again updates it');
insert into storage.objects (bucket_id, name) values ('recordings', '00000000-0000-0000-0000-00000000000a/session_aaa.webm');
select pg_temp.expect(pg_temp.denied($$insert into storage.objects (bucket_id, name) values ('recordings', 'loose.webm')$$), 'no recording outside own folder');

set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select pg_temp.expect((select count(*) from families) + (select count(*) from sessions)
  + (select count(*) from transcript_turns) + (select count(*) from storage.objects) = 0, 'family B sees nothing of family A');
select pg_temp.expect(pg_temp.denied($$insert into sessions (id, family_id, started_at) values ('session_bad', '00000000-0000-0000-0000-0000000000fa', now())$$), 'B cannot add a session to A');
select pg_temp.expect(pg_temp.denied($$insert into transcript_turns values ('session_aaa', 5, 'grandparent', 'x', '1')$$), 'B cannot add a transcript to A');
select pg_temp.expect(pg_temp.denied($$insert into families (owner_user_id) values ('00000000-0000-0000-0000-00000000000a')$$), 'B cannot create a family for A');
select pg_temp.expect(pg_temp.denied($$insert into storage.objects (bucket_id, name) values ('recordings', '00000000-0000-0000-0000-00000000000a/x.webm')$$), 'B cannot write to A''s recordings');
with d as (delete from sessions returning 1) select pg_temp.expect((select count(*) from d) = 0, 'B cannot delete A''s sessions');

set role anon;
select pg_temp.expect(pg_temp.denied('select * from families') and pg_temp.denied('select * from sessions')
  and pg_temp.denied('select * from transcript_turns'), 'without sign-in there is no access');
select pg_temp.expect((select count(*) from storage.objects) = 0, 'without sign-in there are no recordings');

reset role;
delete from families;
select pg_temp.expect((select count(*) from sessions) + (select count(*) from transcript_turns) = 0, 'deleting a family deletes its conversations');
