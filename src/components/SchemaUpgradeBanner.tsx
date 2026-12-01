import { AlertTriangle, ExternalLink, Loader2, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { secondaryButtonClass } from '@/lib/formStyles';
import {
  REQUIRED_SCHEMA_VERSION,
  fetchSchemaVersion,
  listMissingMigrations,
  migrationBlobUrl,
} from '@/lib/schemaVersion';

/**
 * 管理员专用：数据库结构落后于前端时，在页面顶部列出缺失的增量 SQL。
 * 版本达标或检测中不占位。
 */
export default function SchemaUpgradeBanner() {
  const [missing, setMissing] = useState<string[] | null>(null);
  const [checking, setChecking] = useState(false);

  const detect = useCallback(async () => {
    setChecking(true);
    try {
      const current = await fetchSchemaVersion();
      setMissing(listMissingMigrations(current));
    } finally {
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    void detect();
  }, [detect]);

  if (missing === null || missing.length === 0) return null;

  return (
    <div
      className="mb-6 rounded-xl border border-amber-300 bg-amber-50 px-4 py-4 text-amber-950 shadow-sm sm:px-5"
      role="alert"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 flex-1">
          <h2 className="flex items-center gap-2 text-base font-semibold text-amber-900">
            <AlertTriangle className="h-5 w-5 shrink-0" aria-hidden />
            数据库结构落后于当前前端
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-amber-800">
            前端要求结构版本 {REQUIRED_SCHEMA_VERSION}，当前库尚未完成下列增量迁移。请打开
            Supabase SQL Editor，按顺序粘贴并执行对应文件全文（脚本可重复执行）。漏跑会导致订单等新功能报错。
          </p>
          <ul className="mt-3 space-y-2">
            {missing.map((path) => (
              <li key={path}>
                <a
                  href={migrationBlobUrl(path)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-11 max-w-full items-center gap-1.5 break-all rounded-lg text-sm font-medium text-amber-900 underline decoration-amber-400 underline-offset-2 hover:text-amber-700"
                >
                  <span>{path}</span>
                  <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden />
                  <span className="sr-only">在新标签页查看</span>
                </a>
              </li>
            ))}
          </ul>
        </div>
        <button
          type="button"
          onClick={() => void detect()}
          disabled={checking}
          className={`${secondaryButtonClass} min-h-11 shrink-0 border-amber-200 bg-white px-4 text-amber-900 hover:bg-amber-100`}
        >
          {checking ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
          ) : (
            <RefreshCw className="h-4 w-4" aria-hidden />
          )}
          重新检测
        </button>
      </div>
    </div>
  );
}
