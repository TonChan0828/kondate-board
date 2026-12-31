-- ローカル専用。本番のパスワードは、公開のときに別の値を直接設定する。
alter role kondate_app with login password 'kondate_app_local';
