import { useEffect, useId, useRef, useState } from 'react';
import { Search, X } from 'lucide-react';
import { searchShellClass, searchInputClass, dropdownMenuClass, dropdownItemClass } from '@/lib/formStyles';
import { matchesSearchQuery } from '@/lib/cardFilters';
import CardThumbnail from '@/components/CardThumbnail';

export interface PickerOption {
  id: string;
  name: string;
  meta: string;
  /** 右侧数量文案左侧的小圆点颜色，缺红、多蓝、已凑齐绿 */
  metaDotClass?: string;
  disabled: boolean;
  imageUrl: string | null;
  tags: string[];
  price: number;
}

interface CardPickerProps {
  label: string;
  options: PickerOption[];
  value: string | null;
  onChange: (cardId: string | null) => void;
}

const MAX_VISIBLE_OPTIONS = 50;
/** 与顶栏 pt-20 对齐，滚动后搜索框停在固定顶栏下方 */
const HEADER_OFFSET = 80;
const MENU_GAP = 8;
const MENU_MAX = 256;
/** 下方剩余高度低于这个值时，改为向上展开 */
const MENU_MIN_DOWN = 160;

interface MenuPlacement {
  flipUp: boolean;
  maxHeight: number;
}

function isCompactScreen(): boolean {
  return window.matchMedia('(max-width: 640px)').matches;
}

/** 按当前可视区域（含键盘弹出后变矮的视口）决定下拉方向和最大高度 */
function measureMenu(shell: HTMLElement): MenuPlacement {
  const viewport = window.visualViewport;
  const viewTop = viewport?.offsetTop ?? 0;
  const viewBottom = viewport ? viewport.offsetTop + viewport.height : window.innerHeight;
  const rect = shell.getBoundingClientRect();
  const spaceBelow = viewBottom - rect.bottom - MENU_GAP;
  const spaceAbove = rect.top - viewTop - HEADER_OFFSET - MENU_GAP;
  const flipUp = spaceBelow < MENU_MIN_DOWN && spaceAbove > spaceBelow;
  const available = Math.max(120, flipUp ? spaceAbove : spaceBelow);
  return { flipUp, maxHeight: Math.min(MENU_MAX, available) };
}

export default function CardPicker({ label, options, value, onChange }: CardPickerProps) {
  const pickerToken = useId();
  const shellRef = useRef<HTMLDivElement>(null);
  const alignCleanupRef = useRef<(() => void) | null>(null);
  const blurTimerRef = useRef<number | null>(null);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [menuPlacement, setMenuPlacement] = useState<MenuPlacement>({ flipUp: false, maxHeight: MENU_MAX });
  const selected = options.find((option) => option.id === value) ?? null;

  // 下拉打开期间跟随滚动和键盘高度，避免列表仍按旧视口计算
  useEffect(() => {
    if (!open) return;
    if (shellRef.current) setMenuPlacement(measureMenu(shellRef.current));
    const viewport = window.visualViewport;
    const onMove = () => {
      if (shellRef.current) setMenuPlacement(measureMenu(shellRef.current));
    };
    viewport?.addEventListener('resize', onMove);
    viewport?.addEventListener('scroll', onMove);
    window.addEventListener('scroll', onMove, true);
    return () => {
      viewport?.removeEventListener('resize', onMove);
      viewport?.removeEventListener('scroll', onMove);
      window.removeEventListener('scroll', onMove, true);
    };
  }, [open]);

  // 选中物品后搜索框会卸掉，这里补一次收起，避免手机底部空白留着
  useEffect(() => {
    if (!value) return;
    setOpen(false);
    alignCleanupRef.current?.();
    alignCleanupRef.current = null;
    if (document.body.dataset.activeCardPicker === pickerToken) {
      delete document.body.dataset.activeCardPicker;
      document.body.style.paddingBottom = '';
    }
  }, [value, pickerToken]);

  useEffect(() => () => {
    if (blurTimerRef.current !== null) window.clearTimeout(blurTimerRef.current);
    alignCleanupRef.current?.();
    if (document.body.dataset.activeCardPicker === pickerToken) {
      delete document.body.dataset.activeCardPicker;
      document.body.style.paddingBottom = '';
    }
  }, [pickerToken]);

  // 已选中状态
  if (selected) {
    return (
      <div className="flex min-w-0 flex-1 items-center gap-3 rounded-xl border border-teal-200/60 bg-teal-50/50 px-3 py-2 shadow-sm backdrop-blur-sm">
        <CardThumbnail imageUrl={selected.imageUrl} name={selected.name} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-slate-900">{selected.name}</p>
          <p className="truncate text-xs text-emerald-600">
            {selected.tags.map((tag) => `#${tag}`).join(' ')}
          </p>
        </div>
        <button
          type="button"
          onClick={() => onChange(null)}
          aria-label={`更换${label}`}
          className="shrink-0 rounded-md p-1 text-slate-400 transition hover:bg-white hover:text-slate-700"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    );
  }

  // 复用公共搜索匹配函数
  const filtered = options.filter((option) =>
    matchesSearchQuery(option.name, option.tags, query),
  );

  const visibleOptions = filtered.slice(0, MAX_VISIBLE_OPTIONS);
  const hasMore = filtered.length > MAX_VISIBLE_OPTIONS;

  /** 手机键盘会挡住靠下的搜索框。先垫高页面，再把搜索框滚到顶栏下方 */
  const revealSearchAboveKeyboard = () => {
    const shell = shellRef.current;
    if (!shell || !isCompactScreen()) return;
    document.body.dataset.activeCardPicker = pickerToken;
    document.body.style.paddingBottom = '45vh';
    const align = () => {
      const el = shellRef.current;
      if (!el || document.body.dataset.activeCardPicker !== pickerToken) return;
      el.scrollIntoView({ block: 'start', behavior: 'auto' });
      setMenuPlacement(measureMenu(el));
    };
    alignCleanupRef.current?.();
    const timer = window.setTimeout(align, 300);
    const viewport = window.visualViewport;
    viewport?.addEventListener('resize', align);
    alignCleanupRef.current = () => {
      window.clearTimeout(timer);
      viewport?.removeEventListener('resize', align);
    };
    requestAnimationFrame(align);
  };

  const releaseSearchPadding = () => {
    alignCleanupRef.current?.();
    alignCleanupRef.current = null;
    if (document.body.dataset.activeCardPicker !== pickerToken) return;
    delete document.body.dataset.activeCardPicker;
    document.body.style.paddingBottom = '';
  };

  return (
    <div ref={shellRef} className="relative min-w-0 flex-1 scroll-mt-20">
      {/* 复用搜索外壳与输入框 */}
      <div className={`${searchShellClass} flex h-[2.75rem] w-full items-center px-3`}>
        <Search className="h-4 w-4 shrink-0 text-slate-400" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onFocus={() => {
            if (blurTimerRef.current !== null) {
              window.clearTimeout(blurTimerRef.current);
              blurTimerRef.current = null;
            }
            setOpen(true);
            revealSearchAboveKeyboard();
          }}
          onBlur={() => {
            // 延迟关闭，方便点选下拉项；如果焦点还在搜索框里则保持打开
            blurTimerRef.current = window.setTimeout(() => {
              blurTimerRef.current = null;
              if (shellRef.current?.contains(document.activeElement)) return;
              setOpen(false);
              releaseSearchPadding();
            }, 200);
          }}
          placeholder="搜索物品或主题…"
          aria-label={label}
          className={`${searchInputClass} ml-2`}
        />
      </div>

      {open && (
        <ul
          className={`${dropdownMenuClass} ${menuPlacement.flipUp ? 'bottom-full mb-2 !mt-0' : ''}`}
          style={{ maxHeight: menuPlacement.maxHeight }}
        >
          {visibleOptions.length === 0 ? (
            <li className="px-4 py-3 text-center text-sm text-slate-400">没有匹配的物品</li>
          ) : (
            <>
              {visibleOptions.map((option) => (
                <li key={option.id}>
                  <button
                    type="button"
                    disabled={option.disabled}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      if (option.disabled) return;
                      onChange(option.id);
                      setQuery('');
                      setOpen(false);
                    }}
                    className={`${dropdownItemClass} flex items-center gap-3 ${
                      option.disabled ? 'opacity-50' : ''
                    }`}
                  >
                    {/* 左侧缩略图 */}
                    <CardThumbnail imageUrl={option.imageUrl} name={option.name} />

                    {/* 右侧文字信息：上下两行 */}
                    <div className="flex min-w-0 flex-1 flex-col gap-1 text-left">
                      {/* 第一行：卡名 + 库存 */}
                      <div className="flex w-full items-center justify-between gap-3">
                        <span className="truncate text-sm font-medium text-slate-800">
                          {option.name}
                        </span>
                        <span className="inline-flex shrink-0 items-center gap-1.5 text-xs font-medium text-slate-500">
                          {option.metaDotClass && (
                            <span
                              aria-hidden
                              className={`h-1.5 w-1.5 shrink-0 rounded-full ${option.metaDotClass}`}
                            />
                          )}
                          {option.meta}
                        </span>
                      </div>

                      {/* 第二行：绿色的小字 Tag */}
                      {option.tags.length > 0 && (
                        <div className="flex items-center gap-1.5 truncate text-[11px] font-medium text-emerald-600">
                          {option.tags.map((tag) => (
                            <span key={tag} className="truncate">
                              <span className="mr-0.5 text-emerald-500/50">#</span>
                              {tag}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </button>
                </li>
              ))}

              {hasMore && (
                <li className="border-t border-slate-100 px-4 py-2.5 text-center text-xs text-slate-400">
                  仅展示前 {MAX_VISIBLE_OPTIONS} 项（共 {filtered.length} 项），请输入关键词进一步筛选
                </li>
              )}
            </>
          )}
        </ul>
      )}
    </div>
  );
}