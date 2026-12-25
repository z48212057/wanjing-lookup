import React, { useState } from "react";
import { createRoot } from "react-dom/client";
import AndroidPdfPage from "./AndroidPdfPage";
import "../wanjing-lookup-desktop/pdf.css";
import "./reader.css";

const params = new URLSearchParams(location.search);
const file = params.get("file") || "";
const initialPage = Number(params.get("page"));
const source = new URL(file, location.origin);
const valid = source.origin === location.origin && source.pathname.startsWith("/media/wanjing/") && /\.pdf$/i.test(source.pathname);

function Reader() {
  const [page, setPage] = useState(Number.isSafeInteger(initialPage) && initialPage > 0 ? initialPage : 1);
  const [pageCount, setPageCount] = useState(0);
  const changePage = (next: number) => {
    setPage(next);
    window.scrollTo(0, 0);
  };
  return <main>
    <header>
      <a className="reader-back" href="/close-reader" aria-label="返回查阅台">‹</a>
      <h1>{valid ? decodeURIComponent(source.pathname.split("/").at(-1) ?? "").replace(/\.pdf$/i, "") : "原版 PDF"}</h1>
      <nav aria-label="PDF 翻页">
        <button type="button" aria-label="上一页" disabled={page <= 1} onClick={() => changePage(page - 1)}>‹</button>
        <span aria-live="polite">{page}{pageCount > 0 ? ` / ${pageCount}` : ""}</span>
        <button type="button" aria-label="下一页" disabled={page >= pageCount} onClick={() => changePage(page + 1)}>›</button>
      </nav>
    </header>
    {valid ? <AndroidPdfPage url={source.pathname} page={page} label={`原版 PDF 第 ${page} 页`}
      onPageCount={setPageCount} showOriginalLink={false} /> : <p role="alert">找不到这份本地 PDF。</p>}
  </main>;
}

createRoot(document.getElementById("root")!).render(<Reader />);
