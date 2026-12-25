import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import type { RenderTask } from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";

export type LookupPdfPageProps = {
  url: string;
  page: number;
  label: string;
  onPageCount?: (count: number) => void;
  showOriginalLink?: boolean;
  previewWidth?: number;
  readingTitle?: ReactNode;
  useByteRanges?: boolean;
};

export default function WanjingLookupPdfPage({ url, page, label, onPageCount, showOriginalLink = true, previewWidth = 1800, useByteRanges = false }: LookupPdfPageProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");

  useEffect(() => {
    const target = canvas.current;
    if (!target) return;
    let active = true;
    let destroy: (() => Promise<void>) | undefined;
    let render: RenderTask | undefined;
    const transfer = new AbortController();
    setStatus("loading");

    void (async () => {
      const pdfjs = await import("pdfjs-dist");
      if (!active) return;
      pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
      const options = { disableAutoFetch: true, disableStream: true, isEvalSupported: false };
      const readRange = async (begin: number, end: number, expectedLength?: number) => {
        const response = await fetch(url, {
          headers: { Range: `bytes=${begin}-${end - 1}` },
          signal: transfer.signal
        });
        const match = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(response.headers.get("content-range") ?? "");
        const total = Number(match?.[3]);
        if (response.status !== 206 || !match || !Number.isSafeInteger(total) || total <= begin ||
            Number(match[1]) !== begin || Number(match[2]) !== Math.min(end, total) - 1 ||
            (expectedLength !== undefined && expectedLength !== total)) {
          void response.body?.cancel().catch(() => {});
          throw new Error("无法分段读取本地 PDF");
        }
        const bytes = new Uint8Array(await response.arrayBuffer());
        if (bytes.length !== Math.min(end, total) - begin) throw new Error("本地 PDF 数据不完整");
        return { bytes, total };
      };
      let range: InstanceType<typeof pdfjs.PDFDataRangeTransport> | undefined;
      if (useByteRanges) {
        // PDF.js normally chooses a network adapter from the URL scheme.
        // The desktop protocol explicitly supports bounded byte requests.
        const first = await readRange(0, 65536);
        if (!active) return;
        class LocalPdfRange extends pdfjs.PDFDataRangeTransport {
          requestDataRange(begin: number, end: number) {
            void readRange(begin, end, first.total).then(({ bytes }) => {
              if (active && !transfer.signal.aborted) this.onDataRange(begin, bytes);
            }).catch(() => {
              if (!active || transfer.signal.aborted) return;
              transfer.abort();
              void destroy?.().catch(() => {});
              setStatus("error");
            });
          }
          abort() { transfer.abort(); }
        }
        range = new LocalPdfRange(first.total, first.bytes, true);
      }
      const task = pdfjs.getDocument(range ? { ...options, range } : { ...options, url });
      destroy = () => task.destroy();
      const pdf = await task.promise;
      if (!active) return;
      onPageCount?.(pdf.numPages);
      const original = await pdf.getPage(page);
      if (!active) return;
      const context = target.getContext("2d");
      if (!context) throw new Error("无法显示 PDF 页面");
      const viewport = original.getViewport({ scale: previewWidth / original.getViewport({ scale: 1 }).width });
      target.width = Math.ceil(viewport.width);
      target.height = Math.ceil(viewport.height);
      render = original.render({ canvasContext: context, viewport });
      await render.promise;
      if (active) setStatus("ready");
    })().catch(() => {
      if (active) setStatus("error");
    });
    return () => {
      active = false;
      transfer.abort();
      render?.cancel();
      void destroy?.().catch(() => {});
      target.width = 0;
      target.height = 0;
    };
  }, [url, page, onPageCount, previewWidth, useByteRanges]);

  return (
    <div className="lookup-pdf-preview">
      {status === "loading" && <p role="status">正在读取原版页面…</p>}
      {status === "error" && <p role="status">{showOriginalLink ? "无法在页内显示，请用下方链接打开 PDF。" : "无法读取此页，请检查本地素材。"}</p>}
      <canvas ref={canvas} role="img" aria-label={label} hidden={status !== "ready"} />
      {showOriginalLink && <a href={`${url}#page=${page}`} target="_blank" rel="noreferrer">在 PDF 中打开第 {page} 页</a>}
    </div>
  );
}
