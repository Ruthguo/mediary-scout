"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Copy } from "lucide-react";

/**
 * 复制按钮：优先 Clipboard API，失败时退到 textarea + execCommand（纯 HTTP
 * 局域网等无剪贴板权限的上下文），再失败则亮出只读输入框供手动复制。
 */
export function PanCopyButton({ text, label }: { text: string; label: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  async function copy() {
    let ok = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        ok = true;
      }
    } catch {
      ok = false;
    }
    if (!ok) {
      try {
        const ta = document.createElement("textarea");
        ta.value = text;
        ta.setAttribute("readonly", "");
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        try {
          ta.select();
          ok = document.execCommand("copy");
        } finally {
          document.body.removeChild(ta);
        }
      } catch {
        ok = false;
      }
    }
    setState(ok ? "copied" : "failed");
    if (timer.current) clearTimeout(timer.current);
    if (ok) timer.current = setTimeout(() => setState("idle"), 1600);
  }

  return (
    <span className="pan-copy-wrap">
      <button type="button" className="secondary-button pan-copy-button" onClick={copy}>
        {state === "copied" ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />}
        {state === "copied" ? "已复制" : label}
      </button>
      {state === "failed" ? (
        <span className="pan-copy-failed">
          复制失败，请手动复制：
          <input
            readOnly
            value={text}
            aria-label={`手动复制${label}`}
            onFocus={(event) => event.currentTarget.select()}
          />
        </span>
      ) : null}
    </span>
  );
}
