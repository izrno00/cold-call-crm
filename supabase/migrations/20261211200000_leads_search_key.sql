-- M3 task 1: leads.search_key (DB.md §2.5), the column behind the lead search.
-- company + owner_name, lower-cased with accented letters folded to plain
-- ones, then the digits of phone and phone_normalized.
--
-- The two translate() strings are duplicated in lib/search.ts (FOLD_FROM,
-- FOLD_TO), which folds the search text the same way. Change both together:
-- lib/search.test.ts fails if they differ.
--
-- Generated, so nobody can write it, and authenticated gets no insert/update
-- grant on it (leads has column-level grants). The table-level select grant
-- already covers it. No index: every query is limited to one owner's leads.

alter table public.leads
  add column search_key text not null generated always as (
    translate(
      lower(company || ' ' || coalesce(owner_name, '')),
      'čćçċđďšśşșžźżàáâãäåāăąèéêëēėęěìíîïīįıłľĺñńňòóôõöøōőŕřßťţțùúûüūůűųýÿ',
      'ccccddsssszzzaaaaaaaaaeeeeeeeeiiiiiiilllnnnoooooooorrstttuuuuuuuuyy'
    )
    || ' ' || regexp_replace(coalesce(phone, ''), '[^0-9]', '', 'g')
    || ' ' || regexp_replace(coalesce(phone_normalized, ''), '[^0-9]', '', 'g')
  ) stored;

comment on column public.leads.search_key is 'Generated: folded company + owner_name, then phone digits. Same letter map as lib/search.ts.';
