-- 関数は、作った時点で全員に実行が許される。この既定はスキーマを指定した取り消しでは消えないため、
-- 最初の移行ファイルの指定だけでは、許可を書き忘れた関数を Data API から実行できてしまう。
alter default privileges revoke execute on functions from public;
