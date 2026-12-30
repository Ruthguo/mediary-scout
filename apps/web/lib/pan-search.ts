import type { ResourceCandidate, ResourceType } from "@media-track/workflow";
import {
  getAccountScopedSettings,
  getCurrentAccountId,
  PANSOU_BASE_URL_SETTING_KEY,
  UNAUTHENTICATED_ACCOUNT_ID,
} from "./workflow-runtime";
import { buildPanSouProviderChain, resolveUserPanSouBaseUrl } from "./pansou-chain";

/**
 * 盘搜直搜：关键词原样打到 PanSou，不走豆瓣、不做核心词处理、不做标题包含
 * 过滤 —— 和书籍/媒体获取的「智能」搜索互补，覆盖只想直接看原始结果的场景。
 * 只展示链接，不转存。
 */

/** 可展示的资源类型（manual 不是 PanSou 返回的类型，不展示）。 */
export type PanSearchType = Exclude<ResourceType, "manual">;

export const PAN_SEARCH_TYPES: PanSearchType[] = [
  "quark",
  "115",
  "uc",
  "tianyi",
  "123",
  "guangya",
  "magnet",
];

export const PAN_SEARCH_TYPE_LABELS: Record<PanSearchType, string> = {
  quark: "夸克",
  "115": "115",
  uc: "UC",
  tianyi: "天翼",
  "123": "123",
  guangya: "光鸭",
  magnet: "磁力",
};

export type PanSearchTypeFilter = PanSearchType | "all";

export function parsePanSearchType(value: string | undefined): PanSearchTypeFilter {
  return PAN_SEARCH_TYPES.includes(value as PanSearchType)
    ? (value as PanSearchType)
    : "all";
}

export const PAN_SEARCH_KEYWORD_MAX = 120;
export const PAN_SEARCH_RESULT_LIMIT = 100;

export function normalizePanKeyword(query: string): string {
  return query.trim().slice(0, PAN_SEARCH_KEYWORD_MAX);
}

export interface PanSearchLink {
  title: string;
  type: PanSearchType;
  source: string;
  url: string;
  password: string;
}

export interface PanSearchMapped {
  links: PanSearchLink[];
  /** PanSou 原始返回条数（未做任何过滤）。 */
  rawCount: number;
  /** 类型筛选 + 链接有效性 + 去重之后、截断之前的条数。 */
  filteredCount: number;
  truncated: boolean;
}

function panSearchLink(candidate: ResourceCandidate): PanSearchLink | null {
  if (!PAN_SEARCH_TYPES.includes(candidate.type as PanSearchType)) return null;
  const url = candidate.providerPayload.url;
  if (typeof url !== "string") return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:" && parsed.protocol !== "magnet:") {
      return null;
    }
  } catch {
    return null;
  }
  return {
    title: candidate.title || "未命名资源",
    type: candidate.type as PanSearchType,
    source: candidate.source,
    url,
    password: typeof candidate.providerPayload.password === "string" ? candidate.providerPayload.password : "",
  };
}

/** 纯函数：候选 → 展示列表。去重按 URL，保留先出现的一条。 */
export function mapPanSearchCandidates(
  candidates: ResourceCandidate[],
  typeFilter: PanSearchTypeFilter,
  limit: number = PAN_SEARCH_RESULT_LIMIT,
): PanSearchMapped {
  const seen = new Set<string>();
  const filtered: PanSearchLink[] = [];
  for (const candidate of candidates) {
    if (typeFilter !== "all" && candidate.type !== typeFilter) continue;
    const link = panSearchLink(candidate);
    if (!link || seen.has(link.url)) continue;
    seen.add(link.url);
    filtered.push(link);
  }
  return {
    links: filtered.slice(0, limit),
    rawCount: candidates.length,
    filteredCount: filtered.length,
    truncated: filtered.length > limit,
  };
}

export type PanSearchStatus =
  | "healthy"
  | "degraded"
  | "unreachable"
  | "protocol_error"
  | "empty"
  | "unauthenticated";

export interface PanSearchResult extends PanSearchMapped {
  keyword: string;
  status: PanSearchStatus;
}

export async function searchPanDirect(
  query: string,
  typeFilter: PanSearchTypeFilter,
): Promise<PanSearchResult> {
  const keyword = normalizePanKeyword(query);
  const empty: PanSearchMapped = { links: [], rawCount: 0, filteredCount: 0, truncated: false };
  if (!keyword) return { keyword, status: "empty", ...empty };
  // Fail-closed：未登录不读账号设置、不执行搜索（proxy 门禁之外的第二道）。
  const accountId = await getCurrentAccountId();
  if (accountId === UNAUTHENTICATED_ACCOUNT_ID) {
    return { keyword, status: "unauthenticated", ...empty };
  }
  const settings = getAccountScopedSettings(accountId);
  const provider = buildPanSouProviderChain({
    userBaseURL: resolveUserPanSouBaseUrl(await settings.getSetting(PANSOU_BASE_URL_SETTING_KEY)),
    allowedTypes: PAN_SEARCH_TYPES,
  });
  try {
    const snapshot = await provider.search({ keyword });
    return {
      keyword,
      status: snapshot.sourceHealth?.status ?? "healthy",
      ...mapPanSearchCandidates(snapshot.candidates, typeFilter),
    };
  } catch {
    return { keyword, status: "unreachable", ...empty };
  }
}
