import { Suspense } from "react";
import Link from "next/link";
import { ExternalLink, Search } from "lucide-react";
import { AppSidebar } from "../../components/app-sidebar";
import { PanCopyButton } from "../../components/pan-copy-button";
import { GitHubNameplate } from "../../components/github-nameplate";
import { resolveGlobalWorkspace } from "../../lib/workflow-runtime";
import {
  normalizePanKeyword,
  parsePanSearchType,
  searchPanDirect,
  PAN_SEARCH_RESULT_LIMIT,
  PAN_SEARCH_TYPES,
  PAN_SEARCH_TYPE_LABELS,
  type PanSearchResult,
  type PanSearchTypeFilter,
} from "../../lib/pan-search";

// 盘搜直搜：关键词原样搜索、只看链接不转存。searchParams 是动态输入，
// 放进 Suspense 让静态壳先渲染（与 activity 页同构）。
export default function PanSearchPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; type?: string; w?: string }>;
}) {
  return (
    <Suspense fallback={<PanSearchShell />}>
      <PanSearchSurface searchParams={searchParams} />
    </Suspense>
  );
}

function PanSearchShell() {
  return (
    <div className="app-shell">
      <AppSidebar active="pan-search" />
      <main className="main product-main" aria-busy="true" />
    </div>
  );
}

function panSearchHref(q: string, type: PanSearchTypeFilter, w: string | undefined): string {
  const params = new URLSearchParams();
  if (q) params.set("q", q);
  if (type !== "all") params.set("type", type);
  if (w) params.set("w", w);
  const query = params.toString();
  return query ? `/pan-search?${query}` : "/pan-search";
}

async function PanSearchSurface({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; type?: string; w?: string }>;
}) {
  const { q, type, w } = await searchParams;
  const workspace = await resolveGlobalWorkspace(w);
  const keyword = normalizePanKeyword(q ?? "");
  const typeFilter = parsePanSearchType(type);
  const result: PanSearchResult | null = keyword
    ? await searchPanDirect(keyword, typeFilter)
    : null;

  return (
    <div className="app-shell">
      <AppSidebar active="pan-search" basePath={workspace.basePath} activeStorageId={workspace.activeStorageId} />
      <main className="main product-main">
        <div className="section-heading library-heading">
          <div>
            <h1>盘搜直搜</h1>
            <p>关键词原样搜索盘搜，原始结果直接看 —— 只复制链接，不转存</p>
          </div>
        </div>

        <form className="search-form pan-search-form" role="search" action="/pan-search" method="get">
          {typeFilter !== "all" ? <input type="hidden" name="type" value={typeFilter} /> : null}
          {w ? <input type="hidden" name="w" value={w} /> : null}
          <label className="search-box search-box-large">
            <Search size={18} aria-hidden />
            <input
              key={keyword}
              name="q"
              aria-label="盘搜关键词"
              placeholder="输入关键词，直接搜网盘资源"
              defaultValue={keyword}
              maxLength={120}
            />
          </label>
          <button className="primary-button" type="submit">
            <Search size={16} aria-hidden />
            搜索
          </button>
        </form>

        {result ? (
          <>
            <nav className="pan-filter-row" aria-label="按网盘类型筛选">
              <Link
                className={`pan-filter-chip ${typeFilter === "all" ? "is-active" : ""}`}
                href={panSearchHref(keyword, "all", w)}
              >
                全部
              </Link>
              {PAN_SEARCH_TYPES.map((t) => (
                <Link
                  key={t}
                  className={`pan-filter-chip ${typeFilter === t ? "is-active" : ""}`}
                  href={panSearchHref(keyword, t, w)}
                >
                  {PAN_SEARCH_TYPE_LABELS[t]}
                </Link>
              ))}
            </nav>
            <PanSearchResults result={result} typeFilter={typeFilter} />
          </>
        ) : (
          <div className="quiet-state">
            <strong>输入关键词开始直搜</strong>
            <span>不走豆瓣、不改关键词、不按标题过滤，盘搜返回什么就显示什么</span>
          </div>
        )}
        <GitHubNameplate />
      </main>
    </div>
  );
}

function PanSearchResults({
  result,
  typeFilter,
}: {
  result: PanSearchResult;
  typeFilter: PanSearchTypeFilter;
}) {
  if (result.status === "unauthenticated") {
    return (
      <div className="quiet-state">
        <strong>请先登录</strong>
        <span>登录后才能使用盘搜直搜</span>
      </div>
    );
  }
  if (result.status === "unreachable" || result.status === "protocol_error") {
    return (
      <div className="quiet-state">
        <strong>搜索源暂时不可用</strong>
        <span>这次没能连上盘搜搜索源（不是没搜到），稍后重试，或去设置里检查搜索源配置</span>
      </div>
    );
  }
  return (
    <>
      <p className="pan-result-count">
        原始返回 {result.rawCount} 条，筛选后 {result.filteredCount} 条
        {result.truncated ? `，仅显示前 ${PAN_SEARCH_RESULT_LIMIT} 条` : ""}
        {result.status === "degraded" ? "（部分搜索源不可用，结果可能不完整）" : ""}
      </p>
      {result.links.length === 0 ? (
        <div className="quiet-state">
          <strong>没搜到</strong>
          <span>
            {result.rawCount > 0
              ? typeFilter === "all"
                ? "盘搜有返回，但没有可展示的有效链接"
                : `盘搜返回了 ${result.rawCount} 条，但没有「${PAN_SEARCH_TYPE_LABELS[typeFilter]}」类型的有效链接，换个类型或看全部`
              : "盘搜对这个关键词没有任何返回，换个关键词试试"}
          </span>
        </div>
      ) : (
        <ul className="pan-result-list">
          {result.links.map((link) => (
            <li key={link.url} className="pan-result-card">
              <div className="pan-result-main">
                <span className="pan-result-title">{link.title}</span>
                <span className="pan-result-meta">
                  <span className="hub-badge tone-muted">{PAN_SEARCH_TYPE_LABELS[link.type]}</span>
                  {link.source ? <span className="pan-result-source">{link.source}</span> : null}
                  {link.password ? <span className="pan-result-source">提取码 {link.password}</span> : null}
                </span>
              </div>
              <div className="pan-result-actions">
                <a
                  className="secondary-button"
                  href={link.url}
                  target="_blank"
                  rel="noreferrer noopener"
                >
                  <ExternalLink size={14} aria-hidden />
                  打开
                </a>
                <PanCopyButton text={link.url} label="复制链接" />
                {link.password ? <PanCopyButton text={link.password} label="复制提取码" /> : null}
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
