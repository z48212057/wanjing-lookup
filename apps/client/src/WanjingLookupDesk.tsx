import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import WanjingLookupPdfPage from "./WanjingLookupPdfPage";
import type { LookupPdfPageProps } from "./WanjingLookupPdfPage";
import type { ComponentType } from "react";
import WanjingTouchImageViewer from "./WanjingTouchImageViewer";
import { startLocations, worldPageFor } from "./wanjing-lookup-books";

type StoryImageBook = {
  id: string;
  name: string;
  pdf: string;
  count: number;
  entries: Record<string, string[]>;
};

type StoryImageIndex = {
  mediaBase: string;
  books: StoryImageBook[];
  lookupBooks?: StoryImageBook[];
  secretPageByNumber?: Record<string, number>;
  pdfs: Array<{ id: string; name: string; file: string; exists: boolean }>;
};

type StoryCatalogBook = {
  id: string;
  name: string;
  recordCount: number;
  storyIds: Array<{ number: number; records: number }>;
};

type StoryCatalog = { books: StoryCatalogBook[] };
type LoadedIndexes = {
  images: StoryImageIndex;
  catalog: StoryCatalog;
  cards: Record<string, string>;
  books: StoryImageBook[];
};
type IntroStep = "welcome" | "launch" | "escape" | "start";

const BOOK_ICON_PATHS: Record<string, string> = {
  depart: "/assets/wanjing/book-icons/depart.png",
  move: "/assets/wanjing/book-icons/move.png",
  look: "/assets/wanjing/book-icons/look.png",
  engage: "/assets/wanjing/book-icons/engage.png",
  help: "/assets/wanjing/book-icons/help.png",
  take: "/assets/wanjing/book-icons/take.png",
  overpower: "/assets/wanjing/book-icons/overpower.png",
  world: "/assets/wanjing/book-icons/world.svg",
  secrets: "/assets/wanjing/book-icons/secrets.svg"
};

const cardTypeNames: Record<string, string> = {
  animal: "动物牌",
  building: "构筑物牌",
  character: "智慧生物牌",
  elemental: "元素牌",
  encounter: "遭遇牌",
  goal: "目标牌",
  item: "物品牌",
  location: "地图牌",
  plant: "植物牌",
  spell: "能力牌"
};

const formatCardNumber = (number: number) => String(number).padStart(3, "0");
const isExtraBook = (id: string) => id === "secrets" || id === "world";
const bookName = (book: StoryImageBook) => isExtraBook(book.id) ? book.name : `${book.name}故事书`;
const safeNumber = (value: string | null): number | undefined => {
  if (!value || !/^\d+$/.test(value)) return undefined;
  const number = Number(value);
  return Number.isSafeInteger(number) ? number : undefined;
};
const mediaUrl = (base: string, relativePath: string) =>
  `${base}/${relativePath.split("/").map(encodeURIComponent).join("/")}`;

type LookupNumberEntryProps = {
  id: string;
  label: string;
  describedBy?: string;
  placeholder: string;
  value: string;
  onChange: (value: string) => void;
  keypadLabel: string;
  keypadOpen: boolean;
  toggleKeypad: () => void;
  ready: boolean;
  touch?: boolean;
};

function LookupNumberEntry(props: LookupNumberEntryProps) {
  const { id, label, describedBy, placeholder, value, onChange, keypadLabel, keypadOpen, toggleKeypad, ready } = props;
  const keypadId = `${id}-keypad`;
  return (
    <>
      <div className="lookup-query-line">
        <input
          id={id}
          value={value}
          onChange={event => onChange(event.target.value)}
          inputMode={props.touch ? "none" : "numeric"}
          readOnly={props.touch}
          autoComplete="off"
          placeholder={placeholder}
          aria-label={label}
          aria-describedby={describedBy}
        />
        {!props.touch && <button
          className="lookup-keypad-toggle"
          type="button"
          aria-expanded={keypadOpen}
          aria-controls={keypadId}
          onClick={toggleKeypad}
        >
          {keypadOpen ? "收起" : "数字键"}
        </button>}
        <button type="submit" disabled={!ready}>查找</button>
      </div>
      <div id={keypadId} className="lookup-keypad" role="group" aria-label={keypadLabel} hidden={!keypadOpen}>
        {Array.from("123456789").map(digit => (
          <button key={digit} type="button" className="lookup-keypad-digit" onClick={() => onChange(value + digit)}>{digit}</button>
        ))}
        <button type="button" disabled={!value} onClick={() => onChange("")}>清空</button>
        <button type="button" className="lookup-keypad-digit" onClick={() => onChange(value + "0")}>0</button>
        <button type="button" disabled={!value} onClick={() => onChange(value.slice(0, -1))}>退格</button>
        <button type="submit" className="lookup-keypad-search" disabled={!ready || safeNumber(value.trim()) === undefined}>查找</button>
      </div>
    </>
  );
}

async function loadIndexes(): Promise<LoadedIndexes> {
  const [imagesResponse, catalogResponse, cardsResponse] = await Promise.all([
    fetch("/assets/wanjing/story-images.json"),
    fetch("/assets/wanjing/storybook-catalog.json"),
    fetch("/assets/wanjing/cards.json")
  ]);
  if (!imagesResponse.ok || !catalogResponse.ok || !cardsResponse.ok) {
    throw new Error("查询索引没有加载，请确认本地素材索引文件存在后刷新页面。");
  }
  const [images, catalog, cards] = await Promise.all([
    imagesResponse.json() as Promise<StoryImageIndex>,
    catalogResponse.json() as Promise<StoryCatalog>,
    cardsResponse.json() as Promise<Record<string, string>>
  ]);
  const extras = (images.pdfs ?? []).filter(pdf => isExtraBook(pdf.id)).map(pdf => ({
    id: pdf.id,
    name: pdf.name,
    pdf: pdf.exists ? pdf.file : "",
    count: 0,
    entries: images.lookupBooks?.find(book => book.id === pdf.id)?.entries ?? {}
  }));
  return { images, catalog, cards, books: [...images.books, ...extras] };
}

export default function WanjingLookupDesk({ touch = false, compactStoryImages = touch, PdfPage: PdfPageOverride }: {
  touch?: boolean;
  compactStoryImages?: boolean;
  PdfPage?: ComponentType<LookupPdfPageProps>;
} = {}) {
  const PdfPage = PdfPageOverride ?? WanjingLookupPdfPage;
  const [loaded, setLoaded] = useState<LoadedIndexes>();
  const [error, setError] = useState("");
  const [bookId, setBookId] = useState("");
  const [storyInput, setStoryInput] = useState("");
  const [storyNumber, setStoryNumber] = useState<number>();
  const [segment, setSegment] = useState(0);
  const [showAllSegments, setShowAllSegments] = useState(false);
  const [mapInput, setMapInput] = useState("");
  const [mapNumber, setMapNumber] = useState<number>();
  const [currentMap, setCurrentMap] = useState<number>();
  const [openKeypad, setOpenKeypad] = useState<"story" | "map">();
  const [failedImages, setFailedImages] = useState<Set<string>>(() => new Set());
  const [zoomedImage, setZoomedImage] = useState<{ source: string; alt: string }>();
  const [touchPanel, setTouchPanel] = useState<"story" | "map">("story");
  const [intro, setIntro] = useState<IntroStep | undefined>(() => {
    const params = new URLSearchParams(window.location.search);
    return ["book", "story", "map", "id"].some(key => params.has(key)) ? undefined : "welcome";
  });
  const [startLocation, setStartLocation] = useState<number>();
  const [introFromWelcome, setIntroFromWelcome] = useState(false);
  const introHeading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (intro === "launch" || intro === "escape" || intro === "start") introHeading.current?.focus();
  }, [intro]);

  useEffect(() => {
    let alive = true;
    loadIndexes()
      .then(indexes => {
        if (!alive) return;
        setLoaded(indexes);
        const params = new URLSearchParams(window.location.search);
        const initialBook = params.get("book");
        const requestedStory = safeNumber(params.get("story"))
          ?? (params.get("mode") === "map" ? undefined : safeNumber(params.get("id")));
        const requestedMap = safeNumber(params.get("map"))
          ?? (params.get("mode") === "map" ? safeNumber(params.get("id")) : undefined);
        const selectedBook = indexes.books.some(book => book.id === initialBook)
          ? initialBook!
          : indexes.books[0]?.id ?? "";
        setBookId(selectedBook);
        if (requestedStory !== undefined) {
          setStoryInput(String(requestedStory));
          setStoryNumber(requestedStory);
        }
        if (requestedMap !== undefined) {
          setMapInput(String(requestedMap));
          setMapNumber(requestedMap);
        }
      })
      .catch(reason => {
        if (alive) setError(reason instanceof Error ? reason.message : "查询索引加载失败。");
      });
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    if (!zoomedImage) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setZoomedImage(undefined);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [zoomedImage]);

  const imageBook = loaded?.books.find(book => book.id === bookId);
  const catalogBook = loaded?.catalog.books.find(book => book.id === bookId);
  const storyNumbers = useMemo(
    () => new Set([
      ...(catalogBook?.storyIds.map(story => story.number) ?? []),
      ...Object.keys(imageBook?.entries ?? {}).map(Number)
    ]),
    [catalogBook, imageBook]
  );
  const mapNumbers = useMemo(
    () => Object.entries(loaded?.cards ?? {})
      .filter(([, type]) => type === "location")
      .map(([id]) => Number(id))
      .filter(Number.isSafeInteger)
      .sort((a, b) => a - b),
    [loaded]
  );
  const candidateSecretPage = bookId === "secrets" && storyNumber !== undefined
    ? loaded?.images.secretPageByNumber?.[storyNumber] : undefined;
  const secretPage = candidateSecretPage && Number.isSafeInteger(candidateSecretPage) && candidateSecretPage > 0
    ? candidateSecretPage : undefined;
  const worldPage = bookId === "world" && storyNumber !== undefined ? worldPageFor(storyNumber) : undefined;
  const inlinePdfPage = worldPage ?? (storyNumber === 1 ? secretPage : undefined);
  const storyPaths = storyNumber === undefined || (bookId === "secrets" && !secretPage)
    ? [] : imageBook?.entries[String(storyNumber)] ?? [];
  const useSegments = compactStoryImages && storyPaths.length > 1;
  const pathEntries = storyPaths.map((relativePath, index) => ({ relativePath, index }));
  const displayedPaths = useSegments && !showAllSegments ? pathEntries.slice(segment, segment + 1) : pathEntries;
  const storyHasRecord = storyNumber !== undefined && storyNumbers.has(storyNumber);
  const storyRecordCount = catalogBook?.storyIds.find(item => item.number === storyNumber)?.records;
  const pdfFor = (id: string) => {
    const file = loaded?.books.find(book => book.id === id)?.pdf;
    return file && loaded ? mediaUrl(loaded.images.mediaBase, file) : "";
  };
  const storyPdf = pdfFor(bookId);
  const storyLabel = imageBook ? bookName(imageBook) : "故事书";
  const queryLabel = bookId === "world" ? "万境之书页码" : bookId === "secrets" ? "秘密之书编号" : "故事书编号";
  const mapType = mapNumber === undefined ? undefined : loaded?.cards[String(mapNumber)];
  const mapSource = mapNumber === undefined ? "" : `/assets/wanjing/cards/${formatCardNumber(mapNumber)}.png`;

  const replaceAddress = (nextBook: string, nextStory: number | undefined, nextMap: number | undefined) => {
    const params = new URLSearchParams();
    if (nextBook) params.set("book", nextBook);
    if (nextStory !== undefined) params.set("story", String(nextStory));
    if (nextMap !== undefined) params.set("map", String(nextMap));
    window.history.replaceState({}, "", `${window.location.pathname}?${params.toString()}`);
  };

  const selectBook = (nextBook: string) => {
    if (nextBook === bookId) return;
    setBookId(nextBook);
    setStoryInput("");
    setStoryNumber(undefined);
    setSegment(0);
    setShowAllSegments(false);
    setFailedImages(new Set());
    replaceAddress(nextBook, undefined, mapNumber);
  };

  const searchStory = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const number = safeNumber(storyInput.trim());
    if (number === undefined) return;
    setOpenKeypad(current => current === "story" ? undefined : current);
    setStoryNumber(number);
    setSegment(0);
    setShowAllSegments(false);
    setFailedImages(new Set());
    replaceAddress(bookId, number, mapNumber);
  };

  const searchMap = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const number = safeNumber(mapInput.trim());
    if (number === undefined) return;
    setOpenKeypad(current => current === "map" ? undefined : current);
    setMapNumber(number);
    setFailedImages(new Set());
    replaceAddress(bookId, storyNumber, number);
  };

  const markFailed = (source: string) =>
    setFailedImages(previous => new Set(previous).add(source));

  const showZoom = (source: string, alt: string) => {
    setZoomedImage({ source, alt });
  };

  const openMap = (number: number) => {
    setMapInput(formatCardNumber(number));
    setMapNumber(number);
    setFailedImages(previous => {
      const next = new Set(previous);
      next.delete(`/assets/wanjing/cards/${formatCardNumber(number)}.png`);
      return next;
    });
    replaceAddress(bookId, storyNumber, number);
    if (touch) {
      setTouchPanel("map");
      window.scrollTo(0, 0);
    }
  };

  const finishIntro = (from?: number) => {
    if (from !== undefined) openMap(from);
    setIntro(undefined);
  };

  const openingTitle = intro === "launch" ? "000 · 飞船准备" : intro === "escape" ? "001 · 逃生舱" : "选择起点地图牌";
  const openingPage = intro === "launch" ? 50 : 16;
  const openingBook = intro === "launch" ? "万境之书" : "秘密之书";
  const openingPdf = intro === "launch" || intro === "escape" ? pdfFor(intro === "launch" ? "world" : "secrets") : "";
  const openingHeading = <div className="lookup-opening-heading">
    <span>{intro === "launch" ? "1 / 2" : intro === "escape" ? "2 / 2" : "开局已读完"}</span>
    <h2 id="lookup-intro-heading" tabIndex={-1} ref={introHeading}>{openingTitle}</h2>
  </div>;

  return (
    <main className={touch ? "lookup-page lookup-touch" : "lookup-page"}>
      <div inert={intro !== undefined}>
      <header className="lookup-header">
        <a className="lookup-wordmark" href="/" aria-label="返回万境奇旅首页">
          <span className="lookup-mark" aria-hidden="true">万</span>
          <span>万境奇旅</span>
        </a>
        {!touch && <div className="lookup-title">
          <h1>故事与地图</h1>
          <p>查故事编号、原书页码和地图牌</p>
        </div>}
        {touch && !error && (
          <nav className="lookup-touch-modes" aria-label="查阅内容">
            <button type="button" aria-pressed={touchPanel === "story"} onClick={() => setTouchPanel("story")}>故事书</button>
            <button type="button" aria-pressed={touchPanel === "map"} onClick={() => setTouchPanel("map")}>地图牌</button>
          </nav>
        )}
        {!error && (
          <div className="lookup-header-actions">
            {!touch && <a href="#lookup-map-panel">查地图牌</a>}
            {touch && touchPanel === "story" && currentMap !== undefined &&
              <button className="lookup-touch-map-return" type="button" onClick={() => openMap(currentMap)}>
                回地图 {formatCardNumber(currentMap)}
              </button>}
            <button type="button" onClick={() => { setStartLocation(undefined); setIntroFromWelcome(false); setIntro("launch"); }}>
              重看开局 000 → 001
            </button>
          </div>
        )}
      </header>

      {error ? (
        <section className="lookup-error" role="alert">
          <span className="lookup-error-symbol" aria-hidden="true">!</span>
          <div>
            <h2>素材索引暂不可用</h2>
            <p>{error}</p>
          </div>
        </section>
      ) : (
          <section className="lookup-desk" aria-label="故事书和地图牌查询工作台">
            <article className="lookup-panel lookup-story-panel" hidden={touch && touchPanel !== "story"}>
              <header className="lookup-panel-head">
                <div className="lookup-section-title">
                  <span className="lookup-section-icon story-icon" aria-hidden="true">文</span>
                  <div>
                    <h2>故事书</h2>
                    <p>选书后，按编号或页码查阅</p>
                  </div>
                </div>
                {storyPdf ? (
                  <a className="lookup-pdf" href={storyPdf} target="_blank" rel="noreferrer">原版 PDF</a>
                ) : (
                  <span className="lookup-pdf lookup-pdf-unavailable">原版 PDF</span>
                )}
              </header>

              <nav className="lookup-book-list" aria-label="选择故事书">
                {(loaded?.books ?? []).map(book => (
                  <button
                    key={book.id}
                    type="button"
                    className={book.id === bookId ? "lookup-book selected" : "lookup-book"}
                    aria-pressed={book.id === bookId}
                    aria-label={bookName(book)}
                    title={bookName(book)}
                    onClick={() => selectBook(book.id)}
                  >
                    {BOOK_ICON_PATHS[book.id]
                      ? <img src={BOOK_ICON_PATHS[book.id]} alt="" aria-hidden="true" />
                      : null}
                    <span aria-hidden="true">{book.name}</span>
                  </button>
                ))}
              </nav>

              <form className="lookup-query" onSubmit={searchStory}>
                <div className="lookup-story-query-head">
                  <p className="lookup-current-book" id="lookup-current-book" role="status">
                    {imageBook && <>当前查询：<strong>《{storyLabel}》</strong></>}
                  </p>
                  <label htmlFor="lookup-story-number">{bookId === "world" ? "页码" : "故事编号"}</label>
                </div>
                <LookupNumberEntry
                  id="lookup-story-number"
                  value={storyInput}
                  onChange={setStoryInput}
                  placeholder={bookId === "world" ? "例如 31 或 000" : bookId === "secrets" ? "例如 085 或 001" : "例如 138"}
                  label={queryLabel}
                  describedBy={imageBook && !isExtraBook(bookId) ? "lookup-current-book" : undefined}
                  keypadLabel="故事书数字键盘"
                  keypadOpen={touch || openKeypad === "story"}
                  touch={touch}
                  toggleKeypad={() => setOpenKeypad(current => current === "story" ? undefined : "story")}
                  ready={!!loaded}
                />
              </form>

              <section className="lookup-story-viewer" aria-live="polite">
                {storyNumber === undefined ? (
                  <div className="lookup-placeholder story-placeholder">
                    <span className="placeholder-glyph" aria-hidden="true">书</span>
                    <h3>{bookId === "world" ? "等待页码" : "等待故事编号"}</h3>
                    <p>{bookId === "world" ? "输入第 2–49 页的页码，或输入 000 查看开局页。" : "选好故事书后，输入实体牌上的故事编号。"}</p>
                  </div>
                ) : storyPaths.length ? (
                  <>
                    <div className="lookup-result-label">
                      <div>
                        <span>{storyLabel}</span>
                        <h3>编号 {storyNumber}</h3>
                      </div>
                      <span className="result-count">
                        {storyRecordCount ? `${storyRecordCount} 条目录记录` : "原版裁图"}
                      </span>
                    </div>
                    {useSegments && <nav className="lookup-segment-tools" aria-label="故事分段">
                      <div className="lookup-segment-pages">
                        {!showAllSegments && <button type="button" aria-label="上一段" disabled={segment === 0}
                          onClick={() => setSegment(index => Math.max(0, index - 1))}>‹</button>}
                        <span role="status">{showAllSegments ? `全部 ${storyPaths.length} 段` : `第 ${segment + 1} / ${storyPaths.length} 段`}</span>
                        {!showAllSegments && <button type="button" aria-label="下一段" disabled={segment + 1 >= storyPaths.length}
                          onClick={() => setSegment(index => Math.min(storyPaths.length - 1, index + 1))}>›</button>}
                      </div>
                      <button type="button" aria-pressed={showAllSegments} onClick={() => setShowAllSegments(all => !all)}>
                        {showAllSegments ? "逐段查看" : "查看全部"}
                      </button>
                    </nav>}
                    <div className="lookup-story-images">
                      {displayedPaths.map(({ relativePath, index }) => {
                        const source = loaded ? mediaUrl(loaded.images.mediaBase, relativePath) : "";
                        return failedImages.has(source) ? (
                          <div className="lookup-missing-image" key={relativePath}>图片读取失败：{relativePath}</div>
                        ) : (
                          <button
                            className="lookup-story-image"
                            type="button"
                            key={relativePath}
                            onClick={() => showZoom(source, `${storyLabel}编号 ${storyNumber}`)}
                          >
                            <img
                              src={source}
                              alt={`${storyLabel}编号 ${storyNumber}`}
                              loading={compactStoryImages ? "lazy" : undefined}
                              decoding={compactStoryImages ? "async" : undefined}
                              onError={() => markFailed(source)}
                            />
                            {storyPaths.length > 1 && <span>第 {index + 1} 段</span>}
                          </button>
                        );
                      })}
                    </div>
                    <p className="lookup-image-hint">点击页面查看大图</p>
                  </>
                ) : inlinePdfPage !== undefined ? (
                  <>
                    <div className="lookup-result-label">
                      <div>
                        <span>{storyLabel} · 原版整页</span>
                        <h3>{bookId === "secrets" ? "开局 001" : inlinePdfPage === 50 ? "开局 000" : `第 ${inlinePdfPage} 页`}</h3>
                      </div>
                    </div>
                    {storyPdf
                      ? <PdfPage key={`${bookId}:${inlinePdfPage}`} url={storyPdf} page={inlinePdfPage} label={`${storyLabel}第 ${inlinePdfPage} 页`} previewWidth={touch ? 1600 : undefined} />
                      : <p>本地原版 PDF 暂不可用。</p>}
                  </>
                ) : secretPage !== undefined ? (
                  <div className="lookup-placeholder lookup-not-found">
                    <span className="placeholder-glyph" aria-hidden="true">密</span>
                    <h3>编号 {formatCardNumber(storyNumber)} · 原书第 {secretPage} 页</h3>
                    <p>单条图片暂缺。为避免剧透，不会自动显示同页的其他条目。</p>
                    {storyPdf && <a className="lookup-pdf" href={`${storyPdf}#page=${secretPage}`} target="_blank" rel="noreferrer">打开原页（含其他条目）</a>}
                  </div>
                ) : (
                  <div className="lookup-placeholder lookup-not-found">
                    <span className="placeholder-glyph" aria-hidden="true">{storyHasRecord ? "缺" : "?"}</span>
                    <h3>{bookId === "world" ? "这个页码不在查询范围内" : storyHasRecord ? "目录有记录，裁图暂缺" : "这本书没有这个编号"}</h3>
                    <p>
                      {storyHasRecord
                        ? "为保留原版措辞与颜色，这里不使用不完整的文字代替图片。"
                        : bookId === "world" ? "请输入 2–49，或输入 000 查看最后一页。" : "请确认当前选择的故事书和实体牌号。"}
                    </p>
                  </div>
                )}
              </section>
            </article>

            <article className="lookup-panel lookup-map-panel" id="lookup-map-panel" hidden={touch && touchPanel !== "map"}>
              <header className="lookup-panel-head map-panel-head">
                <div className="lookup-section-title">
                  <span className="lookup-section-icon map-icon" aria-hidden="true">地</span>
                  <div>
                    <h2>地图牌</h2>
                    <p>{mapNumbers.length} 张地点牌 · 002—802</p>
                  </div>
                </div>
              </header>

              <form className="lookup-query map-query" onSubmit={searchMap}>
                <label htmlFor="lookup-map-number">地图牌编号</label>
                <LookupNumberEntry
                  id="lookup-map-number"
                  value={mapInput}
                  onChange={setMapInput}
                  placeholder="例如 002"
                  label="地图牌编号"
                  keypadLabel="地图牌数字键盘"
                  keypadOpen={touch || openKeypad === "map"}
                  touch={touch}
                  toggleKeypad={() => setOpenKeypad(current => current === "map" ? undefined : "map")}
                  ready={!!loaded}
                />
              </form>

              <section className="lookup-map-viewer" aria-live="polite">
                {mapNumber === undefined ? (
                  <div className="lookup-placeholder map-placeholder">
                    <span className="map-compass" aria-hidden="true">＋</span>
                    <h3>等待地图牌编号</h3>
                    <p>输入左上角的三位编号，查看地图与四向出口。</p>
                  </div>
                ) : mapType === "location" && !failedImages.has(mapSource) ? (
                  <>
                    <div className="lookup-result-label">
                      <div>
                        <span>地点牌 · 原版牌面</span>
                        <h3>{formatCardNumber(mapNumber)}</h3>
                      </div>
                      <span className="result-count">可放大查看</span>
                    </div>
                    <button
                      className="lookup-map-image"
                      type="button"
                      onClick={() => showZoom(mapSource, `万境奇旅地图牌 ${formatCardNumber(mapNumber)}`)}
                    >
                      <img
                        src={mapSource}
                        alt={`万境奇旅地图牌 ${formatCardNumber(mapNumber)}`}
                        onLoad={() => { if (touch) setCurrentMap(mapNumber); }}
                        onError={() => markFailed(mapSource)}
                      />
                    </button>
                    <p className="lookup-image-hint">点击卡牌查看大图</p>
                  </>
                ) : (
                  <div className="lookup-placeholder lookup-not-found">
                    <span className="placeholder-glyph">{mapType ? "牌" : "?"}</span>
                    <h3>
                      {mapType === "location"
                        ? "地图牌图片暂时无法读取"
                        : mapType
                          ? `编号 ${formatCardNumber(mapNumber)} 是${cardTypeNames[mapType] ?? mapType}`
                          : "没有这个地图牌编号"}
                    </h3>
                    <p>
                      {mapType === "location"
                        ? "索引中存在这张地点牌，请检查本地图片文件。"
                        : mapType
                          ? "此编号已按卡牌类型索引，不会作为地图牌显示。"
                          : "请核对实体牌左上角的编号。"}
                    </p>
                  </div>
                )}
              </section>
            </article>
          </section>
      )}

      {!touch && <footer className="lookup-footer">
        <span>万境奇旅 · 本地查阅台</span>
        <span>只帮助找内容，不代替玩家决定故事结果。</span>
      </footer>}
      </div>

      {zoomedImage && (
        <div
          className="lookup-zoom"
          role="dialog"
          aria-modal="true"
          aria-label="放大查看原版图片"
          onMouseDown={event => {
            if (event.target === event.currentTarget) setZoomedImage(undefined);
          }}
        >
          {touch ? <WanjingTouchImageViewer {...zoomedImage} onClose={() => setZoomedImage(undefined)} /> : <>
            <button type="button" onClick={() => setZoomedImage(undefined)} autoFocus>关闭</button>
            <img src={zoomedImage.source} alt={zoomedImage.alt} />
          </>}
        </div>
      )}

      {intro === "welcome" && (
        <section
          className="lookup-welcome"
          aria-label="万境奇旅欢迎画面"
        >
          <div className="lookup-welcome-inner">
            <div className="lookup-welcome-art-frame">
              <img src="/assets/wanjing/welcome-original-cover.webp" alt="《万境奇旅》桌游封面" width={1440} height={1440} />
            </div>
            <div className="lookup-welcome-copy">
              <div className="lookup-welcome-signal" aria-hidden="true">
                <span /><span /><span /><span />
              </div>
              <p>牌已就位，旅程开始</p>
              <h2>欢迎来到<br /><strong>万境奇旅</strong></h2>
              <span className="lookup-welcome-rule" aria-hidden="true" />
              <button
                className="lookup-welcome-enter"
                type="button"
                onClick={() => { setIntroFromWelcome(true); setIntro("launch"); }}
                autoFocus
              >
                开始新旅程
              </button>
              <button
                className="lookup-welcome-skip"
                type="button"
                onClick={() => setIntro(undefined)}
              >
                跳过开局，直接查询
              </button>
            </div>
          </div>
        </section>
      )}
      {touch && (intro === "launch" || intro === "escape" || intro === "start") && (
        <section className={`lookup-opening${intro === "start" ? " lookup-opening-select" : ""}`}
          role="dialog" aria-modal="true" aria-labelledby="lookup-intro-heading">
          {intro === "start" ? <>
            <header className="lookup-opening-bar">{openingHeading}</header>
            <div className="lookup-opening-starts">
              <p>按照实体游戏的结果，点选你的逃生舱。选中后才会打开牌面。</p>
              <div className="lookup-opening-grid" role="group" aria-label="起点地图牌">
                {startLocations.map(({ number, skill }) => <button key={number} type="button"
                  onClick={() => finishIntro(number)} disabled={loaded?.cards[String(number)] !== "location"}>
                  <strong>{formatCardNumber(number)}</strong><span>{skill}</span>
                </button>)}
              </div>
            </div>
          </> : openingPdf ? (
            <PdfPage key={intro} url={openingPdf} page={openingPage} label={`${openingBook}开局 ${intro === "launch" ? "000" : "001"}`}
              previewWidth={2200} readingTitle={openingHeading} />
          ) : <>
            <header className="lookup-opening-bar">{openingHeading}</header>
            <p className="lookup-opening-message">{loaded ? "本地原版 PDF 暂不可用。也可以按实体书完成这一页。" : error || "正在载入本地书目…"}</p>
          </>}
          <footer className="lookup-opening-footer">
            <button type="button" data-lookup-intro-back onClick={() => setIntro(
              intro === "start" ? "escape" : intro === "escape" ? "launch" : introFromWelcome ? "welcome" : undefined
            )}>{intro === "start" ? "返回 001" : intro === "escape" ? "返回 000" : "返回"}</button>
            {intro !== "start" && <button type="button" onClick={() => finishIntro()}>跳过开局，直接查询</button>}
            {intro === "start" ? <button type="button" className="lookup-intro-next" onClick={() => finishIntro()}>不选，进入查阅台</button>
              : <button type="button" className="lookup-intro-next" onClick={() => setIntro(intro === "launch" ? "escape" : "start")}>
                {intro === "launch" ? "完成 000，前往 001" : "完成 001，选择起点"}
              </button>}
          </footer>
        </section>
      )}
      {!touch && (intro === "launch" || intro === "escape") && (
        <section className="lookup-intro-dialog" role="dialog" aria-modal="true" aria-labelledby="lookup-intro-heading">
          <div className="lookup-intro-card">
            <header>
              <div>
                <p>{intro === "launch" ? "第 1 步 / 共 2 步 · 万境之书" : "第 2 步 / 共 2 步 · 秘密之书"}</p>
                <h2 id="lookup-intro-heading" tabIndex={-1} ref={introHeading}>
                  {intro === "launch" ? "000 · 飞船准备" : "001 · 逃生舱"}
                </h2>
              </div>
              <button type="button" className="lookup-pdf" onClick={() => setIntro(undefined)}>跳过开局，直接查询</button>
            </header>
            {loaded ? (
              intro === "launch" && pdfFor("world")
                ? <PdfPage key="intro-world" url={pdfFor("world")} page={50} label="万境之书开局 000" previewWidth={touch ? 1600 : undefined} />
                : intro === "escape" && pdfFor("secrets")
                  ? <PdfPage key="intro-secrets" url={pdfFor("secrets")} page={16} label="秘密之书开局 001" previewWidth={touch ? 1600 : undefined} />
                  : <p>本地原版 PDF 暂不可用。你也可以按实体书完成这一页。</p>
            ) : <p>{error || "正在载入本地书目…"}</p>}
            {intro === "escape" && (
              <div className="lookup-start-location">
                <p>可以选技能或用实体技能骰随机分配。同一局里各玩家在这一步分到的技能应不同；按对应牌号取逃生舱，再执行牌上的指示。</p>
                <label htmlFor="lookup-start-location">把我的逃生舱带入查阅台（可选）</label>
                <select id="lookup-start-location" value={startLocation ?? ""} onChange={event => setStartLocation(safeNumber(event.target.value))}>
                  <option value="">不带入地图牌</option>
                  {startLocations.map(location => (
                    <option key={location.number} value={location.number}>{location.skill} · {formatCardNumber(location.number)}</option>
                  ))}
                </select>
              </div>
            )}
            <footer>
              {intro === "escape" && <button type="button" className="lookup-pdf" onClick={() => setIntro("launch")}>返回 000</button>}
              <button type="button" className="lookup-intro-next" onClick={intro === "launch" ? () => setIntro("escape") : () => finishIntro(startLocation)}>
                {intro === "launch" ? "完成 000，前往 001" : "完成 001，进入查阅台"}
              </button>
            </footer>
          </div>
        </section>
      )}
    </main>
  );
}
