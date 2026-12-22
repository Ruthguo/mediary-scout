import { normalizeTitleForContainment, type ResourceCandidate, type ResourceType } from "@media-track/workflow";
import { getAccountScopedSettings, getCurrentAccountId, PANSOU_BASE_URL_SETTING_KEY } from "./workflow-runtime";
import { buildPanSouProviderChain, resolveUserPanSouBaseUrl } from "./pansou-chain";

export interface BookLink {
  title: string;
  evidence: string;
  type: ResourceType;
  source: string;
  url: string;
  password: string;
}

export interface BookSearchResult {
  links: BookLink[];
  status: "healthy" | "degraded" | "unreachable" | "protocol_error";
}

function bookLink(candidate: ResourceCandidate): BookLink | null {
  const url = candidate.providerPayload.url;
  if (typeof url !== "string") return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:" && parsed.protocol !== "magnet:") return null;
  } catch {
    return null;
  }
  return {
    title: candidate.title || "未命名资源",
    evidence: typeof candidate.providerPayload.content === "string" ? candidate.providerPayload.content : "",
    type: candidate.type,
    source: candidate.source,
    url,
    password: typeof candidate.providerPayload.password === "string" ? candidate.providerPayload.password : "",
  };
}

const VOLUME_NUMBER = "[0-9]+|[一二三四五六七八九十百千两]+";
const VOLUME_SUFFIX_PATTERNS: RegExp[] = [
  // 青之芦苇（1-5） / 三体（全三册） / 三体（上）
  new RegExp(`[（(【\\[]\\s*(?:(?:全|共)\\s*)?(?:第\\s*)?(?:${VOLUME_NUMBER})(?:\\s*[-–—~～至]\\s*(?:${VOLUME_NUMBER}))?\\s*(?:卷|册|本|集)?\\s*[）)】\\]]$`),
  new RegExp(`[（(【\\[]\\s*[上中下]\\s*[）)】\\]]$`),
  // 三体 第1卷 / 三体 第一册 / 三体 第1-3卷
  new RegExp(`\\s*第\\s*(?:${VOLUME_NUMBER})(?:\\s*[-–—~～至]\\s*(?:${VOLUME_NUMBER}))?\\s*(?:卷|册|本|部|集)$`),
  // 三体 卷一
  new RegExp(`\\s*[卷册]\\s*(?:${VOLUME_NUMBER})$`),
  // 三体 上册 / 三体 下卷
  /\s*[上中下]\s*(?:册|卷|本|部)$/,
  // 三体 全三册 / 三体 共3本
  new RegExp(`\\s*(?:全|共)\\s*(?:${VOLUME_NUMBER})\\s*(?:册|本|卷)$`),
  // 青之芦苇 1-5 / 青之芦苇1-5卷
  /\d{1,4}\s*[-–—~～]\s*\d{1,4}\s*(?:卷|册|本)?$/,
];

/** Douban titles often carry a volume suffix (《青之芦苇 1-5》) that resource
 *  titles almost never repeat verbatim. Searching/filtering by the full title
 *  therefore misses every candidate, so derive the core title for matching.
 *  Only trailing volume markers are stripped; a title that is itself numeric
 *  (《1984》) or would become too short is returned unchanged. */
export function coreBookTitle(bookTitle: string): string {
  let title = bookTitle.trim();
  for (;;) {
    let stripped = title;
    for (const pattern of VOLUME_SUFFIX_PATTERNS) {
      stripped = stripped.replace(pattern, "").trim();
    }
    // 三体 2 -> 三体, but keep Latin/numeric titles such as "Catch 22" intact:
    // only strip a bare trailing volume number after a CJK core title.
    stripped = stripped.replace(/^([\u3400-\u9fff][\u3400-\u9fff\s·・:：-]*?)\s+\d{1,3}$/u, "$1").trim();
    stripped = stripped.replace(/[\s:：·・\-–—]+$/u, "").trim();
    if (stripped === title) return title;
    if (normalizeTitleForContainment(stripped).length < 2) return title;
    title = stripped;
  }
}

/** PanSou is a general media index. Keep title matches here; the acquisition
 * agent decides whether a candidate is a real book resource. */
export function isBookResourceTitle(candidateTitle: string, bookTitle: string): boolean {
  const name = normalizeTitleForContainment(coreBookTitle(bookTitle));
  const candidate = normalizeTitleForContainment(candidateTitle);
  if (name.length < 2 || !candidate.includes(name)) return false;
  return true;
}

/** PanSou is ordered for broad media search, so a book's exact title can be
 * buried behind unrelated titles that merely contain one character. Rank the
 * candidates before the caller's safety limit is applied. */
export function bookResourceRank(candidateTitle: string, bookTitle: string): number {
  const title = normalizeTitleForContainment(candidateTitle);
  const name = normalizeTitleForContainment(coreBookTitle(bookTitle));
  const fullName = normalizeTitleForContainment(bookTitle);
  let score = title === fullName ? 1000
    : fullName !== name && title.includes(fullName) ? 700
    : title === name ? 600
    : title.includes(name) ? 300
    : 0;
  if (/小说文学|电子书|ebook|全格式|文字版|精校|kindle/i.test(candidateTitle)) score += 180;
  if (/\b(epub|azw3?|mobi|txt|pdf)\b|\.(epub|azw3?|mobi|txt|pdf)(?:$|[\s._-])/i.test(candidateTitle)) score += 120;
  if (/短剧|电视剧|电影|动漫|有声|听书|朗读|音频|音乐|游戏|课程/i.test(candidateTitle)) score -= 800;
  return score;
}

export async function searchBookLinks(query: string, accountId?: string): Promise<BookSearchResult> {
  const bookTitle = query.trim().slice(0, 120);
  if (!bookTitle) return { links: [], status: "healthy" };
  // Search by the core title: PanSou indexes 《青之芦苇》, not 《青之芦苇 1-5》.
  // Filtering/ranking still receive the full title so exact-volume resources
  // rank ahead of core-title-only matches.
  const keyword = coreBookTitle(bookTitle);
  const settings = getAccountScopedSettings(accountId ?? await getCurrentAccountId());
  const provider = buildPanSouProviderChain({
    userBaseURL: resolveUserPanSouBaseUrl(await settings.getSetting(PANSOU_BASE_URL_SETTING_KEY)),
    // Offline magnets are currently confirmed by VIDEO landing in the storage
    // executors; an ebook can be cancelled as a miss. Book transfer uses shares.
    allowedTypes: ["115", "quark", "uc", "tianyi", "123", "guangya"],
  });
  try {
    const snapshot = await provider.search({ keyword });
    return {
      links: snapshot.candidates
        .filter((candidate) => isBookResourceTitle(candidate.title, bookTitle))
        .map(bookLink)
        .filter((link): link is BookLink => link !== null)
        .sort((a, b) => bookResourceRank(b.title, bookTitle) - bookResourceRank(a.title, bookTitle))
        .slice(0, 80),
      status: snapshot.sourceHealth?.status ?? "healthy",
    };
  } catch {
    return { links: [], status: "unreachable" };
  }
}
