import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Move, RotateCcw, RotateCw, ZoomIn, ZoomOut } from "lucide-react";
import { Modal } from "@/components/ui/dialog";
import { Button } from "@/components/ui/primitives";

interface AvatarCropModalProps {
  open: boolean;
  imageSrc: string | null;
  saving?: boolean;
  onCancel: () => void;
  onSave: (result: { blob: Blob; dataUrl: string }) => void;
}

const VIEWPORT = 264;
const OUTPUT_SIZE = 256;

export function AvatarCropModal({ open, imageSrc, saving = false, onCancel, onSave }: AvatarCropModalProps) {
  const [imgEl, setImgEl] = useState<HTMLImageElement | null>(null);
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const dragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);

  useEffect(() => {
    if (!open || !imageSrc) {
      setImgEl(null);
      return;
    }
    let active = true;
    const img = new Image();
    img.onload = () => {
      if (!active) return;
      setImgEl(img);
      setZoom(1);
      setRotation(0);
      setOffset({ x: 0, y: 0 });
    };
    img.src = imageSrc;
    return () => {
      active = false;
    };
  }, [open, imageSrc]);

  // Effective natural dimensions after 90-degree rotations
  const dims = useMemo(() => {
    if (!imgEl) return { w: VIEWPORT, h: VIEWPORT, baseScale: 1 };
    const rotated = rotation % 180 !== 0;
    const w = rotated ? imgEl.naturalHeight : imgEl.naturalWidth;
    const h = rotated ? imgEl.naturalWidth : imgEl.naturalHeight;
    const baseScale = Math.max(VIEWPORT / w, VIEWPORT / h);
    return { w, h, baseScale };
  }, [imgEl, rotation]);

  const clampOffset = useCallback(
    (nextX: number, nextY: number, z = zoom) => {
      const renderedW = dims.w * dims.baseScale * z;
      const renderedH = dims.h * dims.baseScale * z;
      const maxX = Math.max(0, (renderedW - VIEWPORT) / 2);
      const maxY = Math.max(0, (renderedH - VIEWPORT) / 2);
      return {
        x: Math.min(maxX, Math.max(-maxX, nextX)),
        y: Math.min(maxY, Math.max(-maxY, nextY)),
      };
    },
    [dims, zoom]
  );

  const applyZoom = (nextZoom: number) => {
    const clampedZ = Math.min(3, Math.max(1, Number(nextZoom.toFixed(2))));
    setZoom(clampedZ);
    setOffset((prev) => clampOffset(prev.x, prev.y, clampedZ));
  };

  const alignVertical = (pos: "top" | "center" | "bottom") => {
    const renderedH = dims.h * dims.baseScale * zoom;
    const maxY = Math.max(0, (renderedH - VIEWPORT) / 2);
    if (pos === "top") setOffset((prev) => ({ x: prev.x, y: maxY }));
    else if (pos === "bottom") setOffset((prev) => ({ x: prev.x, y: -maxY }));
    else setOffset({ x: 0, y: 0 });
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
    dragRef.current = { startX: e.clientX, startY: e.clientY, origX: offset.x, origY: offset.y };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    setOffset(clampOffset(dragRef.current.origX + dx, dragRef.current.origY + dy));
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragRef.current) {
      e.currentTarget.releasePointerCapture(e.pointerId);
      dragRef.current = null;
      setDragging(false);
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.1 : -0.1;
    applyZoom(zoom + delta);
  };

  const handleSave = () => {
    if (!imgEl) return;
    const canvas = document.createElement("canvas");
    canvas.width = OUTPUT_SIZE;
    canvas.height = OUTPUT_SIZE;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const ratio = OUTPUT_SIZE / VIEWPORT;
    const scale = dims.baseScale * zoom * ratio;

    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, OUTPUT_SIZE, OUTPUT_SIZE);

    ctx.save();
    ctx.translate(OUTPUT_SIZE / 2 + offset.x * ratio, OUTPUT_SIZE / 2 + offset.y * ratio);
    ctx.rotate((rotation * Math.PI) / 180);
    ctx.scale(scale, scale);
    ctx.drawImage(imgEl, -imgEl.naturalWidth / 2, -imgEl.naturalHeight / 2);
    ctx.restore();

    const dataUrl = canvas.toDataURL("image/jpeg", 0.88);
    canvas.toBlob(
      (blob) => {
        if (blob) onSave({ blob, dataUrl });
      },
      "image/jpeg",
      0.88
    );
  };

  const renderedW = dims.w * dims.baseScale * zoom;
  const renderedH = dims.h * dims.baseScale * zoom;

  return (
    <Modal
      open={open}
      onOpenChange={(isOpen) => {
        if (!isOpen && !saving) onCancel();
      }}
      title="Adjust profile picture"
      description="Drag to reposition (top, center, or bottom) and zoom to frame your photo."
    >
      <div className="space-y-4">
        {/* Interactive Crop Stage */}
        <div className="flex flex-col items-center">
          <div
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            onWheel={handleWheel}
            style={{ width: VIEWPORT, height: VIEWPORT }}
            className={`relative select-none overflow-hidden rounded-2xl border border-border bg-slate-950 shadow-inner touch-none ${
              dragging ? "cursor-grabbing" : "cursor-grab"
            }`}
          >
            {imgEl && (
              <img
                src={imgEl.src}
                alt="Crop preview"
                draggable={false}
                style={{
                  width: rotation % 180 !== 0 ? renderedH : renderedW,
                  height: rotation % 180 !== 0 ? renderedW : renderedH,
                  maxWidth: "none",
                  transform: `translate(-50%, -50%) translate(${offset.x}px, ${offset.y}px) rotate(${rotation}deg)`,
                }}
                className="pointer-events-none absolute left-1/2 top-1/2 origin-center select-none"
              />
            )}

            {/* Circular overlay mask */}
            <div
              className="pointer-events-none absolute inset-0 rounded-full ring-[999px] ring-black/55"
              aria-hidden="true"
            />
            <div
              className="pointer-events-none absolute inset-0 rounded-full border-2 border-white/80 shadow-sm"
              aria-hidden="true"
            />
            {/* Subtle rule-of-thirds grid while dragging */}
            <div
              className={`pointer-events-none absolute inset-0 transition-opacity duration-150 ${
                dragging ? "opacity-50" : "opacity-0"
              }`}
              aria-hidden="true"
            >
              <div className="absolute left-1/3 top-0 h-full w-px bg-white/50" />
              <div className="absolute left-2/3 top-0 h-full w-px bg-white/50" />
              <div className="absolute left-0 top-1/3 h-px w-full bg-white/50" />
              <div className="absolute left-0 top-2/3 h-px w-full bg-white/50" />
            </div>
          </div>

          <p className="mt-2 inline-flex items-center gap-1.5 text-[11px] text-subtle">
            <Move className="h-3 w-3" />
            Drag image to adjust · Scroll or use slider to zoom
          </p>
        </div>

        {/* Quick Position & Rotate */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/70 bg-muted/30 px-3 py-2">
          <div className="flex items-center gap-1">
            <span className="mr-1 text-[11px] font-semibold text-subtle">Align:</span>
            <Button type="button" size="sm" variant="outline" className="h-7 px-2.5 text-[11px]" onClick={() => alignVertical("top")}>
              Top
            </Button>
            <Button type="button" size="sm" variant="outline" className="h-7 px-2.5 text-[11px]" onClick={() => alignVertical("center")}>
              Center
            </Button>
            <Button type="button" size="sm" variant="outline" className="h-7 px-2.5 text-[11px]" onClick={() => alignVertical("bottom")}>
              Bottom
            </Button>
          </div>
          <div className="flex items-center gap-1">
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-7 px-2 text-[11px]"
              onClick={() => {
                setRotation((r) => (r + 90) % 360);
                setOffset({ x: 0, y: 0 });
              }}
              title="Rotate 90°"
            >
              <RotateCw className="h-3.5 w-3.5" />
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-7 px-2 text-[11px]"
              onClick={() => {
                setZoom(1);
                setRotation(0);
                setOffset({ x: 0, y: 0 });
              }}
              title="Reset"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>

        {/* Zoom Slider */}
        <div className="flex items-center gap-2.5 px-1">
          <button
            type="button"
            onClick={() => applyZoom(zoom - 0.15)}
            className="rounded-md p-1 text-subtle hover:bg-muted hover:text-fg"
            aria-label="Zoom out"
          >
            <ZoomOut className="h-4 w-4" />
          </button>
          <input
            type="range"
            min={1}
            max={3}
            step={0.05}
            value={zoom}
            onChange={(e) => applyZoom(Number(e.target.value))}
            aria-label="Zoom level"
            className="h-1.5 flex-1 cursor-pointer accent-primary"
          />
          <button
            type="button"
            onClick={() => applyZoom(zoom + 0.15)}
            className="rounded-md p-1 text-subtle hover:bg-muted hover:text-fg"
            aria-label="Zoom in"
          >
            <ZoomIn className="h-4 w-4" />
          </button>
          <span className="w-11 text-right text-xs font-semibold tabular-nums text-subtle">{Math.round(zoom * 100)}%</span>
        </div>

        {/* Footer Actions */}
        <div className="flex justify-end gap-2 border-t border-border/70 pt-3">
          <Button type="button" variant="outline" disabled={saving} onClick={onCancel}>
            Cancel
          </Button>
          <Button type="button" variant="primary" disabled={saving || !imgEl} onClick={handleSave}>
            {saving ? "Saving…" : "Save picture"}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
