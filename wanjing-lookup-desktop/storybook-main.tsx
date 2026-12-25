import React, { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import WanjingLookupDesk from "../apps/client/src/WanjingLookupDesk";
import WanjingLookupPdfPage, { type LookupPdfPageProps } from "../apps/client/src/WanjingLookupPdfPage";
import "../apps/client/src/wanjing-lookup-desk.css";
import "./segments.css";

function DesktopPdfPage(props: LookupPdfPageProps) {
  return <WanjingLookupPdfPage {...props} useByteRanges />;
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <WanjingLookupDesk compactStoryImages PdfPage={DesktopPdfPage} />
  </StrictMode>
);
