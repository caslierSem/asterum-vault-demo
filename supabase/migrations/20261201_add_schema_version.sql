/*
# 数据库结构版本探测

只读 RPC：返回当前库结构版本号。版本 2 表示已完成「已发货」订单升级，
并已安装本探测函数。可重复执行。
*/

CREATE OR REPLACE FUNCTION public.get_schema_version()
RETURNS integer
LANGUAGE sql
STABLE
SET search_path TO 'public'
AS $function$
  SELECT 2;
$function$;

REVOKE ALL ON FUNCTION public.get_schema_version() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_schema_version() TO authenticated;
