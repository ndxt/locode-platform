import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import { flushSync } from 'react-dom';
import {
  Alert,
  Button,
  Descriptions,
  Empty,
  Input,
  Modal,
  Radio,
  Segmented,
  Select,
  Spin,
  Tooltip,
  type InputRef,
} from 'antd';
import {
  ArrowLeft,
  ArrowRight,
  Ban,
  Check,
  CheckCircle2,
  Download,
  ExternalLink,
  FileText,
  FolderInput,
  Info,
  LayoutGrid,
  List,
  Loader2,
  Maximize2,
  RefreshCw,
  RotateCcw,
  Search,
  Settings,
  Shield,
  ShieldCheck,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { useCurrentLocale } from '@shenbi/i18n/core';
import type { BackendRequest, ChatFocusTarget } from '@shenbi/im/types';
import {
  saveTemplateImportHandoff,
  TemplatePerson,
  templateText as text,
  type ApplicationTemplateView,
} from '@shenbi/editor-plugin-app-settings/template-center';
import { buildDocumentPortalLinks, buildPlatformPageUrl } from '../../documents/site-path';
import { listLocodeUserTenants, type LocodeTenantOption } from './locode/application';
import { getAccessToken, LocodeApiClient, resolveLocodeApiPrefix } from './locode/client';
import { PortalArtwork } from './PortalArtwork';
import { TemplateCenterShell } from './TemplateCenterShell';
import { readPortalAppearance } from '../../documents/src/portal-appearance';
import type { DocumentUser } from '../../documents/src/portal-session';

const ConnectionProvider = lazy(() =>
  import('@shenbi/im/connection').then(({ ConnectionProvider }) => ({
    default: ConnectionProvider,
  })),
);
const ChatWindow = lazy(() =>
  import('@shenbi/im/runtime-chat').then(({ ChatWindow }) => ({ default: ChatWindow })),
);
const VditorPreview = lazy(() =>
  import('@shenbi/vditor-tools').then(({ VditorPreview }) => ({ default: VditorPreview })),
);

const TEMPLATE_API = '/app/template';
const README = 'readme.md';
const CARD_BATCH_SIZE = 12;
const LIST_BATCH_SIZE = 10;
const api = new LocodeApiClient(resolveLocodeApiPrefix(), 'throw');
const backendRequest: BackendRequest = (path, options) => api.request(path, options);
const fileUrlResolver = (fileId: string) =>
  `${resolveLocodeApiPrefix()}/file/download/file/${encodeURIComponent(fileId)}`;
const templatePath = (templateId: string) => `${TEMPLATE_API}/${encodeURIComponent(templateId)}`;
const templateUrl = (templateId: string) =>
  `${resolveLocodeApiPrefix()}${templatePath(templateId)}`;

interface TemplateAccess {
  authenticated: boolean;
  manage: boolean;
  userCode?: string;
}

interface ImportTarget {
  applicationId: string;
  applicationName: string;
}

type CardAction = 'sync' | 'download';
type CardOperation = { action?: CardAction };
type TemplateSelection = { templateId: string; view: 'details' | 'review' };

function templateSelectionFromUrl(): TemplateSelection | undefined {
  const params = new URLSearchParams(window.location.search);
  const templateId = params.get('templateId');
  return templateId
    ? { templateId, view: params.get('view') === 'review' ? 'review' : 'details' }
    : undefined;
}

function templateNavigationUrl(selection?: TemplateSelection) {
  const url = new URL(window.location.href);
  url.searchParams.delete('templateId');
  url.searchParams.delete('view');
  if (selection) {
    url.searchParams.set('templateId', selection.templateId);
    if (selection.view === 'review') url.searchParams.set('view', 'review');
  }
  return url;
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : text('failed');
}

interface ViewTransitionLike {
  finished: Promise<void>;
}

type DocumentWithViewTransition = Document & {
  startViewTransition?: (callback: () => void) => ViewTransitionLike;
};

function supportsViewTransition() {
  const doc = document as DocumentWithViewTransition;
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: no-preference)').matches &&
    typeof doc.startViewTransition === 'function'
  );
}

function runWithTransition(update: () => void) {
  if (supportsViewTransition()) {
    (document as DocumentWithViewTransition).startViewTransition!(update);
  } else {
    update();
  }
}

function setHeroTransitionNames(
  cover: HTMLElement | null | undefined,
  title: HTMLElement | null | undefined,
  active: boolean,
) {
  if (cover) cover.style.viewTransitionName = active ? 'template-hero-cover' : '';
  if (title) title.style.viewTransitionName = active ? 'template-hero-title' : '';
}

function findCatalogHeroNodes(templateId: string) {
  const escaped =
    typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
      ? CSS.escape(templateId)
      : templateId.replace(/"/g, '\\"');
  const record = document.querySelector<HTMLElement>(
    `.template-record[data-template-id="${escaped}"]`,
  );
  if (!record) return { record: null, cover: null, title: null };
  return {
    record,
    cover: record.querySelector<HTMLElement>('.portal-art'),
    title: record.querySelector<HTMLElement>('h3 button'),
  };
}

function findDetailHeroNodes() {
  const detail = document.querySelector<HTMLElement>('.template-detail');
  return {
    cover: detail?.querySelector<HTMLElement>('.template-detail__cover') ?? null,
    title: detail?.querySelector<HTMLElement>('.template-detail__title') ?? null,
  };
}

function canSyncTemplate(row: ApplicationTemplateView) {
  return row.templateStatus === 'A' || row.templateStatus === 'T';
}

function getTemplateMarkdownLink(href: string, directory: string, infoRoot: string) {
  try {
    if (href.startsWith('#')) return;
    const url = new URL(href, directory);
    const root = new URL(infoRoot);
    if (url.origin !== root.origin || !url.pathname.startsWith(root.pathname)) return;
    const path = url.pathname.slice(root.pathname.length);
    if (!/\.(md|markdown)$/i.test(path)) return;
    return { path, hash: url.hash };
  } catch {
    return undefined;
  }
}

function TemplateCover({ row }: { row: ApplicationTemplateView }) {
  return (
    <PortalArtwork
      name={row.templateName}
      tags={row.templateTags}
      cover
      src={row.pictureFileId ? `${templateUrl(row.templateId)}/image` : undefined}
    />
  );
}

function TypeBadge({ row }: { row: ApplicationTemplateView }) {
  return (
    <span className={`template-badge type-${row.templateType}`}>
      {text(row.templateType === 'T' ? 'official' : 'unofficial')}
    </span>
  );
}

function StatusBadge({ row }: { row: ApplicationTemplateView }) {
  return (
    <span className={`template-badge status-${row.templateStatus}`}>
      {text(`states.${row.templateStatus}`)}
    </span>
  );
}

function MissingReadme({ showHint = false }: { showHint?: boolean }) {
  return (
    <div className="template-empty-readme">
      <FileText aria-hidden="true" size={24} />
      <div>
        <strong>{text('readmeUnavailable')}</strong>
        {showHint && <p>{text('missingReadmeHint')}</p>}
      </div>
    </div>
  );
}

function TemplateCardSkeleton({ count, loadingMore }: { count: number; loadingMore?: boolean }) {
  return (
    <>
      {Array.from({ length: count }, (_, index) => (
        <div
          className="template-skeleton-card"
          key={`card-skeleton-${index}`}
          data-loading-more={loadingMore || undefined}
          aria-hidden="true"
        >
          <div className="template-skeleton-card__cover" />
          <div className="template-skeleton-card__body">
            <div className="template-skeleton-line template-skeleton-line--title" />
            <div className="template-skeleton-line" />
            <div className="template-skeleton-line template-skeleton-line--short" />
            <div className="template-skeleton-card__tags">
              <span className="template-skeleton-pill" />
              <span className="template-skeleton-pill" />
            </div>
            <div className="template-skeleton-card__footer">
              <span className="template-skeleton-pill" />
              <span className="template-skeleton-action" />
            </div>
          </div>
        </div>
      ))}
    </>
  );
}

function TemplateListSkeleton({
  count,
  manage,
  loadingMore,
}: {
  count: number;
  manage: boolean;
  loadingMore?: boolean;
}) {
  return (
    <>
      {Array.from({ length: count }, (_, index) => (
        <div
          className="template-skeleton-row"
          key={`list-skeleton-${index}`}
          data-loading-more={loadingMore || undefined}
          aria-hidden="true"
        >
          <div className="template-skeleton-row__name">
            {!manage && <div className="template-skeleton-thumb" />}
            <div className="template-skeleton-row__meta">
              <div className="template-skeleton-line template-skeleton-line--title" />
              <div className="template-skeleton-line template-skeleton-line--short" />
            </div>
          </div>
          {manage && (
            <div className="template-skeleton-row__status">
              <span className="template-skeleton-pill" />
            </div>
          )}
          {manage && (
            <div className="template-skeleton-row__version">
              <span className="template-skeleton-pill" />
            </div>
          )}
          <div className="template-skeleton-row__tags">
            <span className="template-skeleton-pill" />
            <span className="template-skeleton-pill" />
          </div>
          <div className="template-skeleton-row__actions">
            <span className="template-skeleton-link" />
            <span className="template-skeleton-action" />
          </div>
        </div>
      ))}
    </>
  );
}

function ReadmeOutline({ article }: { article: RefObject<HTMLElement | null> }) {
  const [headings, setHeadings] = useState<HTMLElement[]>([]);
  const [current, setCurrent] = useState<HTMLElement>();
  useEffect(() => {
    const root = article.current;
    if (!root) return;
    const refresh = () => {
      const nodes = Array.from(
        root.querySelectorAll<HTMLElement>('.vditor-tools-preview :is(h2,h3)'),
      );
      setHeadings(nodes);
    };
    refresh();
    const observer = new MutationObserver(refresh);
    observer.observe(root, { childList: true, subtree: true, characterData: true });
    return () => observer.disconnect();
  }, [article]);
  useEffect(() => {
    if (!headings.length) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      const offset = parseFloat(getComputedStyle(headings[0]!).scrollMarginTop) + 2;
      let active = headings[0];
      for (const heading of headings) {
        if (heading.getBoundingClientRect().top > offset) break;
        active = heading;
      }
      setCurrent(active);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener('scroll', schedule, { passive: true });
    return () => {
      window.removeEventListener('scroll', schedule);
      cancelAnimationFrame(frame);
    };
  }, [headings]);
  if (!headings.length) return null;
  return (
    <nav className="template-outline" aria-label={text('outline')}>
      <h2>{text('outline')}</h2>
      <div className="template-outline__list">
        {headings.map((heading, index) => (
          <button
            type="button"
            key={index}
            data-level={heading.tagName}
            title={heading.textContent ?? undefined}
            aria-current={heading === current ? 'location' : undefined}
            onClick={() => heading.scrollIntoView({ block: 'start' })}
          >
            {heading.textContent}
          </button>
        ))}
      </div>
    </nav>
  );
}

function TemplateReadme({
  row,
  appearance,
}: {
  row: ApplicationTemplateView;
  appearance: 'light' | 'dark';
}) {
  const [location, setLocation] = useState({ path: README, hash: '' });
  const [markdown, setMarkdown] = useState<string>();
  const [error, setError] = useState(false);
  const onRenderError = useCallback(() => setError(true), []);
  const infoRoot = new URL(`${templateUrl(row.templateId)}/info/`, window.location.origin).href;
  const directory = new URL('./', new URL(location.path, infoRoot)).href;
  useEffect(() => {
    const controller = new AbortController();
    setMarkdown(undefined);
    setError(false);
    void api
      .request<string>(`${templatePath(row.templateId)}/info/${location.path}`, {
        signal: controller.signal,
        headers: { Accept: 'text/markdown' },
        responseType: 'text',
      })
      .then(
        (value) => {
          if (!controller.signal.aborted) setMarkdown(typeof value === 'string' ? value : '');
        },
        () => {
          if (!controller.signal.aborted) setError(true);
        },
      );
    return () => controller.abort();
  }, [location.path, row.lastUpdateTime, row.templateId]);

  return (
    <section aria-label={text('readme')}>
      <div className="template-file">
        <FileText size={15} /> {location.path === README ? 'README.md' : location.path}
        {location.path !== README && (
          <Button type="link" onClick={() => setLocation({ path: README, hash: '' })}>
            {text('backToReadme')}
          </Button>
        )}
      </div>
      {error || markdown === '' ? (
        <MissingReadme />
      ) : markdown === undefined ? (
        <Spin size="small" />
      ) : (
        <Suspense fallback={<Spin size="small" />}>
          <VditorPreview
            value={markdown}
            onRenderError={onRenderError}
            theme={appearance === 'dark' ? 'dark' : 'classic'}
            linkBase={directory}
            onLinkClick={(href, event) => {
              const link = getTemplateMarkdownLink(href, directory, infoRoot);
              if (!link || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
              event.preventDefault();
              setLocation(link);
            }}
            activeAnchor={location.hash}
          />
        </Suspense>
      )}
    </section>
  );
}

const IMPORT_CACHE_TTL_MS = 60_000;

interface TemplateImportChoicesCache {
  identity: string | null | undefined;
  tenants?: { rows: LocodeTenantOption[]; expiresAt: number } | undefined;
  tenantsPromise?: Promise<LocodeTenantOption[]> | undefined;
  targets: Map<string, { rows: ImportTarget[]; expiresAt: number }>;
  targetsPromise: Map<string, Promise<ImportTarget[]>>;
}

function TemplateImportTarget({
  row,
  loadTenants,
  loadTargets,
  onClose,
}: {
  row: ApplicationTemplateView;
  loadTenants: () => Promise<LocodeTenantOption[]>;
  loadTargets: (topUnit: string) => Promise<ImportTarget[]>;
  onClose: () => void;
}) {
  const [tenants, setTenants] = useState<LocodeTenantOption[]>([]);
  const [topUnit, setTopUnit] = useState<string>();
  const [applications, setApplications] = useState<ImportTarget[]>([]);
  const [applicationId, setApplicationId] = useState<string>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [phase, setPhase] = useState<'select' | 'preparing' | 'ready'>('select');
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [progressStep, setProgressStep] = useState<0 | 1 | 2>(0);
  const [preparedSource, setPreparedSource] = useState<Record<string, unknown>>();
  const [popupBlocked, setPopupBlocked] = useState(false);
  const prepareControllerRef = useRef<AbortController | null>(null);

  useEffect(
    () => () => {
      prepareControllerRef.current?.abort();
    },
    [],
  );

  useEffect(() => {
    if (phase !== 'preparing') return;
    const start = Date.now();
    setElapsedSeconds(0);
    setProgressStep(0);
    const stepTimer = window.setTimeout(() => setProgressStep(1), 350);
    const tickTimer = window.setInterval(() => {
      setElapsedSeconds(Math.max(1, Math.floor((Date.now() - start) / 1000)));
    }, 1000);
    return () => {
      window.clearTimeout(stepTimer);
      window.clearInterval(tickTimer);
    };
  }, [phase]);

  useEffect(() => {
    let active = true;
    void loadTenants().then(
      (rows) => {
        if (!active) return;
        setTenants(rows);
        if (rows.length === 1 && rows[0]?.topUnit) {
          setTopUnit(rows[0].topUnit);
        } else {
          setLoading(false);
        }
      },
      (failure: unknown) => {
        if (!active) return;
        setError(errorMessage(failure));
        setLoading(false);
      },
    );
    return () => {
      active = false;
    };
  }, [loadTenants]);

  useEffect(() => {
    if (!topUnit) return;
    let active = true;
    setLoading(true);
    setError('');
    void loadTargets(topUnit)
      .then(
        (rows) => {
          if (active) setApplications(rows);
        },
        (failure: unknown) => {
          if (active) setError(errorMessage(failure));
        },
      )
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [loadTargets, topUnit]);

  const selectedProjectName =
    applications.find((item) => item.applicationId === applicationId)?.applicationName ??
    applicationId ??
    '';
  const progressPercent =
    phase === 'ready' ? 100 : progressStep === 0 ? 24 : Math.min(88, 42 + elapsedSeconds * 6);
  const counts =
    preparedSource?.counts && typeof preparedSource.counts === 'object'
      ? (preparedSource.counts as Record<string, unknown>)
      : undefined;
  const objectCount =
    typeof counts?.objects === 'number'
      ? counts.objects
      : Array.isArray(preparedSource?.objects)
        ? preparedSource.objects.length
        : undefined;

  const openProjectEditorTab = (source: Record<string, unknown>, appId: string) => {
    const token = saveTemplateImportHandoff({
      applicationId: appId,
      templateId: row.templateId,
      source,
    });
    const url = buildPlatformPageUrl('ide', import.meta.env.BASE_URL, {
      id: appId,
      templateImport: row.templateId,
      ...(token ? { templateUpload: token } : {}),
    });
    const opened = window.open(url, '_blank', 'noopener,noreferrer');
    return Boolean(opened);
  };

  const handleCancelPrepare = () => {
    prepareControllerRef.current?.abort();
    prepareControllerRef.current = null;
    setPhase('select');
  };

  const handleModalClose = () => {
    prepareControllerRef.current?.abort();
    prepareControllerRef.current = null;
    onClose();
  };

  const startPrepareImport = () => {
    if (!applicationId || phase === 'preparing') return;
    setError('');
    setPreparedSource(undefined);
    setPopupBlocked(false);
    setPhase('preparing');
    const controller = new AbortController();
    prepareControllerRef.current = controller;
    void api
      .request<Record<string, unknown>>(
        `${TEMPLATE_API}/${encodeURIComponent(row.templateId)}/imports/${encodeURIComponent(applicationId)}`,
        {
          method: 'POST',
          signal: controller.signal,
        },
      )
      .then(
        (result) => {
          if (controller.signal.aborted) return;
          prepareControllerRef.current = null;
          setPreparedSource(result);
          const opened = openProjectEditorTab(result, applicationId);
          setPopupBlocked(!opened);
          setProgressStep(2);
          setPhase('ready');
        },
        (failure: unknown) => {
          prepareControllerRef.current = null;
          if (controller.signal.aborted) {
            setPhase('select');
            return;
          }
          setError(errorMessage(failure));
          setPhase('select');
        },
      );
  };

  const steps: Array<{ label: string; state: 'done' | 'active' | 'pending' }> = [
    {
      label: text('importStepValidate'),
      state: progressStep > 0 ? 'done' : 'active',
    },
    {
      label: text('importStepFetch'),
      state: progressStep > 1 ? 'done' : progressStep === 1 ? 'active' : 'pending',
    },
    {
      label: text('importStepReady'),
      state: phase === 'ready' ? 'done' : 'pending',
    },
  ];

  return (
    <Modal
      open
      centered
      className="template-modal template-import-modal"
      classNames={{ mask: 'template-modal-mask' }}
      width={480}
      title={
        <span className="template-modal__title-row">
          <span className="template-modal__title-icon" aria-hidden="true">
            <FolderInput size={16} />
          </span>
          <span>{text('importTarget')}</span>
        </span>
      }
      onCancel={handleModalClose}
      okText={
        <>
          {text('fromTemplate')}{' '}
          <ArrowRight size={14} className="template-detail-arrow" aria-hidden="true" />
        </>
      }
      okButtonProps={{
        disabled: phase === 'preparing' || loading || !applicationId,
        loading: phase === 'preparing',
      }}
      onOk={startPrepareImport}
      footer={(_, { OkBtn, CancelBtn }) => {
        if (phase === 'preparing') {
          return (
            <>
              <Button onClick={handleCancelPrepare}>{text('importCancelPrepare')}</Button>
              <Button type="primary" loading disabled>
                {text('importPreparingTitle')}
              </Button>
            </>
          );
        }
        if (phase === 'ready') {
          return (
            <>
              <CancelBtn />
              <Button
                type="primary"
                onClick={() => {
                  if (!preparedSource || !applicationId) return;
                  const opened = openProjectEditorTab(preparedSource, applicationId);
                  setPopupBlocked(!opened);
                }}
              >
                {popupBlocked ? text('openProjectEditor') : text('reopenProjectEditor')}
                <ExternalLink size={14} aria-hidden="true" />
              </Button>
            </>
          );
        }
        return (
          <>
            <CancelBtn />
            <OkBtn />
          </>
        );
      }}
    >
      <div className="template-form">
        <div className="template-source">
          <TemplateCover row={row} />
          <div className="template-source__info">
            <div className="template-source__head">
              <strong>{row.templateName}</strong>
              <TypeBadge row={row} />
            </div>
            {row.templateMemo && <p className="template-source__memo">{row.templateMemo}</p>}
          </div>
        </div>
        {error && <Alert type="error" showIcon title={error} />}
        {phase === 'select' && (
          <>
            <label htmlFor="template-tenant" className="template-step-label">
              <span
                className="template-step-badge"
                data-done={Boolean(topUnit)}
                data-active={!topUnit}
                aria-hidden="true"
              >
                {topUnit ? <Check size={11} strokeWidth={2.6} /> : '1'}
              </span>
              <span>{text('tenantLabel')}</span>
            </label>
            <Select
              id="template-tenant"
              showSearch
              optionFilterProp="label"
              aria-label={text('tenant')}
              placeholder={text('tenant')}
              value={topUnit}
              style={{ width: '100%' }}
              loading={loading && !topUnit}
              options={tenants.map((tenant) => ({
                label: tenant.tenantName || tenant.topUnit,
                value: tenant.topUnit,
              }))}
              onChange={(value) => {
                setTopUnit(value);
                setApplicationId(undefined);
                setApplications([]);
              }}
            />
            <label htmlFor="template-project" className="template-step-label">
              <span
                className="template-step-badge"
                data-done={Boolean(applicationId)}
                data-active={Boolean(topUnit && !applicationId)}
                aria-hidden="true"
              >
                {applicationId ? <Check size={11} strokeWidth={2.6} /> : '2'}
              </span>
              <span>{text('projectLabel')}</span>
            </label>
            <Select
              id="template-project"
              showSearch
              optionFilterProp="label"
              aria-label={text('targetApplication')}
              placeholder={text(topUnit ? 'targetApplication' : 'tenantFirst')}
              value={applicationId}
              style={{ width: '100%' }}
              disabled={!topUnit || loading}
              loading={Boolean(topUnit) && loading}
              notFoundContent={text('importNoProjects')}
              options={applications.map((application) => ({
                label: application.applicationName,
                value: application.applicationId,
              }))}
              onChange={setApplicationId}
            />
            {loading ? (
              <div className="template-import-hint" role="status">
                <Loader2 size={14} className="template-spin" aria-hidden="true" />
                <span>{text(topUnit ? 'loadingProjects' : 'loadingTenants')}</span>
              </div>
            ) : topUnit && applications.length === 0 && !error ? (
              <div className="template-import-hint" data-tone="warning" role="status">
                <Info size={14} aria-hidden="true" />
                <span>{text('importNoProjects')}</span>
              </div>
            ) : (
              <div className="template-import-hint">
                <Info size={14} aria-hidden="true" />
                <span>{text('importHint')}</span>
              </div>
            )}
          </>
        )}
        {phase === 'preparing' && (
          <div className="template-import-progress" aria-live="polite">
            <div className="template-import-progress__head">
              <span className="template-import-progress__title">
                <Loader2 size={15} className="template-spin" aria-hidden="true" />
                <span>{text('importPreparingTitle')}</span>
              </span>
              {elapsedSeconds >= 1 && (
                <span className="template-import-progress__elapsed">
                  {text('importElapsed', { seconds: elapsedSeconds })}
                </span>
              )}
            </div>
            <div
              className="template-import-progress__bar"
              role="progressbar"
              aria-valuenow={progressPercent}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <div
                className="template-import-progress__fill"
                style={{ width: `${progressPercent}%` }}
              />
            </div>
            <ul className="template-import-steps">
              {steps.map((step) => (
                <li key={step.label} className="template-import-step" data-state={step.state}>
                  <span className="template-import-step__dot" aria-hidden="true">
                    {step.state === 'done' ? (
                      <Check size={11} strokeWidth={2.6} />
                    ) : step.state === 'active' ? (
                      <Loader2 size={11} className="template-spin" />
                    ) : null}
                  </span>
                  <span>{step.label}</span>
                </li>
              ))}
            </ul>
            {elapsedSeconds >= 3 && (
              <div className="template-import-hint">
                <Info size={14} aria-hidden="true" />
                <span>{text('importSlowHint')}</span>
              </div>
            )}
          </div>
        )}
        {phase === 'ready' && (
          <div className="template-import-ready" role="status">
            <div className="template-import-ready__head">
              <CheckCircle2 size={18} aria-hidden="true" />
              <strong>{text('importReadyTitle')}</strong>
            </div>
            <p className="template-import-ready__desc">
              {popupBlocked
                ? text('importReadyBlocked', { project: selectedProjectName })
                : text('importReadyOpened', { project: selectedProjectName })}
            </p>
            {typeof objectCount === 'number' && objectCount > 0 && (
              <div className="template-import-ready__meta">
                {text('importObjectCount', { count: objectCount })}
              </div>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}

function TemplateMaintenance({
  children,
  row,
  cardOperation,
  onSync,
  onDownload,
  onUpdate,
  onContact,
}: {
  children: ReactNode;
  row: ApplicationTemplateView;
  cardOperation: CardOperation | undefined;
  onSync: (() => void) | undefined;
  onDownload?: (() => void) | undefined;
  onUpdate: (row?: ApplicationTemplateView) => void;
  onContact?: ((target: ChatFocusTarget) => void) | undefined;
}) {
  const [tags, setTags] = useState(row.templateTags);
  const [type, setType] = useState(row.templateType);
  const [decision, setDecision] = useState<'approve' | 'reject'>();
  const [comments, setComments] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmation, setConfirmation] = useState<'disable' | 'delete'>();
  const [contacting, setContacting] = useState(false);
  const [error, setError] = useState('');
  const contactRequest = useRef<AbortController>(undefined);
  const pending = row.templateStatus === 'A';
  const approved = row.templateStatus === 'T';
  const disabled = busy || Boolean(cardOperation?.action);
  const displayedError = error;

  useEffect(() => () => contactRequest.current?.abort(), []);

  useEffect(() => {
    setTags(row.templateTags);
    setType(row.templateType);
  }, [row.templateId, row.templateTags, row.templateType]);

  const contact = async () => {
    const otherUser = row.lastUpdator;
    if (!otherUser || !onContact || contactRequest.current) return;
    const controller = new AbortController();
    contactRequest.current = controller;
    setContacting(true);
    setError('');
    try {
      const { createApi } = await import('@shenbi/im/api');
      if (controller.signal.aborted) return;
      const im = createApi((path, options) =>
        api.request(path, { ...options, signal: controller.signal }),
      );
      await im.openPrivateConversation(otherUser);
      if (!controller.signal.aborted) {
        onContact({
          type: 'private',
          id: otherUser,
          title: row.lastUpdatorName?.trim() || otherUser,
        });
      }
    } catch (failure) {
      if (!controller.signal.aborted) setError(errorMessage(failure));
    } finally {
      if (!controller.signal.aborted) {
        contactRequest.current = undefined;
        setContacting(false);
      }
    }
  };

  const update = async (suffix: string, method: string, body?: unknown) => {
    setBusy(true);
    setError('');
    try {
      const updated = await api.request<ApplicationTemplateView | undefined>(
        `${templatePath(row.templateId)}${suffix}`,
        { method, body },
      );
      setConfirmation(undefined);
      onUpdate(method === 'DELETE' ? undefined : updated);
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  };

  const pendingSyncLabel =
    row.hasNewVersion && row.latestVersionLabel
      ? text('syncNewVersion', { version: row.latestVersionLabel })
      : !row.lastUpdateTime
        ? text('pullPreview')
        : undefined;

  return (
    <div className="template-columns template-columns--manage">
      <div className="template-stack">
        <section className="template-paper">
          <div className="template-heading-row">
            <h2>{text('requestInfo')}</h2>
            <StatusBadge row={row} />
          </div>
          <Descriptions column={1} size="small">
            {row.lastUpdator && (
              <Descriptions.Item label={text('applicant')}>
                <TemplatePerson
                  userCode={row.lastUpdator}
                  name={row.lastUpdatorName}
                  contactLabel={text('contactApplicant')}
                  contactText={text('contact')}
                  loading={contacting}
                  disabled={busy}
                  onContact={onContact ? () => void contact() : undefined}
                />
              </Descriptions.Item>
            )}
            <Descriptions.Item label={text(pending ? 'pendingVersion' : 'currentVersion')}>
              {row.syncedVersionLabel ? (
                <span className="template-version-tag">{row.syncedVersionLabel}</span>
              ) : pending && row.latestVersionLabel ? (
                <span className="template-version-tag">{row.latestVersionLabel}</span>
              ) : (
                <span className="template-muted-text">{text('notPulledYet')}</span>
              )}
            </Descriptions.Item>
            {approved && row.latestVersionLabel && (
              <Descriptions.Item label={text('latestVersion')}>
                {row.hasNewVersion ? (
                  <span className="template-version-upgrade">
                    <strong>{row.latestVersionLabel}</strong>
                  </span>
                ) : (
                  <span>
                    {row.latestVersionLabel} · {text('upToDate')}
                  </span>
                )}
              </Descriptions.Item>
            )}
            <Descriptions.Item label={text('templateType')}>
              <TypeBadge row={row} />
            </Descriptions.Item>
            <Descriptions.Item label={text('tags')}>
              {row.templateTags.length > 0 ? (
                <div className="template-detail__tags">
                  {row.templateTags.map((tag) => (
                    <span key={tag} className="template-tag-pill template-tag-pill--static">
                      {tag}
                    </span>
                  ))}
                </div>
              ) : (
                <span className="template-muted-text">{text('noTags')}</span>
              )}
            </Descriptions.Item>
            {row.gitUrl && (
              <Descriptions.Item label={text('gitUrl')}>{row.gitUrl}</Descriptions.Item>
            )}
            <Descriptions.Item label={text('infoBranch')}>
              {row.gitInfoBranch || text('defaultBranch')}
            </Descriptions.Item>
            {row.lastUpdateTime && (
              <Descriptions.Item label={text('lastSync')}>
                {new Date(row.lastUpdateTime).toLocaleString()}
              </Descriptions.Item>
            )}
          </Descriptions>
          {row.reviewComments && (
            <div className="template-comment">
              <small>{text('reviewComments')}</small>
              <blockquote>{row.reviewComments}</blockquote>
            </div>
          )}
        </section>
        {children}
      </div>
      <aside className="template-paper template-settings">
        <h2>{text(pending ? 'reviewTemplate' : 'settings')}</h2>
        {displayedError && !confirmation && (
          <Alert
            type="error"
            title={displayedError}
            showIcon
            closable
            onClose={() => setError('')}
          />
        )}
        {pending ? (
          <>
            <div className="template-form template-review-form">
              <span className="template-field-label">{text('reviewResult')}</span>
              <Radio.Group
                className="template-decision-group"
                optionType="button"
                aria-label={text('reviewResult')}
                value={decision}
                disabled={disabled}
                onChange={(event) => setDecision(event.target.value)}
              >
                <Radio.Button
                  value="approve"
                  className="template-decision-btn template-decision-btn--approve"
                >
                  <span className="template-decision-btn__inner">
                    <CheckCircle2 size={14} aria-hidden="true" />
                    <span>{text('approve')}</span>
                  </span>
                </Radio.Button>
                <Radio.Button
                  value="reject"
                  className="template-decision-btn template-decision-btn--reject"
                >
                  <span className="template-decision-btn__inner">
                    <XCircle size={14} aria-hidden="true" />
                    <span>{text('reject')}</span>
                  </span>
                </Radio.Button>
              </Radio.Group>
              {decision === 'approve' && (
                <>
                  <Alert type="info" title={text('approvalVisibility')} />
                  <div className="template-review-extras">
                    <span className="template-review-extras__hint">
                      {text('reviewTypeAndTags')}
                    </span>
                    <label htmlFor="template-review-type">{text('templateType')}</label>
                    <Select
                      id="template-review-type"
                      aria-label={text('templateType')}
                      value={type}
                      disabled={disabled}
                      onChange={setType}
                      options={[
                        { label: text('official'), value: 'T' },
                        { label: text('unofficial'), value: 'F' },
                      ]}
                    />
                    <label htmlFor="template-review-tags">{text('tags')}</label>
                    <Select
                      id="template-review-tags"
                      aria-label={text('tags')}
                      mode="tags"
                      maxCount={30}
                      placeholder={text('tags')}
                      value={tags}
                      disabled={disabled}
                      onChange={setTags}
                    />
                  </div>
                </>
              )}
              <label htmlFor="template-comments">
                {text('reviewComments')}
                {decision === 'reject' && text('requiredNote')}
              </label>
              <Input.TextArea
                id="template-comments"
                aria-label={text('reviewComments')}
                placeholder={text('reviewComments')}
                required={decision === 'reject'}
                value={comments}
                disabled={disabled}
                onChange={(event) => setComments(event.target.value)}
                maxLength={2000}
                rows={4}
              />
              <div className="template-submit">
                <Button
                  type="primary"
                  block
                  danger={decision === 'reject'}
                  loading={busy}
                  disabled={disabled || !decision || (decision === 'reject' && !comments.trim())}
                  onClick={() =>
                    void update('/review', 'POST', {
                      approve: decision === 'approve',
                      comments: comments.trim(),
                      ...(decision === 'approve' ? { templateType: type, templateTags: tags } : {}),
                    })
                  }
                >
                  {text('submitReview')}
                </Button>
              </div>
            </div>
            {((onSync && pendingSyncLabel) || onDownload) && (
              <div className="template-operations template-operations--compact">
                <h2>{text('templateOperations')}</h2>
                <div className="template-icon-actions">
                  {onSync && pendingSyncLabel && (
                    <Tooltip title={pendingSyncLabel}>
                      <Button
                        type="default"
                        className="template-icon-btn"
                        aria-label={pendingSyncLabel}
                        disabled={disabled}
                        loading={cardOperation?.action === 'sync'}
                        icon={<RefreshCw size={15} aria-hidden="true" />}
                        onClick={() => {
                          setError('');
                          onSync();
                        }}
                      />
                    </Tooltip>
                  )}
                  {onDownload && (
                    <Tooltip title={text('download')}>
                      <Button
                        type="default"
                        className="template-icon-btn"
                        aria-label={text('download')}
                        disabled={disabled}
                        loading={cardOperation?.action === 'download'}
                        icon={<Download size={15} aria-hidden="true" />}
                        onClick={() => {
                          setError('');
                          onDownload();
                        }}
                      />
                    </Tooltip>
                  )}
                </div>
              </div>
            )}
          </>
        ) : (
          <>
            {approved && row.hasNewVersion && row.latestVersionLabel && onSync && (
              <div className="template-upgrade-card">
                <div className="template-upgrade-card__head">
                  <strong>{text('hasNewVersionFilter')}</strong>
                  <span className="template-version-upgrade">
                    {row.syncedVersionLabel || '—'} → <strong>{row.latestVersionLabel}</strong>
                  </span>
                </div>
                <Button
                  type="primary"
                  size="small"
                  block
                  icon={<RefreshCw size={13} aria-hidden="true" />}
                  loading={cardOperation?.action === 'sync'}
                  disabled={disabled}
                  onClick={() => {
                    setError('');
                    onSync();
                  }}
                >
                  {text('syncNewVersion', { version: row.latestVersionLabel })}
                </Button>
              </div>
            )}
            <div className="template-form">
              <label htmlFor="template-type">{text('templateType')}</label>
              <Select
                id="template-type"
                aria-label={text('templateType')}
                value={type}
                disabled={disabled}
                onChange={setType}
                options={[
                  { label: text('official'), value: 'T' },
                  { label: text('unofficial'), value: 'F' },
                ]}
              />
              <label htmlFor="template-tags">{text('tags')}</label>
              <Select
                id="template-tags"
                aria-label={text('tags')}
                mode="tags"
                maxCount={30}
                style={{ minWidth: 180 }}
                placeholder={text('tags')}
                value={tags}
                disabled={disabled}
                onChange={setTags}
              />
              <Button
                type="primary"
                block
                disabled={disabled}
                onClick={() => void update('', 'PUT', { templateType: type, templateTags: tags })}
              >
                {text('saveSettings')}
              </Button>
            </div>
            <div className="template-operations template-operations--compact">
              <h2>{text('templateOperations')}</h2>
              <div className="template-icon-actions">
                {onSync && (
                  <Tooltip title={text('resyncTemplate')}>
                    <Button
                      type="default"
                      className="template-icon-btn"
                      aria-label={text('resyncTemplate')}
                      disabled={disabled}
                      loading={cardOperation?.action === 'sync'}
                      icon={<RefreshCw size={15} aria-hidden="true" />}
                      onClick={() => {
                        setError('');
                        onSync();
                      }}
                    />
                  </Tooltip>
                )}
                {onDownload && (
                  <Tooltip title={text('download')}>
                    <Button
                      type="default"
                      className="template-icon-btn"
                      aria-label={text('download')}
                      disabled={disabled}
                      loading={cardOperation?.action === 'download'}
                      icon={<Download size={15} aria-hidden="true" />}
                      onClick={() => {
                        setError('');
                        onDownload();
                      }}
                    />
                  </Tooltip>
                )}
                {row.templateStatus !== 'D' && (
                  <Tooltip title={text('disable')}>
                    <Button
                      type="default"
                      className="template-icon-btn"
                      aria-label={text('disable')}
                      disabled={disabled}
                      icon={<Ban size={15} aria-hidden="true" />}
                      onClick={() => setConfirmation('disable')}
                    />
                  </Tooltip>
                )}
                <Tooltip title={text('delete')}>
                  <Button
                    type="default"
                    className="template-icon-btn template-icon-btn--danger"
                    aria-label={text('delete')}
                    disabled={disabled}
                    icon={<Trash2 size={15} aria-hidden="true" />}
                    onClick={() => setConfirmation('delete')}
                  />
                </Tooltip>
              </div>
            </div>
          </>
        )}
      </aside>
      {confirmation && (
        <Modal
          centered
          open
          className="template-modal"
          classNames={{ mask: 'template-modal-mask' }}
          width={530}
          title={text(confirmation === 'delete' ? 'deleteTitle' : 'disableTitle')}
          okText={text(confirmation)}
          okButtonProps={{ danger: confirmation === 'delete' }}
          confirmLoading={busy}
          onCancel={() => {
            if (!busy) setConfirmation(undefined);
          }}
          onOk={() =>
            void (confirmation === 'delete' ? update('', 'DELETE') : update('/disable', 'POST'))
          }
        >
          <p className="template-confirm-note">
            {text(confirmation === 'delete' ? 'deleteHint' : 'disableHint')}
          </p>
          <div className="template-source">
            <strong>{row.templateName}</strong>
          </div>
          {displayedError && <Alert type="error" title={displayedError} showIcon />}
        </Modal>
      )}
    </div>
  );
}

export function TemplateCenterPage() {
  useCurrentLocale();
  const articleRef = useRef<HTMLElement>(null);
  const pageTitle = text('title');
  useEffect(() => {
    document.title = pageTitle;
  }, [pageTitle]);
  const [appearance, setAppearance] = useState(readPortalAppearance);
  const [portalUser, setPortalUser] = useState<DocumentUser | null>();
  const accountIdentity =
    portalUser === undefined ? undefined : (portalUser?.userCode ?? portalUser?.loginName ?? null);
  const currentAccountIdentity = useRef(accountIdentity);
  currentAccountIdentity.current = accountIdentity;
  const [accessState, setAccessState] = useState<{
    identity: string | null;
    value: TemplateAccess;
  }>();
  const access = accessState?.identity === accountIdentity ? accessState?.value : undefined;
  const [mode, setMode] = useState<'browse' | 'manage'>('browse');
  const [layout, setLayout] = useState<'cards' | 'list'>('cards');
  const [query, setQuery] = useState('');
  const [officialOnly, setOfficialOnly] = useState(true);
  const [selectedTag, setSelectedTag] = useState<string>();
  const [manageStatus, setManageStatus] = useState<'ALL' | 'A' | 'UPGRADE' | 'T' | 'F' | 'D'>(
    'ALL',
  );
  const [manageOfficialOnly, setManageOfficialOnly] = useState(false);
  const [rows, setRows] = useState<ApplicationTemplateView[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selection, setSelection] = useState(templateSelectionFromUrl);
  const previousAccount = useRef(accountIdentity);
  const searchInputRef = useRef<InputRef>(null);
  const [target, setTarget] = useState<ApplicationTemplateView>();
  const [previewCover, setPreviewCover] = useState(false);
  const [detailCondensed, setDetailCondensed] = useState(false);
  const detailMastWrapRef = useRef<HTMLDivElement>(null);
  const detailMastSurfaceRef = useRef<HTMLDivElement>(null);
  const [contact, setContact] = useState<{ target: ChatFocusTarget; open: boolean }>();
  const [cardOperations, setCardOperations] = useState<Record<string, CardOperation>>({});
  const [actionToast, setActionToast] = useState<{ id: number; message: string }>();
  const activeSelectionRef = useRef(selection);
  activeSelectionRef.current = selection;
  const importCacheRef = useRef<TemplateImportChoicesCache>({
    identity: accountIdentity,
    targets: new Map(),
    targetsPromise: new Map(),
  });
  if (importCacheRef.current.identity !== accountIdentity) {
    importCacheRef.current = {
      identity: accountIdentity,
      targets: new Map(),
      targetsPromise: new Map(),
    };
  }
  const loadCachedUserTenants = useCallback(async () => {
    const cache = importCacheRef.current;
    const now = Date.now();
    if (cache.tenants && cache.tenants.expiresAt > now) {
      return cache.tenants.rows;
    }
    if (cache.tenantsPromise) {
      return cache.tenantsPromise;
    }
    const promise = listLocodeUserTenants(api)
      .then((tenantRows) => {
        if (importCacheRef.current === cache) {
          cache.tenants = { rows: tenantRows, expiresAt: Date.now() + IMPORT_CACHE_TTL_MS };
        }
        return tenantRows;
      })
      .finally(() => {
        if (importCacheRef.current === cache) {
          cache.tenantsPromise = undefined;
        }
      });
    cache.tenantsPromise = promise;
    return promise;
  }, []);
  const loadCachedImportTargets = useCallback(async (unit: string) => {
    const cache = importCacheRef.current;
    const now = Date.now();
    const cached = cache.targets.get(unit);
    if (cached && cached.expiresAt > now) {
      return cached.rows;
    }
    const inflight = cache.targetsPromise.get(unit);
    if (inflight) {
      return inflight;
    }
    const promise = api
      .request<ImportTarget[]>(`${TEMPLATE_API}/import-targets`, { query: { topUnit: unit } })
      .then((targetRows) => {
        if (importCacheRef.current === cache) {
          cache.targets.set(unit, {
            rows: targetRows,
            expiresAt: Date.now() + IMPORT_CACHE_TTL_MS,
          });
        }
        return targetRows;
      })
      .finally(() => {
        if (importCacheRef.current === cache) {
          cache.targetsPromise.delete(unit);
        }
      });
    cache.targetsPromise.set(unit, promise);
    return promise;
  }, []);
  const prewarmImportChoices = useCallback(() => {
    if (!access?.authenticated) return;
    void loadCachedUserTenants()
      .then((tenantRows) => {
        if (tenantRows.length === 1 && tenantRows[0]?.topUnit) {
          return loadCachedImportTargets(tenantRows[0].topUnit);
        }
        return undefined;
      })
      .catch(() => undefined);
  }, [access?.authenticated, loadCachedImportTargets, loadCachedUserTenants]);
  const canManage = mode === 'manage' && access?.manage;
  const selected =
    access &&
    rows.find(
      (row) =>
        row.templateId === selection?.templateId && (canManage || row.templateStatus === 'T'),
    );

  useEffect(() => {
    if (accountIdentity === undefined) return;
    const controller = new AbortController();
    setLoading(true);
    setError('');
    setMode('browse');
    setQuery('');
    setOfficialOnly(true);
    setSelectedTag(undefined);
    setManageStatus('ALL');
    setManageOfficialOnly(false);
    setRows([]);
    if (previousAccount.current !== undefined && previousAccount.current !== accountIdentity) {
      history.replaceState(
        { ...history.state, portalTemplate: false },
        '',
        templateNavigationUrl(),
      );
      setSelection(undefined);
    }
    previousAccount.current = accountIdentity;
    setTarget(undefined);
    setContact(undefined);
    setCardOperations({});
    setActionToast(undefined);
    void api.request<TemplateAccess>(`${TEMPLATE_API}/access`, { signal: controller.signal }).then(
      (value) => {
        if (controller.signal.aborted) return;
        setMode('browse');
        setAccessState({ identity: accountIdentity, value });
      },
      (failure: unknown) => {
        if (controller.signal.aborted) return;
        setError(errorMessage(failure));
        setLoading(false);
      },
    );
    return () => controller.abort();
  }, [accountIdentity]);

  useEffect(() => {
    if (!access) return;
    const controller = new AbortController();
    setLoading(true);
    setError('');
    void api
      .request<ApplicationTemplateView[]>(`${TEMPLATE_API}${canManage ? '/manage' : ''}`, {
        signal: controller.signal,
      })
      .then(
        (value) => {
          if (!controller.signal.aborted) setRows(value);
        },
        (failure: unknown) => {
          if (!controller.signal.aborted) setError(errorMessage(failure));
        },
      )
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [access, canManage]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        event.key !== '/' ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        selected ||
        target
      ) {
        return;
      }
      const active = document.activeElement as HTMLElement | null;
      if (
        active &&
        (['INPUT', 'TEXTAREA', 'SELECT'].includes(active.tagName) || active.isContentEditable)
      ) {
        return;
      }
      event.preventDefault();
      searchInputRef.current?.focus();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selected, target]);

  const baseRows = useMemo(
    () => rows.filter((row) => canManage || row.templateStatus === 'T'),
    [canManage, rows],
  );
  const heroStats = useMemo(() => {
    const tagSet = new Set<string>();
    let official = 0;
    let pending = 0;
    let approved = 0;
    for (const row of baseRows) {
      if (row.templateType === 'T') official += 1;
      if (row.templateStatus === 'A') pending += 1;
      if (row.templateStatus === 'T') approved += 1;
      for (const tag of row.templateTags ?? []) tagSet.add(tag);
    }
    return { total: baseRows.length, official, tagCount: tagSet.size, pending, approved };
  }, [baseRows]);
  const availableTags = useMemo(() => {
    const counts = new Map<string, number>();
    for (const row of baseRows) {
      if (officialOnly && row.templateType !== 'T') continue;
      for (const tag of row.templateTags ?? []) {
        counts.set(tag, (counts.get(tag) ?? 0) + 1);
      }
    }
    const sorted = Array.from(counts.entries()).sort(
      (a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'zh-CN'),
    );
    const top = sorted.slice(0, 14);
    if (selectedTag && !top.some(([tag]) => tag === selectedTag)) {
      const activeEntry = sorted.find(([tag]) => tag === selectedTag);
      if (activeEntry) top.push(activeEntry);
    }
    return top;
  }, [baseRows, officialOnly, selectedTag]);
  const manageCounts = useMemo(() => {
    const counts = { total: 0, pending: 0, upgradable: 0, approved: 0, rejected: 0, disabled: 0 };
    for (const row of baseRows) {
      counts.total += 1;
      if (row.templateStatus === 'A') counts.pending += 1;
      else if (row.templateStatus === 'T') {
        counts.approved += 1;
        if (row.hasNewVersion) counts.upgradable += 1;
      } else if (row.templateStatus === 'F') counts.rejected += 1;
      else if (row.templateStatus === 'D') counts.disabled += 1;
    }
    return counts;
  }, [baseRows]);
  const visibleRows = useMemo(() => {
    const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (canManage) {
      return baseRows.filter((row) => {
        if (manageStatus === 'UPGRADE') {
          if (row.templateStatus !== 'T' || !row.hasNewVersion) return false;
        } else if (manageStatus !== 'ALL' && row.templateStatus !== manageStatus) {
          return false;
        }
        if (manageOfficialOnly && row.templateType !== 'T') return false;
        const fields = [
          row.templateName,
          ...(row.templateTags ?? []),
          row.lastUpdatorName ?? '',
          row.creatorName ?? '',
          row.syncedVersionLabel ?? '',
          row.latestVersionLabel ?? '',
        ].map((value) => value.toLowerCase());
        return terms.every((term) => fields.some((field) => field.includes(term)));
      });
    }
    return baseRows.filter((row) => {
      if (officialOnly && row.templateType !== 'T') return false;
      if (selectedTag && !(row.templateTags ?? []).includes(selectedTag)) return false;
      const fields = [row.templateName, ...(row.templateTags ?? [])].map((value) =>
        value.toLowerCase(),
      );
      return terms.every((term) => fields.some((field) => field.includes(term)));
    });
  }, [baseRows, canManage, manageOfficialOnly, manageStatus, officialOnly, query, selectedTag]);
  const toggleTag = useCallback((tag?: string) => {
    runWithTransition(() =>
      setSelectedTag((current) => (tag && current !== tag ? tag : undefined)),
    );
  }, []);
  const handleGridPointerMove = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    const card = (event.target as HTMLElement).closest<HTMLElement>('.template-record');
    if (!card) return;
    const rect = card.getBoundingClientRect();
    card.style.setProperty('--mx', `${event.clientX - rect.left}px`);
    card.style.setProperty('--my', `${event.clientY - rect.top}px`);
  }, []);
  const beginImport = (row: ApplicationTemplateView) => {
    if (!access?.authenticated) {
      window.location.assign(
        buildDocumentPortalLinks(import.meta.env.BASE_URL, window.location).login,
      );
      return;
    }
    setTarget(row);
  };
  const updateRow = (id: string, next?: ApplicationTemplateView) => {
    if (currentAccountIdentity.current !== accountIdentity) return;
    if (!next && selection?.templateId === id) {
      history.replaceState(
        { ...history.state, portalTemplate: false },
        '',
        templateNavigationUrl(),
      );
      setSelection(undefined);
    }
    setRows((value) =>
      next
        ? value.map((row) => (row.templateId === id ? next : row))
        : value.filter((row) => row.templateId !== id),
    );
  };
  const catalogScroll = useRef(0);
  const returnFocus = useRef<HTMLElement | null>(null);
  const transitionToDetail = useCallback((next: TemplateSelection) => {
    if (!supportsViewTransition()) {
      setPreviewCover(false);
      setSelection(next);
      document.documentElement.scrollTop = 0;
      return;
    }
    const { cover: srcCover, title: srcTitle } = findCatalogHeroNodes(next.templateId);
    setHeroTransitionNames(srcCover, srcTitle, true);
    const transition = (document as DocumentWithViewTransition).startViewTransition!(() => {
      setHeroTransitionNames(srcCover, srcTitle, false);
      flushSync(() => {
        setPreviewCover(false);
        setSelection(next);
      });
      document.documentElement.scrollTop = 0;
      const dst = findDetailHeroNodes();
      setHeroTransitionNames(dst.cover, dst.title, true);
    });
    void transition.finished.finally(() => {
      const dst = findDetailHeroNodes();
      setHeroTransitionNames(dst.cover, dst.title, false);
    });
  }, []);
  const transitionToCatalog = useCallback((leavingId?: string, afterCommit?: () => void) => {
    if (!supportsViewTransition() || !leavingId) {
      setPreviewCover(false);
      setSelection(undefined);
      afterCommit?.();
      requestAnimationFrame(() => {
        returnFocus.current?.focus({ preventScroll: true });
        document.documentElement.scrollTop = catalogScroll.current;
      });
      return;
    }
    const src = findDetailHeroNodes();
    setHeroTransitionNames(src.cover, src.title, true);
    const transition = (document as DocumentWithViewTransition).startViewTransition!(() => {
      setHeroTransitionNames(src.cover, src.title, false);
      flushSync(() => {
        setPreviewCover(false);
        setSelection(undefined);
        afterCommit?.();
      });
      document.documentElement.scrollTop = catalogScroll.current;
      returnFocus.current?.focus({ preventScroll: true });
      const dst = findCatalogHeroNodes(leavingId);
      if (dst.record) {
        const rect = dst.record.getBoundingClientRect();
        if (rect.bottom > 0 && rect.top < window.innerHeight) {
          setHeroTransitionNames(dst.cover, dst.title, true);
        }
      }
    });
    void transition.finished.finally(() => {
      const dst = findCatalogHeroNodes(leavingId);
      setHeroTransitionNames(dst.cover, dst.title, false);
    });
  }, []);
  const closeDetails = () => {
    setActionToast(undefined);
    if (history.state?.portalTemplate) history.back();
    else {
      history.replaceState(history.state, '', templateNavigationUrl());
      transitionToCatalog(activeSelectionRef.current?.templateId);
    }
  };
  useEffect(() => {
    if (!actionToast) return;
    const timer = window.setTimeout(() => setActionToast(undefined), 5000);
    return () => window.clearTimeout(timer);
  }, [actionToast]);
  useEffect(() => {
    const restore = () => {
      const previousId = activeSelectionRef.current?.templateId;
      const next = templateSelectionFromUrl();
      if (!next && previousId) {
        transitionToCatalog(previousId);
      } else if (next && !previousId) {
        transitionToDetail(next);
      } else {
        setPreviewCover(false);
        setSelection(next);
        requestAnimationFrame(() => {
          if (!next) returnFocus.current?.focus({ preventScroll: true });
          document.documentElement.scrollTop = next ? 0 : catalogScroll.current;
        });
      }
    };
    window.addEventListener('popstate', restore);
    return () => window.removeEventListener('popstate', restore);
  }, [transitionToCatalog, transitionToDetail]);
  const openTemplate = (templateId: string, view: TemplateSelection['view'] = 'details') => {
    setActionToast(undefined);
    const next = { templateId, view };
    if (!selection) {
      catalogScroll.current = window.scrollY;
      returnFocus.current = document.activeElement as HTMLElement | null;
      history.pushState(
        { ...history.state, portalTemplate: true },
        '',
        templateNavigationUrl(next),
      );
      transitionToDetail(next);
    } else {
      history.replaceState(history.state, '', templateNavigationUrl(next));
      setPreviewCover(false);
      setSelection(next);
      document.documentElement.scrollTop = 0;
    }
  };
  const selectTagFromDetail = (tag: string) => {
    history.replaceState({ ...history.state, portalTemplate: false }, '', templateNavigationUrl());
    catalogScroll.current = 0;
    transitionToCatalog(activeSelectionRef.current?.templateId, () => {
      setSelectedTag(tag);
    });
  };
  const runCardAction = async (id: string, action: CardAction) => {
    if (cardOperations[id]?.action) return;
    const path = templatePath(id);
    setActionToast(undefined);
    setCardOperations((value) => ({ ...value, [id]: { action } }));
    try {
      if (action === 'download') await api.downloadProjectArchive(`${path}/download`);
      const row =
        action === 'sync'
          ? await api.request<ApplicationTemplateView>(`${path}/sync`, { method: 'POST' })
          : await api.request<ApplicationTemplateView>(path);
      updateRow(id, row);
    } catch (failure) {
      if (currentAccountIdentity.current === accountIdentity) {
        setActionToast({ id: Date.now(), message: errorMessage(failure) });
      }
    } finally {
      if (currentAccountIdentity.current === accountIdentity) {
        setCardOperations((value) => {
          const next = { ...value };
          delete next[id];
          return next;
        });
      }
    }
  };

  const [renderedCount, setRenderedCount] = useState(CARD_BATCH_SIZE);
  const [loadingMore, setLoadingMore] = useState(false);
  const loadMoreSentinelRef = useRef<HTMLDivElement>(null);
  const loadMoreTimerRef = useRef<number | undefined>(undefined);
  const list = canManage || layout === 'list';
  const batchSize = list ? LIST_BATCH_SIZE : CARD_BATCH_SIZE;
  const displayedRows = useMemo(
    () => visibleRows.slice(0, renderedCount),
    [renderedCount, visibleRows],
  );
  const remainingCount = Math.max(0, visibleRows.length - displayedRows.length);
  const hasMore = remainingCount > 0;
  const placeholderCount = hasMore ? Math.min(remainingCount, list ? 3 : 4) : 0;

  useEffect(() => {
    if (loadMoreTimerRef.current !== undefined) {
      window.clearTimeout(loadMoreTimerRef.current);
      loadMoreTimerRef.current = undefined;
    }
    setLoadingMore(false);
    setRenderedCount(batchSize);
  }, [
    accountIdentity,
    batchSize,
    manageOfficialOnly,
    manageStatus,
    mode,
    officialOnly,
    query,
    selectedTag,
  ]);

  useEffect(
    () => () => {
      if (loadMoreTimerRef.current !== undefined) {
        window.clearTimeout(loadMoreTimerRef.current);
        loadMoreTimerRef.current = undefined;
      }
    },
    [],
  );

  const loadNextBatch = useCallback(() => {
    if (!hasMore || loadMoreTimerRef.current !== undefined) return;
    const instant =
      typeof IntersectionObserver === 'undefined' ||
      (typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    if (instant) {
      setRenderedCount((count) => Math.min(visibleRows.length, count + batchSize));
      return;
    }
    setLoadingMore(true);
    loadMoreTimerRef.current = window.setTimeout(() => {
      loadMoreTimerRef.current = undefined;
      setLoadingMore(false);
      setRenderedCount((count) => Math.min(visibleRows.length, count + batchSize));
    }, 240);
  }, [batchSize, hasMore, visibleRows.length]);

  useEffect(() => {
    if (loading || !hasMore || selected || typeof IntersectionObserver === 'undefined') return;
    const targetNode = loadMoreSentinelRef.current;
    if (!targetNode) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          loadNextBatch();
        }
      },
      { rootMargin: '140px 0px' },
    );
    observer.observe(targetNode);
    return () => observer.disconnect();
  }, [hasMore, loadNextBatch, loading, renderedCount, selected]);
  useEffect(() => {
    setDetailCondensed(false);
    if (!selected) return;
    const wrap = detailMastWrapRef.current;
    const surface = detailMastSurfaceRef.current;
    if (!wrap || !surface) return;

    let expandedHeight = 0;
    let compactHeight = 62;
    let startY = 0;
    let raf = 0;

    const measure = () => {
      compactHeight = window.innerWidth <= 600 ? 58 : 62;
      const prevP = wrap.style.getPropertyValue('--mast-p');
      wrap.style.removeProperty('--mast-expanded-h');
      wrap.style.setProperty('--mast-shrink', '0px');
      wrap.style.setProperty('--mast-p', '0');
      expandedHeight = Math.ceil(surface.getBoundingClientRect().height);
      startY = wrap.parentElement
        ? Math.max(0, Math.round(wrap.parentElement.getBoundingClientRect().top + window.scrollY))
        : 0;
      if (expandedHeight > compactHeight) {
        wrap.style.setProperty('--mast-expanded-h', `${expandedHeight}px`);
        wrap.style.setProperty('--mast-shrink', `${expandedHeight - compactHeight}px`);
      } else {
        wrap.style.removeProperty('--mast-expanded-h');
        wrap.style.setProperty('--mast-shrink', '0px');
      }
      wrap.style.setProperty('--mast-p', prevP || '0');
    };

    const applyProgress = () => {
      raf = 0;
      const shrink = Math.max(0, expandedHeight - compactHeight);
      if (shrink <= 0) {
        wrap.style.setProperty('--mast-p', '0');
        delete wrap.dataset.scrolling;
        setDetailCondensed(false);
        return;
      }
      const progress = Math.min(1, Math.max(0, (window.scrollY - startY) / shrink));
      wrap.style.setProperty('--mast-p', progress.toFixed(4));
      if (progress > 0.04) wrap.dataset.scrolling = 'true';
      else delete wrap.dataset.scrolling;
      setDetailCondensed((prev) => {
        const next = progress >= 0.65;
        return prev === next ? prev : next;
      });
    };

    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(applyProgress);
    };

    const onResize = () => {
      measure();
      applyProgress();
    };

    measure();
    applyProgress();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', onResize, { passive: true });
    return () => {
      if (raf) cancelAnimationFrame(raf);
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', onResize);
      delete wrap.dataset.scrolling;
    };
  }, [selected?.templateId]);

  const readme = selected && (
    <article ref={articleRef} className="template-paper template-detail__readme">
      {selected.templateStatus === 'T' || (canManage && selected.lastUpdateTime) ? (
        <TemplateReadme row={selected} appearance={appearance} />
      ) : canManage && selected.templateStatus === 'A' ? (
        <>
          <div className="template-file">
            <FileText size={15} />
            README.md
          </div>
          <div className="template-empty-readme template-empty-readme--actionable">
            <FileText aria-hidden="true" size={24} />
            <div className="template-empty-readme__body">
              <strong>{text('pendingSyncTitle')}</strong>
              <p>{text('pendingSyncHint')}</p>
            </div>
            <Button
              type="primary"
              size="small"
              icon={<RefreshCw size={14} aria-hidden="true" />}
              loading={cardOperations[selected.templateId]?.action === 'sync'}
              disabled={Boolean(cardOperations[selected.templateId]?.action)}
              onClick={() => void runCardAction(selected.templateId, 'sync')}
            >
              {text('pullPreview')}
            </Button>
          </div>
        </>
      ) : (
        <>
          <div className="template-file">
            <FileText size={15} />
            README.md
          </div>
          <MissingReadme showHint />
        </>
      )}
      {selected.pictureFileId && (
        <details className="template-cover-preview">
          <summary>{text('cover')}</summary>
          <TemplateCover row={selected} />
        </details>
      )}
    </article>
  );
  return (
    <TemplateCenterShell
      appearance={appearance}
      onAppearanceChange={setAppearance}
      onUserChange={setPortalUser}
    >
      <main
        hidden={Boolean(selected)}
        className="portal-content template-center__main"
        aria-label={pageTitle}
      >
        <div
          className={
            canManage ? 'template-mast template-mast--manage' : 'template-mast template-mast--hero'
          }
        >
          <div className="template-mast__layout">
            <div className="template-mast__copy">
              <small>
                <span className="template-eyebrow-dot" aria-hidden="true" />
                {canManage ? 'TEMPLATE MANAGEMENT' : 'TEMPLATE LIBRARY'}
              </small>
              <h1>{text(canManage ? 'manageTitle' : 'title')}</h1>
              <p className="template-center__intro">
                <span aria-hidden={Boolean(canManage)}>{text('catalogIntro')}</span>
                <span aria-hidden={!canManage}>{text('manageIntro')}</span>
              </p>
            </div>
            {(access?.manage || (!loading && heroStats.total > 0)) && (
              <div className="template-mast__aside">
                {access?.manage && (
                  <button
                    type="button"
                    className="template-manage-entry"
                    data-active={Boolean(canManage) || undefined}
                    aria-pressed={Boolean(canManage)}
                    title={text(canManage ? 'backToBrowse' : 'manage')}
                    onClick={() =>
                      runWithTransition(() => {
                        setActionToast(undefined);
                        setSelection(undefined);
                        setSelectedTag(undefined);
                        setMode((current) => (current === 'manage' ? 'browse' : 'manage'));
                      })
                    }
                  >
                    {canManage ? (
                      <ArrowLeft size={14} aria-hidden="true" />
                    ) : (
                      <Settings size={14} aria-hidden="true" />
                    )}
                    <span>{text(canManage ? 'backToBrowse' : 'manage')}</span>
                  </button>
                )}
                {!loading && heroStats.total > 0 && (
                  <dl className="template-hero-stats">
                    {canManage ? (
                      <>
                        <button
                          type="button"
                          className="template-hero-stat template-hero-stat--action"
                          data-selected={manageStatus === 'A' || undefined}
                          data-highlight={manageCounts.pending > 0 || undefined}
                          onClick={() =>
                            runWithTransition(() =>
                              setManageStatus((current) => (current === 'A' ? 'ALL' : 'A')),
                            )
                          }
                        >
                          <dt>{text('states.A')}</dt>
                          <dd>{String(manageCounts.pending).padStart(2, '0')}</dd>
                        </button>
                        <button
                          type="button"
                          className="template-hero-stat template-hero-stat--action"
                          data-selected={manageStatus === 'UPGRADE' || undefined}
                          data-highlight={manageCounts.upgradable > 0 || undefined}
                          onClick={() =>
                            runWithTransition(() =>
                              setManageStatus((current) =>
                                current === 'UPGRADE' ? 'ALL' : 'UPGRADE',
                              ),
                            )
                          }
                        >
                          <dt>{text('hasNewVersionFilter')}</dt>
                          <dd>{String(manageCounts.upgradable).padStart(2, '0')}</dd>
                        </button>
                        <button
                          type="button"
                          className="template-hero-stat template-hero-stat--action"
                          data-selected={manageStatus === 'ALL' || undefined}
                          onClick={() => runWithTransition(() => setManageStatus('ALL'))}
                        >
                          <dt>{text('records')}</dt>
                          <dd>{String(manageCounts.total).padStart(2, '0')}</dd>
                        </button>
                      </>
                    ) : (
                      <>
                        <div className="template-hero-stat">
                          <dt>{text('totalTemplates')}</dt>
                          <dd>{String(heroStats.total).padStart(2, '0')}</dd>
                        </div>
                        <div className="template-hero-stat">
                          <dt>{text('officialTemplates')}</dt>
                          <dd>{String(heroStats.official).padStart(2, '0')}</dd>
                        </div>
                        <div className="template-hero-stat">
                          <dt>{text('categoryCount')}</dt>
                          <dd>{String(heroStats.tagCount).padStart(2, '0')}</dd>
                        </div>
                      </>
                    )}
                  </dl>
                )}
              </div>
            )}
          </div>
        </div>
        <div className="template-body">
          <div className="template-center__toolbar">
            <div
              className="template-filters"
              role="search"
              aria-label={text(canManage ? 'searchManagePlaceholder' : 'searchTemplates')}
            >
              <Input
                ref={searchInputRef}
                type="search"
                className="template-search"
                prefix={<Search size={16} aria-hidden="true" />}
                suffix={
                  !query ? (
                    <kbd
                      className="template-search-kbd"
                      aria-hidden="true"
                      title={text('searchShortcut')}
                    >
                      /
                    </kbd>
                  ) : undefined
                }
                aria-label={text(canManage ? 'searchManagePlaceholder' : 'searchTemplates')}
                placeholder={text(canManage ? 'searchManagePlaceholder' : 'searchTemplates')}
                allowClear
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
              {(() => {
                const activeOfficialOnly = canManage ? manageOfficialOnly : officialOnly;
                return (
                  <button
                    type="button"
                    className="template-official-filter"
                    role="switch"
                    aria-label={text('officialOnly')}
                    aria-checked={activeOfficialOnly}
                    title={text('officialOnly')}
                    onClick={() =>
                      runWithTransition(() =>
                        canManage
                          ? setManageOfficialOnly((current) => !current)
                          : setOfficialOnly((current) => !current),
                      )
                    }
                  >
                    {activeOfficialOnly ? (
                      <ShieldCheck size={16} aria-hidden="true" />
                    ) : (
                      <Shield size={16} aria-hidden="true" />
                    )}
                    <span>{text('officialOnly')}</span>
                  </button>
                );
              })()}
            </div>
            {!canManage && (
              <div className="template-layout-picker">
                <Segmented<'cards' | 'list'>
                  value={layout}
                  options={[
                    {
                      label: <LayoutGrid size={17} aria-label={text('cards')} role="img" />,
                      title: text('cards'),
                      value: 'cards',
                    },
                    {
                      label: <List size={17} aria-label={text('list')} role="img" />,
                      title: text('list'),
                      value: 'list',
                    },
                  ]}
                  onChange={(next) => runWithTransition(() => setLayout(next))}
                />
              </div>
            )}
          </div>
          {!loading && canManage && (
            <div className="template-status-bar" role="group" aria-label={text('status')}>
              {(
                [
                  { value: 'ALL', label: text('allStatuses'), count: manageCounts.total },
                  {
                    value: 'A',
                    label: text('states.A'),
                    count: manageCounts.pending,
                    tone: 'pending',
                  },
                  {
                    value: 'UPGRADE',
                    label: text('hasNewVersionFilter'),
                    count: manageCounts.upgradable,
                    tone: 'upgrade',
                  },
                  { value: 'T', label: text('states.T'), count: manageCounts.approved },
                  { value: 'F', label: text('states.F'), count: manageCounts.rejected },
                  { value: 'D', label: text('states.D'), count: manageCounts.disabled },
                ] as const
              ).map((item) => (
                <button
                  key={item.value}
                  type="button"
                  className="template-status-chip"
                  data-tone={'tone' in item ? item.tone : undefined}
                  aria-pressed={manageStatus === item.value}
                  onClick={() => runWithTransition(() => setManageStatus(item.value))}
                >
                  <span>{item.label}</span>
                  <span className="template-tag-chip__count">{item.count}</span>
                </button>
              ))}
            </div>
          )}
          {!loading && !canManage && availableTags.length > 0 && (
            <div className="template-tag-bar" role="group" aria-label={text('tagFilterLabel')}>
              <button
                type="button"
                className="template-tag-chip"
                aria-pressed={!selectedTag}
                onClick={() => toggleTag(undefined)}
              >
                {text('allTags')}
              </button>
              {availableTags.map(([tag, count]) => (
                <button
                  key={tag}
                  type="button"
                  className="template-tag-chip"
                  aria-pressed={selectedTag === tag}
                  onClick={() => toggleTag(tag)}
                >
                  <span>{tag}</span>
                  <span className="template-tag-chip__count">{count}</span>
                </button>
              ))}
            </div>
          )}
          {error ? (
            <Alert type="error" title={error} showIcon />
          ) : loading ? (
            list ? (
              <div
                className="template-skeleton-list"
                data-manage={Boolean(canManage)}
                role="status"
                aria-busy="true"
                aria-label="loading"
              >
                <TemplateListSkeleton count={6} manage={Boolean(canManage)} />
              </div>
            ) : (
              <div
                className="template-skeleton-grid"
                role="status"
                aria-busy="true"
                aria-label="loading"
              >
                <TemplateCardSkeleton count={8} />
              </div>
            )
          ) : visibleRows.length === 0 ? (
            <div className="template-center__state">
              <Empty description={text('noTemplates')} image={Empty.PRESENTED_IMAGE_SIMPLE}>
                {(canManage
                  ? query || manageStatus !== 'ALL' || manageOfficialOnly
                  : query || selectedTag || officialOnly) && (
                  <Button
                    icon={<RotateCcw size={14} aria-hidden="true" />}
                    onClick={() =>
                      runWithTransition(() => {
                        setQuery('');
                        if (canManage) {
                          setManageStatus('ALL');
                          setManageOfficialOnly(false);
                        } else {
                          setSelectedTag(undefined);
                          setOfficialOnly(false);
                        }
                      })
                    }
                  >
                    {text('clearFilters')}
                  </Button>
                )}
              </Empty>
            </div>
          ) : (
            <section className="template-results">
              <h2>
                {text(canManage ? 'records' : 'publicTemplates')}{' '}
                <small>/ {String(visibleRows.length).padStart(2, '0')}</small>
              </h2>
              <div
                className={list ? 'template-list' : 'template-grid'}
                data-manage={Boolean(canManage)}
                onPointerMove={list ? undefined : handleGridPointerMove}
              >
                {list && (
                  <div className="template-list__head" aria-hidden="true">
                    <span>{text('name')}</span>
                    {canManage && <span>{text('status')}</span>}
                    {canManage && <span>{text('version')}</span>}
                    <span>{text(canManage ? 'templateType' : 'tags')}</span>
                    <span>{text('operations')}</span>
                  </div>
                )}
                {displayedRows.map((row, index) => {
                  const batchOffset = index % batchSize;
                  const operation = cardOperations[row.templateId];
                  const canSync = canSyncTemplate(row);
                  const importLabel = text(
                    access?.authenticated ? 'importTarget' : 'loginToImport',
                  );
                  const displayedTags = canManage ? row.templateTags.slice(0, 2) : row.templateTags;
                  const hiddenTagCount = canManage
                    ? Math.max(0, row.templateTags.length - displayedTags.length)
                    : 0;
                  const badges = (
                    <div className="template-badges">
                      {canManage && <TypeBadge row={row} />}
                      {displayedTags.map((value) => (
                        <button
                          key={value}
                          type="button"
                          className="template-tag-pill"
                          data-active={selectedTag === value || undefined}
                          onClick={() => toggleTag(value)}
                        >
                          {value}
                        </button>
                      ))}
                      {hiddenTagCount > 0 && (
                        <span
                          className="template-tag-pill template-tag-pill--static"
                          title={row.templateTags.slice(2).join('、')}
                        >
                          +{hiddenTagCount}
                        </span>
                      )}
                    </div>
                  );
                  return (
                    <article
                      className="template-record"
                      key={row.templateId}
                      data-template-id={row.templateId}
                      style={{ '--card-index': Math.min(batchOffset, 11) } as CSSProperties}
                    >
                      {!list && <TemplateCover row={row} />}
                      <div className="template-record__body">
                        <div className="template-record__name">
                          {list && !canManage && <TemplateCover row={row} />}
                          <div className="template-record__meta">
                            <div className="template-record__title">
                              <h3>
                                <button
                                  title={row.templateName}
                                  onClick={() => openTemplate(row.templateId)}
                                >
                                  {row.templateName}
                                </button>
                              </h3>
                              {!list && !officialOnly && row.templateType === 'T' && (
                                <span
                                  className="template-official-mark"
                                  role="img"
                                  aria-label={text('official')}
                                  title={text('official')}
                                >
                                  <ShieldCheck size={13} aria-hidden="true" />
                                  <span>{text('official')}</span>
                                </span>
                              )}
                              {list && !canManage && !officialOnly && row.templateType === 'T' && (
                                <span
                                  className="template-inline-official"
                                  role="img"
                                  aria-label={text('official')}
                                  title={text('official')}
                                >
                                  <ShieldCheck size={12} aria-hidden="true" />
                                  <span>{text('official')}</span>
                                </span>
                              )}
                            </div>
                            {row.templateMemo && <p title={row.templateMemo}>{row.templateMemo}</p>}
                            {!list && row.templateTags.length > 0 && badges}
                          </div>
                        </div>
                        {list && (
                          <>
                            {canManage && (
                              <div>
                                <StatusBadge row={row} />
                              </div>
                            )}
                            {canManage && (
                              <div className="template-version-cell">
                                {row.templateStatus === 'T' &&
                                row.hasNewVersion &&
                                row.latestVersionLabel ? (
                                  <span className="template-version-upgrade">
                                    {row.syncedVersionLabel || '—'} →{' '}
                                    <strong>{row.latestVersionLabel}</strong>
                                  </span>
                                ) : row.syncedVersionLabel ? (
                                  <span className="template-version-tag">
                                    {row.syncedVersionLabel}
                                  </span>
                                ) : row.templateStatus === 'A' ? (
                                  <span className="template-version-tag">
                                    {row.latestVersionLabel || text('notPulledYet')}
                                  </span>
                                ) : (
                                  <span className="template-muted-text">—</span>
                                )}
                              </div>
                            )}
                            {badges}
                          </>
                        )}
                        <div className="template-record__actions">
                          {!canManage && (
                            <div className="template-center__card-actions">
                              <Button
                                type="link"
                                aria-label={text('viewTemplateDetails')}
                                onClick={() => openTemplate(row.templateId)}
                              >
                                {text('viewDetails')}
                                <ArrowRight size={14} className="template-detail-arrow" />
                              </Button>
                              <Tooltip title={importLabel}>
                                <Button
                                  className="template-import-action"
                                  type="text"
                                  icon={<FolderInput size={14} aria-hidden="true" />}
                                  aria-label={importLabel}
                                  onMouseEnter={prewarmImportChoices}
                                  onFocus={prewarmImportChoices}
                                  onClick={() => beginImport(row)}
                                >
                                  <span className="template-import-action__label">
                                    {text('importShort')}
                                  </span>
                                </Button>
                              </Tooltip>
                            </div>
                          )}

                          {canManage && (
                            <div className="template-manage-actions">
                              {row.templateStatus === 'A' ? (
                                <>
                                  {(!row.lastUpdateTime || row.hasNewVersion) && (
                                    <Button
                                      type="text"
                                      size="small"
                                      icon={<RefreshCw size={14} aria-hidden="true" />}
                                      loading={operation?.action === 'sync'}
                                      disabled={Boolean(operation?.action)}
                                      onClick={() => void runCardAction(row.templateId, 'sync')}
                                    >
                                      {row.hasNewVersion && row.latestVersionLabel
                                        ? text('syncNewVersion', {
                                            version: row.latestVersionLabel,
                                          })
                                        : text('pullPreview')}
                                    </Button>
                                  )}
                                  {canSync && (
                                    <Button
                                      type="text"
                                      size="small"
                                      icon={<Download size={14} aria-hidden="true" />}
                                      loading={operation?.action === 'download'}
                                      disabled={Boolean(operation?.action)}
                                      onClick={() => void runCardAction(row.templateId, 'download')}
                                    >
                                      {text('download')}
                                    </Button>
                                  )}
                                  <Button
                                    type="primary"
                                    size="small"
                                    autoInsertSpace={false}
                                    onClick={() => openTemplate(row.templateId, 'review')}
                                  >
                                    {text('review')}
                                  </Button>
                                </>
                              ) : row.templateStatus === 'T' ? (
                                <>
                                  <Button
                                    type="link"
                                    size="small"
                                    onClick={() => openTemplate(row.templateId)}
                                  >
                                    {text('viewDetails')}
                                  </Button>
                                  {canSync && (
                                    <Button
                                      type="text"
                                      size="small"
                                      icon={<Download size={14} aria-hidden="true" />}
                                      loading={operation?.action === 'download'}
                                      disabled={Boolean(operation?.action)}
                                      onClick={() => void runCardAction(row.templateId, 'download')}
                                    >
                                      {text('download')}
                                    </Button>
                                  )}
                                  {row.hasNewVersion && row.latestVersionLabel && (
                                    <Button
                                      type="default"
                                      size="small"
                                      className="template-sync-upgrade-btn"
                                      icon={<RefreshCw size={14} aria-hidden="true" />}
                                      loading={operation?.action === 'sync'}
                                      disabled={Boolean(operation?.action)}
                                      onClick={() => void runCardAction(row.templateId, 'sync')}
                                    >
                                      {text('syncNewVersion', { version: row.latestVersionLabel })}
                                    </Button>
                                  )}
                                </>
                              ) : (
                                <Button
                                  type="link"
                                  size="small"
                                  onClick={() => openTemplate(row.templateId)}
                                >
                                  {text('viewDetails')}
                                </Button>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    </article>
                  );
                })}
                {hasMore &&
                  (list ? (
                    <TemplateListSkeleton
                      count={placeholderCount}
                      manage={Boolean(canManage)}
                      loadingMore={loadingMore}
                    />
                  ) : (
                    <TemplateCardSkeleton count={placeholderCount} loadingMore={loadingMore} />
                  ))}
              </div>
              {hasMore ? (
                <div
                  ref={loadMoreSentinelRef}
                  className="template-load-sentinel"
                  data-loading={loadingMore || undefined}
                >
                  <span className="template-load-sentinel__progress">
                    {text('loadedProgress')} {displayedRows.length} / {visibleRows.length}
                  </span>
                  <Button size="small" loading={loadingMore} onClick={loadNextBatch}>
                    {loadingMore ? text('loadingMore') : text('loadMore')}
                  </Button>
                </div>
              ) : (
                visibleRows.length > batchSize && (
                  <div className="template-load-end">
                    <span>
                      {text('allLoaded')} · {visibleRows.length}
                    </span>
                  </div>
                )
              )}
            </section>
          )}
        </div>
      </main>
      {selected && (
        <main
          key={selected.templateId}
          className="portal-content template-detail"
          aria-label={text('viewTemplateDetails')}
        >
          <div
            ref={detailMastWrapRef}
            className="template-detail__mast-wrap"
            data-condensed={detailCondensed || undefined}
          >
            <div
              ref={detailMastSurfaceRef}
              className={
                canManage
                  ? 'template-mast template-mast--manage template-detail__mast-surface'
                  : 'template-mast template-detail__mast-surface'
              }
            >
              <div className="portal-crumb" aria-hidden={detailCondensed || undefined}>
                <button
                  type="button"
                  tabIndex={detailCondensed ? -1 : undefined}
                  onClick={closeDetails}
                >
                  <ArrowLeft size={14} aria-hidden="true" />
                  {text('backToCatalog')}
                </button>
                <span aria-hidden="true">›</span>
                {text(canManage ? 'manage' : 'browse')}
                {canManage && (
                  <> / {text(selected.templateStatus === 'A' ? 'review' : 'viewDetails')}</>
                )}
              </div>
              <header className="template-detail__header">
                <div className="template-detail__identity">
                  <button
                    type="button"
                    className="template-detail__inline-back"
                    aria-label={text('backToCatalog')}
                    title={text('backToCatalog')}
                    aria-hidden={!detailCondensed || undefined}
                    tabIndex={detailCondensed ? 0 : -1}
                    onClick={closeDetails}
                  >
                    <ArrowLeft size={15} aria-hidden="true" />
                  </button>
                  {selected.pictureFileId ? (
                    <button
                      type="button"
                      className="template-detail__cover template-detail__cover--zoomable"
                      aria-label={text('cover')}
                      title={text('cover')}
                      onClick={() => setPreviewCover(true)}
                    >
                      <TemplateCover row={selected} />
                      <span className="template-detail__cover-zoom" aria-hidden="true">
                        <Maximize2 size={13} />
                      </span>
                    </button>
                  ) : (
                    <div className="template-detail__cover">
                      <TemplateCover row={selected} />
                    </div>
                  )}
                  <div className="template-detail__heading">
                    <h1 className="template-detail__title" tabIndex={-1} autoFocus>
                      {selected.templateName}
                    </h1>
                    {selected.templateMemo && <p>{selected.templateMemo}</p>}
                  </div>
                </div>
                {!canManage && (
                  <Button
                    type="primary"
                    className="template-detail__import"
                    onMouseEnter={prewarmImportChoices}
                    onFocus={prewarmImportChoices}
                    onClick={() => beginImport(selected)}
                  >
                    {text(access?.authenticated ? 'importTarget' : 'loginToImport')}
                    <ArrowRight size={14} className="template-detail-arrow" aria-hidden="true" />
                  </Button>
                )}
              </header>
            </div>
          </div>
          <div className="template-body">
            {!canManage && (
              <div className="template-columns">
                {readme}
                <aside className="template-paper template-detail__info">
                  <h2>{text('templateInfo')}</h2>
                  <Descriptions column={1} size="small">
                    <Descriptions.Item label={text('templateType')}>
                      <TypeBadge row={selected} />
                    </Descriptions.Item>
                    {selected.templateTags.length > 0 && (
                      <Descriptions.Item label={text('tags')}>
                        <div className="template-detail__tags">
                          {selected.templateTags.map((value) => (
                            <button
                              key={value}
                              type="button"
                              className="template-tag-pill"
                              onClick={() => selectTagFromDetail(value)}
                            >
                              {value}
                            </button>
                          ))}
                        </div>
                      </Descriptions.Item>
                    )}
                    {selected.syncedVersionLabel && (
                      <Descriptions.Item label={text('currentVersion')}>
                        <span className="template-version-tag">{selected.syncedVersionLabel}</span>
                      </Descriptions.Item>
                    )}
                    {selected.lastUpdateTime && (
                      <Descriptions.Item label={text('lastSync')}>
                        {new Date(selected.lastUpdateTime).toLocaleString()}
                      </Descriptions.Item>
                    )}
                  </Descriptions>
                  <ReadmeOutline article={articleRef} />
                </aside>
              </div>
            )}
            {canManage && (
              <TemplateMaintenance
                key={`${selected.templateId}:${selected.lastUpdator ?? ''}`}
                row={selected}
                cardOperation={cardOperations[selected.templateId]}
                onSync={
                  canSyncTemplate(selected)
                    ? () => void runCardAction(selected.templateId, 'sync')
                    : undefined
                }
                onDownload={
                  canSyncTemplate(selected)
                    ? () => void runCardAction(selected.templateId, 'download')
                    : undefined
                }
                onUpdate={(next) => updateRow(selected.templateId, next)}
                onContact={
                  access?.userCode && access.userCode !== selected.lastUpdator
                    ? (target) => setContact({ target, open: true })
                    : undefined
                }
              >
                {readme}
              </TemplateMaintenance>
            )}
          </div>
        </main>
      )}
      {target && access?.authenticated && (
        <TemplateImportTarget
          row={target}
          loadTenants={loadCachedUserTenants}
          loadTargets={loadCachedImportTargets}
          onClose={() => setTarget(undefined)}
        />
      )}
      {selected?.pictureFileId && previewCover && (
        <Modal
          open
          centered
          footer={null}
          width={920}
          className="template-modal template-cover-modal"
          classNames={{ mask: 'template-modal-mask' }}
          title={selected.templateName}
          onCancel={() => setPreviewCover(false)}
        >
          <div className="template-cover-modal__stage">
            <TemplateCover row={selected} />
          </div>
        </Modal>
      )}
      {contact && access?.userCode && (
        <Suspense fallback={<Spin size="small" />}>
          <ConnectionProvider
            currentUserCode={access.userCode}
            request={backendRequest}
            endpoint={`${resolveLocodeApiPrefix()}/ws`}
            tokenProvider={getAccessToken}
            fileUrlResolver={fileUrlResolver}
          >
            <ChatWindow
              modal
              showWorkGroups
              open={contact.open}
              currentUserCode={access.userCode}
              currentUserName={portalUser?.displayName}
              focusTarget={contact.target}
              onClose={() => setContact({ ...contact, open: false })}
              afterClose={() => setContact(undefined)}
            />
          </ConnectionProvider>
        </Suspense>
      )}
      {actionToast && (
        <div className="template-action-toast" role="alert" aria-live="assertive">
          <XCircle size={15} className="template-action-toast__icon" aria-hidden="true" />
          <span className="template-action-toast__text">{actionToast.message}</span>
          <button
            type="button"
            className="template-action-toast__close"
            aria-label={text('dismissNotice')}
            onClick={() => setActionToast(undefined)}
          >
            <X size={14} aria-hidden="true" />
          </button>
        </div>
      )}
    </TemplateCenterShell>
  );
}
