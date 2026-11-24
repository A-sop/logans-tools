-- A bare priority used to mean urgency (1 needs-me, 2 ordinary, 3 colder).
-- The open board now reads the integer as a 1959 band. NULL is "No priority".
-- DEFAULT 3 would keep filing new rows under Financial cans.

ALTER TABLE tasks ALTER COLUMN priority DROP NOT NULL;
ALTER TABLE tasks ALTER COLUMN priority DROP DEFAULT;
