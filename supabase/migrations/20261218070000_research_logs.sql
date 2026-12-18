-- 연구일지 기록 (2026-12-18 사용자 요청: 상단 메뉴 "연구일지" 탭에 배합 기록이 계속 쌓이게)
-- "배합"을 누를 때마다 한 줄. 본인 계정의 기록만 보고·쓰고·지울 수 있다 (행 단위 보안, RLS).
create table if not exists public.research_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  product_name text not null check (char_length(product_name) <= 100),
  -- 목록 한 줄 요약 칸들 (연구일지_목록과 같은 순서)
  summary jsonb not null,
  -- 상세 내용: 원료별 중량·비율·단가·금액·결과 전부 (엑셀 배합 탭과 같은 내용)
  sheet jsonb not null,
  constraint research_logs_size check (pg_column_size(summary) + pg_column_size(sheet) < 300000)
);

create index if not exists research_logs_user_created on public.research_logs (user_id, created_at desc);

alter table public.research_logs enable row level security;

create policy "본인 기록 보기" on public.research_logs
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "본인 기록 추가" on public.research_logs
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "본인 기록 지우기" on public.research_logs
  for delete to authenticated using ((select auth.uid()) = user_id);