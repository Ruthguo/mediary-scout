import { describe, expect, it } from "vitest";
import type { ResourceCandidate, ResourceType } from "@media-track/workflow";
import {
  mapPanSearchCandidates,
  normalizePanKeyword,
  parsePanSearchType,
  PAN_SEARCH_TYPE_LABELS,
} from "./pan-search";

function candidate(
  title: string,
  type: ResourceType,
  url: unknown,
  extra: Record<string, unknown> = {},
): ResourceCandidate {
  return {
    id: `${type}-${title}`,
    snapshotId: "snap",
    index: 0,
    title,
    type,
    source: "test-source",
    providerPayload: { url, ...extra },
  };
}

describe("pan direct search keyword/type parsing", () => {
  it("trims and caps the keyword without rewriting it", () => {
    expect(normalizePanKeyword("  没药花园合集  ")).toBe("没药花园合集");
    expect(normalizePanKeyword("x".repeat(200))).toHaveLength(120);
    expect(normalizePanKeyword("   ")).toBe("");
  });

  it("accepts known type filters and falls back to all", () => {
    expect(parsePanSearchType("quark")).toBe("quark");
    expect(parsePanSearchType("magnet")).toBe("magnet");
    expect(parsePanSearchType("manual")).toBe("all");
    expect(parsePanSearchType("bogus")).toBe("all");
    expect(parsePanSearchType(undefined)).toBe("all");
  });

  it("labels every displayable type", () => {
    expect(PAN_SEARCH_TYPE_LABELS.quark).toBe("夸克");
    expect(PAN_SEARCH_TYPE_LABELS.magnet).toBe("磁力");
    expect(Object.keys(PAN_SEARCH_TYPE_LABELS)).toHaveLength(7);
  });
});

describe("pan direct search candidate mapping", () => {
  it("keeps raw candidates without title filtering and dedupes by url", () => {
    const mapped = mapPanSearchCandidates(
      [
        candidate("完全不含关键词的标题", "quark", "https://example.com/a"),
        candidate("重复链接", "quark", "https://example.com/a"),
        candidate("磁力一条", "magnet", "magnet:?xt=urn:btih:abc"),
      ],
      "all",
    );
    expect(mapped.rawCount).toBe(3);
    expect(mapped.filteredCount).toBe(2);
    expect(mapped.links.map((link) => link.title)).toEqual(["完全不含关键词的标题", "磁力一条"]);
    expect(mapped.truncated).toBe(false);
  });

  it("filters by type and drops invalid protocols / manual / missing urls", () => {
    const mapped = mapPanSearchCandidates(
      [
        candidate("夸克一条", "quark", "https://example.com/q", { password: "abcd" }),
        candidate("115 一条", "115", "https://example.com/115"),
        candidate("危险协议", "quark", "javascript:alert(1)"),
        candidate("手动类型", "manual", "https://example.com/m"),
        candidate("没有链接", "quark", undefined),
        candidate("坏链接", "quark", "not a url"),
      ],
      "quark",
    );
    expect(mapped.rawCount).toBe(6);
    expect(mapped.filteredCount).toBe(1);
    expect(mapped.links[0]?.password).toBe("abcd");
  });

  it("truncates at the limit and reports it", () => {
    const many = Array.from({ length: 5 }, (_, i) =>
      candidate(`条目 ${i}`, "uc", `https://example.com/${i}`),
    );
    const mapped = mapPanSearchCandidates(many, "all", 3);
    expect(mapped.links).toHaveLength(3);
    expect(mapped.filteredCount).toBe(5);
    expect(mapped.truncated).toBe(true);
  });

  it("falls back to a placeholder title and empty password", () => {
    const mapped = mapPanSearchCandidates(
      [candidate("", "tianyi", "https://example.com/t")],
      "all",
    );
    expect(mapped.links[0]?.title).toBe("未命名资源");
    expect(mapped.links[0]?.password).toBe("");
  });
});
