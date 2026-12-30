import { PanSearchLoadingShell } from "../../components/pan-search-loading";

/**
 * 整页导航（从侧边栏进入、刷新带 q 的 URL）时的即时 loading 壳：
 * 侧边栏 + 标题 + 转圈/骨架屏，避免搜索数秒期间只剩深色空页（黑屏）。
 * 页内搜索/切筛选走 page.tsx 里结果区的 keyed Suspense，不经过这里。
 */
export default function PanSearchRouteLoading() {
  return <PanSearchLoadingShell />;
}
