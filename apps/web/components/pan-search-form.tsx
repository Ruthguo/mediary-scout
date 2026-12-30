"use client";

import { useTransition } from "react";
import { Loader2, Search } from "lucide-react";
import { useRouter } from "next/navigation";
import type { PanSearchTypeFilter } from "../lib/pan-search";

/**
 * 盘搜直搜表单。原生 GET 是整页导航，搜索要等数秒、期间整页空白（黑屏）；
 * 改为软导航（与 search-form.tsx 同构）：壳和表单留在原地，只有结果区
 * Suspense 显示 loading。useTransition 提供 pending 状态，按钮禁用 +
 * 「搜索中…」。action/method/hidden 字段保留，无 JS 时仍可原生 GET。
 */
export function PanSearchForm({
  defaultKeyword = "",
  typeFilter = "all",
  w,
}: {
  defaultKeyword?: string;
  typeFilter?: PanSearchTypeFilter;
  w?: string | undefined;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <form
      className="search-form pan-search-form"
      role="search"
      action="/pan-search"
      method="get"
      aria-busy={pending}
      onSubmit={(event) => {
        event.preventDefault();
        const value = String(new FormData(event.currentTarget).get("q") ?? "").trim();
        const params = new URLSearchParams();
        if (value) params.set("q", value);
        if (typeFilter !== "all") params.set("type", typeFilter);
        if (w) params.set("w", w);
        const query = params.toString();
        startTransition(() => {
          router.push(query ? `/pan-search?${query}` : "/pan-search");
        });
      }}
    >
      {typeFilter !== "all" ? <input type="hidden" name="type" value={typeFilter} /> : null}
      {w ? <input type="hidden" name="w" value={w} /> : null}
      <label className="search-box search-box-large">
        <Search size={18} aria-hidden />
        {/* key 让 URL 关键词变化（前进/后退、点筛选）时输入框同步，
            输入过程中保持非受控不重渲染（与 search-form.tsx 一致）。 */}
        <input
          key={defaultKeyword}
          name="q"
          aria-label="盘搜关键词"
          placeholder="输入关键词，直接搜网盘资源"
          defaultValue={defaultKeyword}
          maxLength={120}
        />
      </label>
      <button className="primary-button" type="submit" disabled={pending}>
        {pending ? (
          <Loader2 size={16} className="spin" aria-hidden />
        ) : (
          <Search size={16} aria-hidden />
        )}
        {pending ? "搜索中…" : "搜索"}
      </button>
    </form>
  );
}
