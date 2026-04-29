import React from 'react';
import {
  Archive,
  ArrowUpDown,
  ChevronRight,
  ChevronUp,
  Code,
  Database,
  Download,
  Eye,
  File,
  FileText,
  Filter,
  Folder,
  FolderInput,
  FolderPlus,
  Grid,
  Home,
  Image,
  Info,
  List,
  MoreHorizontal,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';

type ResourceViewMode = 'grid' | 'list';
type ResourceKind =
  | 'folder'
  | 'pdf'
  | 'csv'
  | 'image'
  | 'json'
  | 'md'
  | 'xlsx'
  | 'drawio'
  | 'ts'
  | 'docx'
  | 'log'
  | 'zip'
  | 'py'
  | 'sql'
  | 'txt'
  | 'pbix'
  | 'sketch';

type ResourceItem = {
  id: string;
  name: string;
  kind: ResourceKind;
  typeLabel: string;
  size: string;
  updatedAt: string;
  location: string;
  count?: number;
  thumbnail?: 'dashboard' | 'avatar' | 'charts' | 'map';
};

type ResourceCategory = {
  id: string;
  label: string;
  icon: React.ElementType;
  match: (item: ResourceItem) => boolean;
};

type ResourceAction = {
  id: string;
  label: string;
  icon: React.ElementType;
  tone?: 'default' | 'danger';
};

const categories: ResourceCategory[] = [
  { id: 'all', label: '全部资源', icon: Plus, match: () => true },
  {
    id: 'project',
    label: '项目文件',
    icon: Folder,
    match: (item) => item.location === '/项目文件',
  },
  { id: 'images', label: '图片', icon: Image, match: (item) => item.kind === 'image' },
  {
    id: 'datasets',
    label: '数据集',
    icon: Database,
    match: (item) => item.kind === 'csv' || item.kind === 'xlsx',
  },
  {
    id: 'documents',
    label: '文档',
    icon: FileText,
    match: (item) => ['pdf', 'md', 'docx', 'txt'].includes(item.kind),
  },
  { id: 'trash', label: '回收站', icon: Trash2, match: () => false },
];

const defaultCategory = categories[0] as ResourceCategory;

const resourceActions: ResourceAction[] = [
  { id: 'preview', label: '预览', icon: Eye },
  { id: 'download', label: '下载', icon: Download },
  { id: 'rename', label: '重命名', icon: Pencil },
  { id: 'move', label: '移动到', icon: FolderInput },
  { id: 'delete', label: '删除', icon: Trash2, tone: 'danger' },
];

const resources: ResourceItem[] = [
  {
    id: 'raw-data',
    name: '原始数据',
    kind: 'folder',
    typeLabel: '文件夹',
    size: '-',
    updatedAt: '2024-05-20 14:32',
    location: '/',
    count: 32,
  },
  {
    id: 'analysis-result',
    name: '分析结果',
    kind: 'folder',
    typeLabel: '文件夹',
    size: '-',
    updatedAt: '2024-05-19 10:15',
    location: '/',
    count: 18,
  },
  {
    id: 'assets',
    name: '素材库',
    kind: 'folder',
    typeLabel: '文件夹',
    size: '-',
    updatedAt: '2024-05-18 16:45',
    location: '/',
    count: 45,
  },
  {
    id: 'samples',
    name: '图像样本',
    kind: 'folder',
    typeLabel: '文件夹',
    size: '-',
    updatedAt: '2024-05-18 09:21',
    location: '/',
    count: 28,
  },
  {
    id: 'model-output',
    name: '模型输出',
    kind: 'folder',
    typeLabel: '文件夹',
    size: '-',
    updatedAt: '2024-05-17 21:30',
    location: '/',
    count: 12,
  },
  {
    id: 'temp-files',
    name: '临时文件',
    kind: 'folder',
    typeLabel: '文件夹',
    size: '-',
    updatedAt: '2024-05-17 18:05',
    location: '/',
    count: 6,
  },
  {
    id: 'report',
    name: 'report.pdf',
    kind: 'pdf',
    typeLabel: 'PDF 文档',
    size: '2.34 MB',
    updatedAt: '2024-05-19 09:42',
    location: '/项目文件',
  },
  {
    id: 'sales',
    name: 'sales_2024.csv',
    kind: 'csv',
    typeLabel: 'CSV 文件',
    size: '1.25 MB',
    updatedAt: '2024-05-20 11:08',
    location: '/数据集',
  },
  {
    id: 'dashboard',
    name: 'dashboard.png',
    kind: 'image',
    typeLabel: 'PNG 图片',
    size: '850 KB',
    updatedAt: '2024-05-18 15:30',
    location: '/素材库',
    thumbnail: 'dashboard',
  },
  {
    id: 'config',
    name: 'config.json',
    kind: 'json',
    typeLabel: 'JSON 文件',
    size: '3.21 KB',
    updatedAt: '2024-05-17 18:05',
    location: '/项目文件',
  },
  {
    id: 'avatar',
    name: 'avatar.jpg',
    kind: 'image',
    typeLabel: 'JPG 图片',
    size: '120 KB',
    updatedAt: '2024-05-17 17:20',
    location: '/素材库',
    thumbnail: 'avatar',
  },
  {
    id: 'notes',
    name: 'notes.md',
    kind: 'md',
    typeLabel: 'MD 文档',
    size: '3.15 KB',
    updatedAt: '2024-05-17 16:40',
    location: '/项目文件',
  },
  {
    id: 'experiment',
    name: '实验记录.xlsx',
    kind: 'xlsx',
    typeLabel: 'XLSX 表格',
    size: '4.75 MB',
    updatedAt: '2024-05-16 14:10',
    location: '/数据集',
  },
  {
    id: 'api-doc',
    name: '接口文档.pdf',
    kind: 'pdf',
    typeLabel: 'PDF 文档',
    size: '1.78 MB',
    updatedAt: '2024-05-13 17:40',
    location: '/项目文件',
  },
  {
    id: 'readme',
    name: 'README.md',
    kind: 'md',
    typeLabel: 'MD 文档',
    size: '2.12 KB',
    updatedAt: '2024-05-15 10:30',
    location: '/项目文件',
  },
  {
    id: 'user-portrait',
    name: '用户画像分析.pbix',
    kind: 'pbix',
    typeLabel: 'PBIX 报表',
    size: '2.95 MB',
    updatedAt: '2024-05-13 15:02',
    location: '/分析结果',
  },
  {
    id: 'chart-sample',
    name: '图表样例.png',
    kind: 'image',
    typeLabel: 'PNG 图片',
    size: '512 KB',
    updatedAt: '2024-05-14 14:05',
    location: '/分析结果',
    thumbnail: 'charts',
  },
  {
    id: 'logs',
    name: '日志文件.log',
    kind: 'log',
    typeLabel: 'LOG 文件',
    size: '1.46 MB',
    updatedAt: '2024-05-14 13:22',
    location: '/临时文件',
  },
  {
    id: 'backup',
    name: '备份_20240513.zip',
    kind: 'zip',
    typeLabel: 'ZIP 压缩包',
    size: '12.6 MB',
    updatedAt: '2024-05-13 22:15',
    location: '/临时文件',
  },
  {
    id: 'workflow',
    name: '流程图.drawio',
    kind: 'drawio',
    typeLabel: 'DRAWIO 图表',
    size: '345 KB',
    updatedAt: '2024-05-15 09:18',
    location: '/项目文件',
  },
  {
    id: 'demo-code',
    name: '示例代码.ts',
    kind: 'ts',
    typeLabel: 'TS 文件',
    size: '8.97 KB',
    updatedAt: '2024-05-14 16:03',
    location: '/项目文件',
  },
  {
    id: 'map',
    name: '地理分布.png',
    kind: 'image',
    typeLabel: 'PNG 图片',
    size: '674 KB',
    updatedAt: '2024-05-13 14:30',
    location: '/分析结果',
    thumbnail: 'map',
  },
  {
    id: 'metrics',
    name: '模型评估指标.csv',
    kind: 'csv',
    typeLabel: 'CSV 文件',
    size: '1.02 MB',
    updatedAt: '2024-05-16 11:55',
    location: '/数据集',
  },
  {
    id: 'sql-query',
    name: 'SQL 查询.sql',
    kind: 'sql',
    typeLabel: 'SQL 文件',
    size: '2.13 KB',
    updatedAt: '2024-05-12 17:20',
    location: '/项目文件',
  },
];

export function ResourcePanel() {
  const [viewMode, setViewMode] = React.useState<ResourceViewMode>('grid');
  const [activeCategoryId, setActiveCategoryId] = React.useState('all');
  const [openActionMenuId, setOpenActionMenuId] = React.useState<string | null>(null);
  const [lastActionText, setLastActionText] = React.useState('就绪');
  const activeCategory =
    categories.find((category) => category.id === activeCategoryId) ?? defaultCategory;
  const visibleResources = React.useMemo(
    () => resources.filter((item) => activeCategory.match(item)),
    [activeCategory],
  );

  React.useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpenActionMenuId(null);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const handleViewModeChange = React.useCallback((nextViewMode: ResourceViewMode) => {
    setViewMode(nextViewMode);
    setOpenActionMenuId(null);
    setLastActionText(nextViewMode === 'grid' ? '已切换到网格视图' : '已切换到列表视图');
  }, []);

  const handleAction = React.useCallback((item: ResourceItem, action: ResourceAction) => {
    setOpenActionMenuId(null);
    setLastActionText(`${action.label}：${item.name}`);
  }, []);

  const handleCategoryChange = React.useCallback((category: ResourceCategory) => {
    setActiveCategoryId(category.id);
    setOpenActionMenuId(null);
    setLastActionText(`已切换到${category.label}`);
  }, []);

  return (
    <div
      className="flex h-full min-h-0 flex-col overflow-hidden bg-bg-panel text-[12px] text-text-primary"
      onClick={() => setOpenActionMenuId(null)}
    >
      <style>
        {`
          @keyframes resource-panel-fade {
            from {
              opacity: 0;
              transform: translateY(2px);
            }
            to {
              opacity: 1;
              transform: translateY(0);
            }
          }
        `}
      </style>
      <div className="flex h-11 shrink-0 items-center justify-between gap-2 border-b border-border-ide px-3">
        <div className="flex shrink-0 items-center gap-2">
          <button className="inline-flex h-8 items-center gap-1.5 rounded bg-primary px-3 text-[12px] font-medium text-white shadow-sm hover:bg-primary/90">
            <Upload size={14} />
            上传文件
          </button>
          <button className="inline-flex h-8 items-center gap-1.5 rounded border border-border-ide bg-bg-panel px-3 text-[12px] text-text-primary hover:bg-text-primary/5">
            <FolderPlus size={14} />
            新建文件夹
          </button>
        </div>

        <div className="hidden min-w-[220px] flex-1 items-center justify-center gap-2 text-[12px] text-text-secondary xl:flex">
          <Info size={14} />
          <span>支持拖拽上传文件，单个文件最大 2GB</span>
        </div>

        <div className="flex min-w-0 shrink items-center justify-end gap-2">
          <label className="relative hidden w-[240px] min-w-0 lg:block">
            <Search
              size={14}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-text-secondary"
            />
            <input
              className="h-8 w-full rounded border border-border-ide bg-bg-panel pl-8 pr-3 text-[12px] outline-none placeholder:text-text-secondary/70 focus:border-primary"
              placeholder="搜索文件或文件夹"
            />
          </label>
          <span className="hidden max-w-[160px] truncate text-text-secondary 2xl:inline">
            {lastActionText}
          </span>
          <IconTextButton icon={ArrowUpDown} label="排序" />
          <IconTextButton icon={Filter} label="筛选" />
          <IconTextButton icon={RefreshCw} label="刷新" />
          <div className="flex h-8 overflow-hidden rounded border border-border-ide">
            <ViewToggleButton
              active={viewMode === 'grid'}
              icon={Grid}
              label="网格视图"
              onClick={() => handleViewModeChange('grid')}
            />
            <ViewToggleButton
              active={viewMode === 'list'}
              icon={List}
              label="列表视图"
              onClick={() => handleViewModeChange('list')}
            />
          </div>
        </div>
      </div>

      <div className="flex min-h-0 flex-1">
        <aside className="flex w-[176px] shrink-0 flex-col border-r border-border-ide bg-bg-panel px-2 py-2">
          <div className="mb-1.5 flex items-center justify-between px-1 text-[12px] font-semibold">
            <span>资源目录</span>
            <ChevronUp size={15} className="text-text-secondary" />
          </div>
          <nav className="flex flex-col gap-1">
            {categories.map((category) => {
              const Icon = category.icon;
              const active = category.id === activeCategoryId;
              return (
                <button
                  key={category.id}
                  className={`flex h-8 items-center gap-2 rounded px-2 text-left text-[12px] transition-colors ${
                    active
                      ? 'bg-primary/10 font-medium text-primary'
                      : 'text-text-secondary hover:bg-text-primary/5 hover:text-text-primary'
                  }`}
                  onClick={(event) => {
                    event.stopPropagation();
                    handleCategoryChange(category);
                  }}
                >
                  <Icon size={15} />
                  <span>{category.label}</span>
                </button>
              );
            })}
          </nav>
          <div className="mt-auto px-1 pb-1">
            <div className="mb-1 text-[12px] font-medium">存储使用</div>
            <div className="text-[12px] text-text-primary">2.45 GB / 10.00 GB</div>
            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-text-primary/10">
              <div className="h-full w-[24.5%] rounded-full bg-primary" />
            </div>
          </div>
        </aside>

        <main className="min-w-0 flex-1 overflow-auto bg-bg-canvas px-3 py-2">
          <div
            key={`${activeCategoryId}-${viewMode}`}
            className="h-full min-h-0 animate-[resource-panel-fade_120ms_ease-out]"
          >
            {viewMode === 'grid' ? (
              <ResourceGrid
                items={visibleResources}
                categoryLabel={activeCategory.label}
                openActionMenuId={openActionMenuId}
                onToggleActionMenu={setOpenActionMenuId}
                onAction={handleAction}
              />
            ) : (
              <ResourceList
                items={visibleResources}
                categoryLabel={activeCategory.label}
                openActionMenuId={openActionMenuId}
                onToggleActionMenu={setOpenActionMenuId}
                onAction={handleAction}
              />
            )}
          </div>
        </main>
      </div>
    </div>
  );
}

function ResourceGrid({
  items,
  categoryLabel,
  openActionMenuId,
  onToggleActionMenu,
  onAction,
}: {
  items: ResourceItem[];
  categoryLabel: string;
  openActionMenuId: string | null;
  onToggleActionMenu: (itemId: string | null) => void;
  onAction: (item: ResourceItem, action: ResourceAction) => void;
}) {
  return (
    <div className="flex min-h-full flex-col gap-2">
      <div className="flex h-6 items-center gap-1.5 text-[12px] text-text-secondary">
        <Home size={15} />
        <ChevronRight size={14} />
        <span>{categoryLabel}</span>
        <span className="text-text-secondary/70">{items.length} 项</span>
      </div>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(180px,1fr))] gap-2">
        {items.map((item) => (
          <ResourceCard
            key={item.id}
            item={item}
            menuOpen={openActionMenuId === item.id}
            onToggleActionMenu={onToggleActionMenu}
            onAction={onAction}
          />
        ))}
      </div>
      {items.length === 0 ? <ResourceEmptyState categoryLabel={categoryLabel} /> : null}
    </div>
  );
}

function ResourceList({
  items,
  categoryLabel,
  openActionMenuId,
  onToggleActionMenu,
  onAction,
}: {
  items: ResourceItem[];
  categoryLabel: string;
  openActionMenuId: string | null;
  onToggleActionMenu: (itemId: string | null) => void;
  onAction: (item: ResourceItem, action: ResourceAction) => void;
}) {
  return (
    <div className="flex min-h-full flex-col gap-2">
      <div className="text-[12px] text-text-secondary">
        {categoryLabel}，共 {items.length} 项，已按最近更新排序
      </div>
      <div className="min-w-[820px] rounded border border-border-ide bg-bg-panel">
        <div className="grid h-9 grid-cols-[minmax(260px,1.6fr)_minmax(120px,0.8fr)_minmax(100px,0.6fr)_minmax(150px,0.9fr)_minmax(160px,1fr)_44px] items-center border-b border-border-ide px-3 text-[12px] font-medium text-text-secondary">
          <div className="flex items-center gap-1">
            名称
            <ArrowUpDown size={13} />
          </div>
          <div>类型</div>
          <div>大小</div>
          <div>更新时间</div>
          <div>位置 / 标签</div>
          <div />
        </div>
        {items.slice(0, 16).map((item) => (
          <div
            key={item.id}
            className={`relative grid h-8 grid-cols-[minmax(260px,1.6fr)_minmax(120px,0.8fr)_minmax(100px,0.6fr)_minmax(150px,0.9fr)_minmax(160px,1fr)_44px] items-center border-b border-border-ide/80 px-3 text-[12px] last:border-b-0 hover:bg-text-primary/[0.03] ${
              openActionMenuId === item.id ? 'bg-primary/5' : ''
            }`}
          >
            <div className="flex min-w-0 items-center gap-3">
              <ResourceIcon item={item} compact />
              <span className="truncate font-medium text-text-primary">{item.name}</span>
            </div>
            <div className="truncate text-text-secondary">{item.typeLabel}</div>
            <div className="truncate text-text-secondary">{item.size}</div>
            <div className="truncate text-text-secondary">{item.updatedAt}</div>
            <div className="truncate text-text-secondary">{item.location}</div>
            <button
              className={`ml-auto inline-flex h-7 w-7 items-center justify-center rounded text-text-secondary hover:bg-text-primary/5 hover:text-text-primary ${
                openActionMenuId === item.id ? 'bg-primary/10 text-primary' : ''
              }`}
              aria-expanded={openActionMenuId === item.id}
              aria-label={`${item.name} 更多操作`}
              title="更多操作"
              onClick={(event) => {
                event.stopPropagation();
                onToggleActionMenu(openActionMenuId === item.id ? null : item.id);
              }}
            >
              <MoreHorizontal size={16} />
            </button>
            {openActionMenuId === item.id ? (
              <ResourceActionMenu item={item} onAction={onAction} align="right" />
            ) : null}
          </div>
        ))}
      </div>
      {items.length === 0 ? <ResourceEmptyState categoryLabel={categoryLabel} /> : null}
    </div>
  );
}

function ResourceEmptyState({ categoryLabel }: { categoryLabel: string }) {
  return (
    <div className="flex min-h-[120px] flex-col items-center justify-center rounded border border-dashed border-border-ide bg-bg-panel/70 text-[12px] text-text-secondary">
      <Trash2 size={20} className="mb-2 text-text-secondary/70" />
      <div>{categoryLabel}暂无资源</div>
    </div>
  );
}

function ResourceCard({
  item,
  menuOpen,
  onToggleActionMenu,
  onAction,
}: {
  item: ResourceItem;
  menuOpen: boolean;
  onToggleActionMenu: (itemId: string | null) => void;
  onAction: (item: ResourceItem, action: ResourceAction) => void;
}) {
  return (
    <div
      className={`group relative flex h-[64px] min-w-0 items-center gap-2 rounded border bg-bg-panel px-2.5 py-2 shadow-sm transition-colors hover:border-primary/30 ${
        menuOpen ? 'border-primary/50 ring-1 ring-primary/20' : 'border-border-ide'
      }`}
    >
      <ResourceIcon item={item} />
      <div className="min-w-0 flex-1">
        <div className="truncate text-[12px] font-semibold leading-4 text-text-primary">
          {item.name}
        </div>
        <div className="mt-0.5 truncate text-[12px] leading-4 text-text-secondary">
          {item.kind === 'folder' ? `${item.count ?? 0} 项` : item.size}
        </div>
        <div className="whitespace-nowrap text-[12px] leading-4 text-text-secondary">
          {item.updatedAt}
        </div>
      </div>
      <button
        className={`absolute right-1.5 top-1.5 inline-flex h-5 w-5 items-center justify-center rounded transition-opacity hover:bg-text-primary/5 hover:text-text-primary group-hover:opacity-100 ${
          menuOpen ? 'bg-primary/10 text-primary opacity-100' : 'text-text-secondary opacity-0'
        }`}
        aria-label={`${item.name} 更多操作`}
        aria-expanded={menuOpen}
        title="更多操作"
        onClick={(event) => {
          event.stopPropagation();
          onToggleActionMenu(menuOpen ? null : item.id);
        }}
      >
        <MoreHorizontal size={14} />
      </button>
      {menuOpen ? <ResourceActionMenu item={item} onAction={onAction} align="right" /> : null}
    </div>
  );
}

function ResourceActionMenu({
  item,
  onAction,
  align,
}: {
  item: ResourceItem;
  onAction: (item: ResourceItem, action: ResourceAction) => void;
  align: 'right';
}) {
  return (
    <div
      className={`absolute ${align === 'right' ? 'right-1.5' : 'left-1.5'} top-7 z-50 w-[108px] rounded border border-border-ide bg-bg-panel py-1 text-[12px] shadow-lg`}
      role="menu"
      onClick={(event) => event.stopPropagation()}
    >
      {resourceActions.map((action) => {
        const Icon = action.icon;
        const danger = action.tone === 'danger';
        return (
          <button
            key={action.id}
            className={`flex h-7 w-full items-center gap-2 px-2 text-left transition-colors ${
              danger
                ? 'text-red-500 hover:bg-red-500/10'
                : 'text-text-primary hover:bg-text-primary/5'
            }`}
            role="menuitem"
            onClick={() => onAction(item, action)}
          >
            <Icon size={14} />
            <span>{action.label}</span>
          </button>
        );
      })}
    </div>
  );
}

function ResourceIcon({ item, compact = false }: { item: ResourceItem; compact?: boolean }) {
  if (item.thumbnail) {
    return <ResourceThumbnail type={item.thumbnail} compact={compact} />;
  }

  if (item.kind === 'folder') {
    return (
      <div
        className={`flex shrink-0 items-center justify-center text-[#f5b42e] ${
          compact ? 'h-6 w-6' : 'h-11 w-11'
        }`}
      >
        <Folder size={compact ? 22 : 30} fill="currentColor" strokeWidth={1.3} />
      </div>
    );
  }

  const style = getFileIconStyle(item.kind);
  const Icon = style.icon;
  return (
    <div
      className={`relative flex shrink-0 items-center justify-center rounded border bg-bg-panel ${style.color} ${
        compact ? 'h-7 w-7' : 'h-9 w-9'
      }`}
    >
      <Icon size={compact ? 16 : 24} strokeWidth={1.7} />
      {!compact ? (
        <span className="absolute bottom-0 rounded-sm bg-bg-panel px-0.5 text-[8px] font-semibold leading-3">
          {style.badge}
        </span>
      ) : null}
    </div>
  );
}

function ResourceThumbnail({
  type,
  compact,
}: {
  type: NonNullable<ResourceItem['thumbnail']>;
  compact: boolean;
}) {
  const sizeClass = compact ? 'h-7 w-9' : 'h-11 w-14';

  if (type === 'avatar') {
    return (
      <div
        className={`${sizeClass} shrink-0 overflow-hidden rounded bg-gradient-to-b from-sky-100 to-rose-100`}
      >
        <div className="mx-auto mt-1 h-4 w-4 rounded-full bg-[#d8a28b]" />
        <div className="mx-auto mt-0.5 h-5 w-7 rounded-t-full bg-[#1f2937]" />
      </div>
    );
  }

  if (type === 'dashboard') {
    return (
      <div
        className={`${sizeClass} grid shrink-0 grid-cols-3 gap-0.5 rounded bg-[#0d3557] p-1 shadow-inner`}
      >
        <span className="rounded bg-cyan-400/70" />
        <span className="rounded bg-blue-300/50" />
        <span className="rounded bg-slate-900" />
        <span className="col-span-2 rounded bg-blue-500/60" />
        <span className="rounded bg-cyan-200/70" />
      </div>
    );
  }

  if (type === 'charts') {
    return (
      <div className={`${sizeClass} flex shrink-0 items-end gap-1 rounded bg-sky-50 p-1.5`}>
        <span className="h-3 w-1.5 rounded-sm bg-blue-500" />
        <span className="h-5 w-1.5 rounded-sm bg-emerald-500" />
        <span className="h-4 w-1.5 rounded-sm bg-amber-400" />
        <span className="h-6 w-1.5 rounded-sm bg-rose-400" />
      </div>
    );
  }

  return (
    <div className={`${sizeClass} shrink-0 overflow-hidden rounded bg-blue-50`}>
      <div className="h-full w-full bg-[radial-gradient(circle_at_30%_35%,#93c5fd_0_10%,transparent_11%),radial-gradient(circle_at_70%_55%,#60a5fa_0_12%,transparent_13%),linear-gradient(135deg,#dbeafe,#ecfeff)]" />
    </div>
  );
}

function getFileIconStyle(kind: ResourceKind): {
  icon: React.ElementType;
  color: string;
  badge: string;
} {
  switch (kind) {
    case 'pdf':
      return { icon: FileText, color: 'border-red-400 text-red-500', badge: 'PDF' };
    case 'csv':
      return { icon: Database, color: 'border-emerald-500 text-emerald-600', badge: 'CSV' };
    case 'xlsx':
      return { icon: Database, color: 'border-emerald-500 text-emerald-600', badge: 'XLSX' };
    case 'json':
      return { icon: Code, color: 'border-violet-500 text-violet-600', badge: 'JSON' };
    case 'md':
      return { icon: FileText, color: 'border-slate-400 text-slate-500', badge: 'MD' };
    case 'drawio':
      return { icon: Code, color: 'border-orange-500 text-orange-600', badge: 'DRAW' };
    case 'ts':
      return { icon: Code, color: 'border-blue-500 text-blue-600', badge: 'TS' };
    case 'docx':
      return { icon: FileText, color: 'border-blue-500 text-blue-600', badge: 'DOCX' };
    case 'log':
      return { icon: File, color: 'border-slate-400 text-slate-500', badge: 'LOG' };
    case 'zip':
      return { icon: Archive, color: 'border-amber-500 text-amber-600', badge: 'ZIP' };
    case 'py':
      return { icon: Code, color: 'border-blue-500 text-blue-600', badge: 'PY' };
    case 'sql':
      return { icon: Database, color: 'border-violet-500 text-violet-600', badge: 'SQL' };
    case 'txt':
      return { icon: FileText, color: 'border-slate-400 text-slate-500', badge: 'TXT' };
    case 'pbix':
      return { icon: FileText, color: 'border-amber-500 text-amber-600', badge: 'PBIX' };
    case 'sketch':
      return { icon: File, color: 'border-yellow-500 text-yellow-500', badge: 'SK' };
    default:
      return { icon: File, color: 'border-border-ide text-text-secondary', badge: 'FILE' };
  }
}

function IconTextButton({ icon: Icon, label }: { icon: React.ElementType; label: string }) {
  return (
    <button className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded border border-border-ide bg-bg-panel px-2.5 text-[12px] text-text-primary hover:bg-text-primary/5">
      <Icon size={14} />
      <span className="hidden sm:inline">{label}</span>
    </button>
  );
}

function ViewToggleButton({
  active,
  icon: Icon,
  label,
  onClick,
}: {
  active: boolean;
  icon: React.ElementType;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      aria-label={label}
      title={label}
      onClick={onClick}
      className={`inline-flex h-full w-9 items-center justify-center transition-colors ${
        active ? 'bg-primary text-white' : 'bg-bg-panel text-text-secondary hover:text-text-primary'
      }`}
    >
      <Icon size={14} />
    </button>
  );
}
