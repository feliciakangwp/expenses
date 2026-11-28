-- Add optional end_date to recurring_expenses
-- Null means the schedule runs indefinitely until manually stopped
alter table recurring_expenses
  add column if not exists end_date date;
