-- 0030: arrival reminders sit ON the arrival date, titled "<name> — arrival".
--
-- They used to fire a day early titled "<name> arrives tomorrow" — a title
-- that's only true for one day of the weeks it sits in the list. The code
-- (regenerateCaseReminders) now generates the new form; this rewrites the
-- existing open rows so they don't wait for a case save to self-heal.
-- due_at moves +1 day because the old rows were stored at arrival − 1.
--
-- ⚠️ Apply by hand (npx supabase db push --linked), like every migration.

update reminders
set title = left(title, length(title) - length(' arrives tomorrow')) || ' — arrival',
    due_at = due_at + interval '1 day'
where type = 'arrival'
  and done_at is null
  and title like '% arrives tomorrow';
