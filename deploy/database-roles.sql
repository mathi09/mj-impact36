-- Runs once, when the database is made. The sign-in service and the data
-- interface each get a password of their own, so that neither can act as the
-- owner of the database.
\set auth_password `echo "$AUTH_DB_PASSWORD"`
\set rest_password `echo "$REST_DB_PASSWORD"`
alter user supabase_auth_admin with password :'auth_password';
alter user authenticator with password :'rest_password';
