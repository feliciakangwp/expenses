-- Add split_amount to transactions for tracking shared expenses
-- split_amount (nullable, cents): the user's personal portion of a split expense
-- When null, full amount is the user's spend. When set, split_amount is the personal spend.
alter table transactions add column if not exists split_amount integer null;
