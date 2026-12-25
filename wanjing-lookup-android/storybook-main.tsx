import React from "react";
import { createRoot } from "react-dom/client";
import WanjingLookupDesk from "../apps/client/src/WanjingLookupDesk";
import AndroidPdfPage from "./AndroidPdfPage";
import "../apps/client/src/wanjing-lookup-desk.css";
import "./touch.css";

document.addEventListener("click", event => {
  const link = (event.target as Element | null)?.closest<HTMLAnchorElement>("a[target='_blank']");
  if (!link) return;
  const source = new URL(link.href);
  if (source.origin !== location.origin || !source.pathname.startsWith("/media/wanjing/") || !/\.pdf$/i.test(source.pathname)) return;
  event.preventDefault();
  const reader = new URL("/pdf.html", location.origin);
  reader.searchParams.set("file", source.pathname);
  reader.searchParams.set("page", new URLSearchParams(source.hash.slice(1)).get("page") || "1");
  location.assign(reader.href);
});

createRoot(document.getElementById("root")!).render(<WanjingLookupDesk touch PdfPage={AndroidPdfPage} />);
