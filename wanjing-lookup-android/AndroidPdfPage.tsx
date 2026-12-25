import React, { useEffect, useState } from "react";
import type { LookupPdfPageProps } from "../apps/client/src/WanjingLookupPdfPage";
import WanjingTouchImageViewer from "../apps/client/src/WanjingTouchImageViewer";

function localPdfUrl(endpoint: string, source: string, options: Record<string, string> = {}) {
  const file = new URL(source, location.origin);
  const target = new URL(`/pdf-local/${endpoint}`, location.origin);
  target.searchParams.set("file", decodeURIComponent(file.pathname));
  for (const [name, value] of Object.entries(options)) target.searchParams.set(name, value);
  return target.href;
}

export default function AndroidPdfPage({ url, page, label, onPageCount, showOriginalLink = true, previewWidth = 2200, readingTitle }: LookupPdfPageProps) {
  const source = localPdfUrl("page.webp", url, { page: String(page), edge: String(previewWidth) });
  const [status, setStatus] = useState<{ source: string; value: "ready" | "error" }>();
  const [attempt, setAttempt] = useState(0);
  const key = `${source}&retry=${attempt}`;
  const state = status?.source === key ? status.value : "loading";

  useEffect(() => {
    if (!onPageCount) return;
    const abort = new AbortController();
    void fetch(localPdfUrl("info.json", url), { signal: abort.signal })
      .then(async response => {
        if (!response.ok) throw Error("PDF metadata unavailable");
        const { pageCount } = await response.json();
        if (!Number.isSafeInteger(pageCount) || pageCount < 1) throw Error("PDF page count unavailable");
        if (!abort.signal.aborted) onPageCount(pageCount);
      })
      .catch(() => {});
    return () => abort.abort();
  }, [url, onPageCount, attempt]);

  if (readingTitle) return <WanjingTouchImageViewer key={key} source={key} alt={label} readingTitle={readingTitle}
    onRetry={() => setAttempt(value => value + 1)}
    extraTools={<a className="lookup-opening-pdf" href={`${url}#page=${page}`} target="_blank" rel="noreferrer"
      aria-label={`在 PDF 中打开第 ${page} 页`}>原版 PDF</a>} />;

  return <div className="lookup-pdf-preview">
    {state === "loading" && <p role="status">正在读取原版页面…</p>}
    {state === "error" ? <div role="status">
      <p>这一页暂时没能打开。</p>
      <button type="button" className="lookup-pdf-retry" onClick={() => setAttempt(value => value + 1)}>重新读取</button>
    </div> : <img key={key} className="lookup-page-image" src={key} alt={label} hidden={state !== "ready"}
      onLoad={() => setStatus({ source: key, value: "ready" })}
      onError={() => setStatus({ source: key, value: "error" })} />}
    {showOriginalLink && <a href={`${url}#page=${page}`} target="_blank" rel="noreferrer">在 PDF 中打开第 {page} 页</a>}
  </div>;
}
