import React, { useState } from "react";
import { createRoot } from "react-dom/client";
import WanjingLookupPdfPage from "../apps/client/src/WanjingLookupPdfPage";
import "./pdf.css";

const params = new URLSearchParams(location.search);
const file = params.get("file") ?? "";
const number = Number(params.get("page"));
const initialPage = Number.isSafeInteger(number) && number > 0 ? number : 1;
const name = file ? decodeURIComponent(file.split("/").at(-1) ?? "").replace(/\.pdf$/i, "") : "";

function Reader() {
  const [page, setPage] = useState(initialPage);
  const [pageCount, setPageCount] = useState<number>();
  return (
    <main>
      <header>
        <h1>{name}</h1>
        <nav aria-label="PDF 翻页">
          <button type="button" aria-label="上一页" disabled={page <= 1} onClick={() => setPage(page - 1)}>‹</button>
          <span aria-live="polite">{page}{pageCount ? ` / ${pageCount}` : ""}</span>
          <button type="button" aria-label="下一页" disabled={!pageCount || page >= pageCount} onClick={() => setPage(page + 1)}>›</button>
        </nav>
      </header>
      <WanjingLookupPdfPage url={file} page={page} label={`原版 PDF 第 ${page} 页`}
        onPageCount={setPageCount} showOriginalLink={false} useByteRanges />
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<Reader />);
