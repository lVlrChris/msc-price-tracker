import { useRef, useState, type PointerEvent } from 'react';
import type { CaptureFrame, Region } from '../../shared/types';

type Point = { x: number; y: number };

export type Box = { region: Region; className: string };

function toRegion(a: Point, b: Point): Region {
  return {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    width: Math.abs(a.x - b.x),
    height: Math.abs(a.y - b.y),
  };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

type Props = {
  frame: CaptureFrame;
  boxes: Box[];
  onDraw: (region: Region) => void;
};

export function RegionSelector({ frame, boxes, onDraw }: Props) {
  const imgRef = useRef<HTMLImageElement>(null);
  const [dragStart, setDragStart] = useState<Point | null>(null);
  const [draft, setDraft] = useState<Region | null>(null);

  // The image is shown scaled down, so convert mouse position (screen pixels)
  // into image pixels before using it.
  const toImagePoint = (e: PointerEvent): Point => {
    const rect = imgRef.current!.getBoundingClientRect();
    const scale = frame.width / rect.width;
    return {
      x: Math.round(clamp(e.clientX - rect.left, 0, rect.width) * scale),
      y: Math.round(clamp(e.clientY - rect.top, 0, rect.height) * scale),
    };
  };

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    // Keep receiving move/up events even if the pointer leaves the image mid-drag.
    e.currentTarget.setPointerCapture(e.pointerId);
    const point = toImagePoint(e);
    setDragStart(point);
    setDraft(toRegion(point, point));
  };

  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!dragStart) return;
    setDraft(toRegion(dragStart, toImagePoint(e)));
  };

  const onPointerUp = (e: PointerEvent<HTMLDivElement>) => {
    if (!dragStart) return;
    const finished = toRegion(dragStart, toImagePoint(e));
    setDragStart(null);
    setDraft(null);
    if (finished.width > 5 && finished.height > 5) onDraw(finished);
  };

  const shown = draft ? [...boxes, { region: draft, className: 'region-box draft' }] : boxes;

  return (
    <div
      className="region-selector"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
    >
      <img ref={imgRef} src={frame.image} alt="Captured window" draggable={false} />
      {shown.map((box) => (
        <div
          key={box.className}
          className={box.className}
          style={{
            // Percentages of the image size, so boxes line up at any display size.
            left: `${(box.region.x / frame.width) * 100}%`,
            top: `${(box.region.y / frame.height) * 100}%`,
            width: `${(box.region.width / frame.width) * 100}%`,
            height: `${(box.region.height / frame.height) * 100}%`,
          }}
        />
      ))}
    </div>
  );
}
