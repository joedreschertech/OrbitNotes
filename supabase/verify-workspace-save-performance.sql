-- Run before and after workspace_save_fast_path, then compare save_ms. Everything
-- is rolled back, including synthetic Auth/workspace/history rows. Never uses notes.
begin;
set local statement_timeout='60s';
insert into auth.users(id,aud,role,email,created_at,updated_at) values
 ('102e4567-e89b-42d3-a456-426614174023','authenticated','authenticated','save-performance@example.invalid',now(),now());
create temp table performance_fixture as
 select jsonb_build_object('version',1,'folders','[]'::jsonb,'activeNoteId','performance-notebook','notes',
  jsonb_build_array(jsonb_build_object('id','performance-notebook','title','Synthetic handwriting','folderId',null,
   'createdAt',1,'updatedAt',1,'kind','notebook','content',jsonb_build_object('type','doc','content',jsonb_build_array(jsonb_build_object('type','paragraph'))),
   'notebook',jsonb_build_object('version',1,'id','performance-book','title','Synthetic handwriting','updatedAt','2026-10-29T00:00:00Z','pages',
    (select jsonb_agg(jsonb_build_object('id','page-'||p,'paper','legal','strokes',
     (select jsonb_agg(jsonb_build_object('id','stroke-'||s,'tool','pen','color','#243249','width',2.4,'opacity',1,'points',
      (select jsonb_agg(jsonb_build_object('x',10+mod(i*37,780),'y',20+mod(i*17,1280),'pressure',0.5,'time',i,'tiltX',15,'tiltY',20)) from generate_series(1,450) i))) from generate_series(1,120) s),
     'texts','[]'::jsonb)) from generate_series(1,3) p))))) as vault;
select octet_length(vault::text) as expanded_bytes from performance_fixture;
select set_config('request.jwt.claims','{"sub":"102e4567-e89b-42d3-a456-426614174023","role":"authenticated"}',true);
create temp table performance_results(save_number integer,save_ms double precision);
do $$ declare started timestamptz;revision bigint:=0;payload jsonb;begin
 select vault into payload from performance_fixture;
 for i in 1..3 loop
  payload=jsonb_set(payload,'{benchmarkRevision}',to_jsonb(i));started=clock_timestamp();
  revision=public.save_joenotes_workspace(payload,revision,'102e4567-e89b-42d3-a456-426614174023');
  insert into performance_results values(i,extract(epoch from clock_timestamp()-started)*1000);
 end loop;
end $$;
select * from performance_results;
select revision,pg_column_size(vault) as stored_bytes from public.joenotes_workspaces where user_id='102e4567-e89b-42d3-a456-426614174023';
select count(*) as preceding_versions_preserved from public.joenotes_workspace_history where user_id='102e4567-e89b-42d3-a456-426614174023';
rollback;
