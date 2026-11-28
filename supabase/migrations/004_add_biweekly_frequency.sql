-- Allow 'biweekly' frequency in recurring_expenses
alter table recurring_expenses
  drop constraint if exists recurring_expenses_frequency_check;

alter table recurring_expenses
  add constraint recurring_expenses_frequency_check
  check (frequency in ('weekly', 'biweekly', 'monthly', 'quarterly', 'annual'));
