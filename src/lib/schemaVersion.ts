import { supabase } from '@/lib/supabase';

/** 前端要求的最低数据库结构版本，必须与 get_schema_version() 返回值同步递增。 */
export const REQUIRED_SCHEMA_VERSION = 2;

/** 上游仓库中迁移文件的 blob 根路径（不含末尾斜杠）。 */
export const UPSTREAM_BLOB_BASE = 'https://github.com/caslierSem/asterum-vault-demo/blob/main';

/**
 * 版本号 → 该版本对应的增量迁移文件（相对仓库根路径）。
 * 落后版本会展示所有 version > 当前库版本 的路径。
 */
export const SCHEMA_MIGRATIONS: Record<number, string[]> = {
  2: [
    'supabase/migrations/20261201_add_shipped_order_status.sql',
    'supabase/migrations/20261201_add_schema_version.sql',
  ],
};

/** 读取当前库结构版本；函数不存在或调用失败视为 0（老库）。 */
export async function fetchSchemaVersion(): Promise<number> {
  const { data, error } = await supabase.rpc('get_schema_version');
  if (error || typeof data !== 'number') return 0;
  return data;
}

/** 列出当前库尚未执行的迁移文件路径（按版本号升序，同版本保持登记顺序）。 */
export function listMissingMigrations(currentVersion: number): string[] {
  return Object.keys(SCHEMA_MIGRATIONS)
    .map(Number)
    .filter((version) => version > currentVersion)
    .sort((a, b) => a - b)
    .flatMap((version) => SCHEMA_MIGRATIONS[version] ?? []);
}

/** 生成上游仓库中某迁移文件的查看链接。 */
export function migrationBlobUrl(relativePath: string): string {
  return `${UPSTREAM_BLOB_BASE}/${relativePath}`;
}
