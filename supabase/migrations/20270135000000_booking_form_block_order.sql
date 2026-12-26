begin;

-- A booking form is built as an ordered list of blocks (standard fields and
-- custom questions interleaved), the way a form builder arranges them. The
-- flags say which standard blocks exist; this says the order they are asked
-- in. Empty reads in the classic order.
alter table weave.booking_forms
  add column if not exists block_order jsonb not null default '[]'::jsonb
    check (jsonb_typeof(block_order) = 'array');

notify pgrst, 'reload schema';
commit;
