import { Loader2 } from "lucide-react";
import { AppSidebar } from "./app-sidebar";

/**
 * 盘搜直搜的可见 loading 状态。PanSou 一次搜索要向多个频道轮询数秒，
 * 结果区等待期间必须有转圈 + 文案 + 骨架屏，不能只剩深色空 main（黑屏）。
 * 页面内结果区 Suspense、整页 loading.tsx、页面外层壳 fallback 共用这一套。
 */
export function PanSearchLoading({ keyword }: { keyword?: string }) {
  return (
    <div className="pan-loading" role="status" aria-busy="true" aria-live="polite">
      <div className="pan-loading-status">
        <Loader2 size={20} className="spin" aria-hidden />
        <span>
          <strong>{keyword ? `正在搜索『${keyword}』…` : "正在加载盘搜直搜…"}</strong>
          <span className="pan-loading-note">
            盘搜要向多个频道查询，通常需要几秒
          </span>
        </span>
      </div>
      <div className="pan-skeleton-list" aria-hidden="true">
        <div className="skeleton pan-skeleton-card" />
        <div className="skeleton pan-skeleton-card" />
        <div className="skeleton pan-skeleton-card" />
      </div>
    </div>
  );
}

/** 整页 loading 壳：侧边栏 + 标题 + 可见 loading，覆盖从侧边栏进入、
 *  刷新带 q 的 URL 等整页导航场景。 */
export function PanSearchLoadingShell() {
  return (
    <div className="app-shell">
      <AppSidebar active="pan-search" />
      <main className="main product-main" aria-busy="true">
        <div className="section-heading library-heading">
          <div>
            <h1>盘搜直搜</h1>
            <p>关键词原样搜索盘搜，原始结果直接看 —— 只复制链接，不转存</p>
          </div>
        </div>
        <PanSearchLoading />
      </main>
    </div>
  );
}
