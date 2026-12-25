import { useLayoutEffect, useRef, useState } from "react";
import type { PointerEvent, ReactNode } from "react";

const MIN_ZOOM = 0.5;
const MAX_ZOOM = 4;
const STEP = 0.25;

type Point = { x: number; y: number };
type Anchor = { image: Point; viewport: Point };
type Pinch = { distance: number; scale: number; image: Point };

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

function measurePinch(points: Map<number, Point>) {
  const [a, b] = points.values();
  if (!a || !b) return;
  return {
    distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
    middle: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
  };
}

export default function WanjingTouchImageViewer({ source, alt, onClose, readingTitle, extraTools, onRetry }: {
  source: string;
  alt: string;
  onClose?: () => void;
  readingTitle?: ReactNode;
  extraTools?: ReactNode;
  onRetry?: () => void;
}) {
  const surface = useRef<HTMLDivElement>(null);
  const picture = useRef<HTMLImageElement>(null);
  const points = useRef(new Map<number, Point>());
  const pinch = useRef<Pinch>(undefined);
  const [viewport, setViewport] = useState({ width: 0, height: 0 });
  const [original, setOriginal] = useState<{ width: number; height: number }>();
  const [view, setView] = useState<{ zoom: number; anchor?: Anchor }>({ zoom: 1 });
  const { zoom } = view;
  const [failed, setFailed] = useState(false);

  useLayoutEffect(() => {
    const element = surface.current;
    if (!element) return;
    const size = () => setViewport({ width: element.clientWidth, height: element.clientHeight });
    const observer = new ResizeObserver(size);
    observer.observe(element);
    size();
    return () => observer.disconnect();
  }, []);

  const fit = original ? Math.min(viewport.width / original.width, viewport.height / original.height) : 0;
  const width = original ? Math.floor(original.width * fit * zoom) : 0;
  const height = original ? Math.floor(original.height * fit * zoom) : 0;
  const pageWidthZoom = fit && original ? clamp(viewport.width / (original.width * fit), 1, MAX_ZOOM) : 1;

  function anchorAt(point: Point): Anchor | undefined {
    const area = surface.current?.getBoundingClientRect();
    const image = picture.current?.getBoundingClientRect();
    if (!area || !image || !image.width || !image.height) return;
    return {
      image: {
        x: clamp((point.x - image.left) / image.width, 0, 1),
        y: clamp((point.y - image.top) / image.height, 0, 1)
      },
      viewport: { x: point.x - area.left, y: point.y - area.top }
    };
  }

  function changeZoom(factor: number) {
    const next = clamp(factor, MIN_ZOOM, MAX_ZOOM);
    const area = surface.current?.getBoundingClientRect();
    if (next === zoom || !area || !width || !height) return;
    const anchor = anchorAt({ x: area.left + area.width / 2, y: area.top + area.height / 2 });
    setView({ zoom: next, anchor });
  }

  useLayoutEffect(() => {
    const element = surface.current;
    const target = picture.current;
    if (!element || !target || !view.anchor) return;
    const { image, viewport: at } = view.anchor;
    element.scrollLeft = target.clientWidth * image.x - at.x;
    element.scrollTop = target.clientHeight * image.y - at.y;
    // Only apply the anchor for this zoom operation, not on later viewport resizes.
  }, [view]);

  function pointerDown(event: PointerEvent<HTMLDivElement>) {
    if (event.pointerType !== "touch" || !fit || points.current.size >= 2) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    points.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const gesture = measurePinch(points.current);
    if (!gesture) return;
    const anchor = anchorAt(gesture.middle);
    if (anchor) pinch.current = { distance: gesture.distance, scale: zoom, image: anchor.image };
  }

  function pointerMove(event: PointerEvent<HTMLDivElement>) {
    const previous = points.current.get(event.pointerId);
    if (!previous) return;
    const current = { x: event.clientX, y: event.clientY };
    points.current.set(event.pointerId, current);
    const element = event.currentTarget;
    const gesture = measurePinch(points.current);
    if (gesture && pinch.current) {
      const area = element.getBoundingClientRect();
      const { distance, scale, image } = pinch.current;
      setView({
        zoom: clamp(scale * gesture.distance / distance, MIN_ZOOM, MAX_ZOOM),
        anchor: { image, viewport: { x: gesture.middle.x - area.left, y: gesture.middle.y - area.top } }
      });
    } else if (points.current.size === 1) {
      element.scrollLeft += previous.x - current.x;
      element.scrollTop += previous.y - current.y;
    }
  }

  function pointerEnd(event: PointerEvent<HTMLDivElement>) {
    if (points.current.delete(event.pointerId)) pinch.current = undefined;
  }

  return <>
    <div className="lookup-touch-zoom-tools" role="group" aria-label={readingTitle ? "开局阅读工具" : "图片查看工具"}>
      {readingTitle ?? <span className="lookup-touch-zoom-title">{alt}</span>}
      {readingTitle && <button type="button" aria-label="按宽度阅读"
        aria-pressed={pageWidthZoom > 1 && Math.abs(zoom - pageWidthZoom) < .01}
        disabled={!fit || pageWidthZoom <= 1} onClick={() => setView({ zoom: pageWidthZoom, anchor: {
          image: { x: .5, y: 0 }, viewport: { x: viewport.width / 2, y: 0 }
        } })}>按宽度</button>}
      <button type="button" aria-label="缩小图片" disabled={!fit || zoom <= MIN_ZOOM} onClick={() => changeZoom(zoom - STEP)}>−</button>
      <button type="button" aria-label="恢复适应屏幕" disabled={!fit || zoom === 1} onClick={() => changeZoom(1)}>{Math.round(100 * zoom)}%</button>
      <button type="button" aria-label="放大图片" disabled={!fit || zoom >= MAX_ZOOM} onClick={() => changeZoom(zoom + STEP)}>＋</button>
      {extraTools}
      {onClose && <button type="button" className="lookup-touch-zoom-close" onClick={onClose} autoFocus>关闭</button>}
    </div>
    <div ref={surface} className="lookup-touch-zoom-surface" tabIndex={0} aria-label="图片区域，放大后可滑动"
      onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerEnd}
      onPointerCancel={pointerEnd} onLostPointerCapture={pointerEnd}>
      <div className="lookup-touch-zoom-stage" style={{ width: Math.max(width, viewport.width), height: Math.max(height, viewport.height) }}>
        {failed ? <div className="lookup-touch-image-message" role="status">
          <p>{readingTitle ? "这一页暂时没能打开。" : "无法打开大图，请关闭后重试。"}</p>
          {onRetry && <button type="button" className="lookup-pdf-retry" onClick={onRetry}>重新读取</button>}
        </div> : <>
          {readingTitle && !original && <p className="lookup-touch-image-message" role="status">正在读取原版页面…</p>}
          <img ref={picture} src={source} alt={alt} draggable={false} style={{ width, height, visibility: width ? "visible" : "hidden" }}
            onLoad={({ currentTarget }) => setOriginal({ width: currentTarget.naturalWidth, height: currentTarget.naturalHeight })}
            onError={() => setFailed(true)} />
        </>}
      </div>
    </div>
  </>;
}
