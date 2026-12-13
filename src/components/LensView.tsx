import React, { useState, useRef, useCallback, useEffect } from 'react';
import { Scaling, Image as ImageIcon } from 'lucide-react';

interface LensViewProps {
  originalUrl: string;
  enhancedUrl?: string;
  isProcessing: boolean;
  modelName: string;
  gpuName?: string;
  lensSize?: number; // diameter in px, default 220
}

const ZOOM = 2.5;

export const LensView: React.FC<LensViewProps> = ({
  originalUrl,
  enhancedUrl,
  isProcessing,
  modelName,
  gpuName = 'GPU',
  lensSize = 220,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const enhancedImgRef = useRef<HTMLImageElement>(null);
  const originalImgRef = useRef<HTMLImageElement>(null);

  const lensBoxRef = useRef<HTMLDivElement>(null);
  const origZoomImgRef = useRef<HTMLImageElement>(null);
  const enhZoomImgRef = useRef<HTMLImageElement>(null);

  const [isHovering, setIsHovering] = useState(false);
  const [imgSize, setImgSize] = useState<{ w: number; h: number; left: number; top: number }>({
    w: 600,
    h: 400,
    left: 0,
    top: 0,
  });

  const imgSizeRef = useRef(imgSize);
  imgSizeRef.current = imgSize;

  const pendingPosRef = useRef<{ x: number; y: number } | null>(null);
  const rafRef = useRef<number | null>(null);

  const radius = lensSize / 2;

  const measureImage = useCallback(() => {
    const img = enhancedImgRef.current || originalImgRef.current;
    const container = containerRef.current;
    if (!img || !container) return;

    const containerRect = container.getBoundingClientRect();
    const naturalW = img.naturalWidth || 1;
    const naturalH = img.naturalHeight || 1;
    const containerW = containerRect.width || 1;
    const containerH = containerRect.height || 1;

    const imgAspect = naturalW / naturalH;
    const containerAspect = containerW / containerH;

    let renderW: number;
    let renderH: number;
    if (imgAspect > containerAspect) {
      renderW = containerW;
      renderH = containerW / imgAspect;
    } else {
      renderH = containerH;
      renderW = containerH * imgAspect;
    }

    setImgSize({
      w: renderW,
      h: renderH,
      left: (containerW - renderW) / 2,
      top: (containerH - renderH) / 2,
    });
  }, []);

  useEffect(() => {
    measureImage();
    window.addEventListener('resize', measureImage);
    return () => {
      window.removeEventListener('resize', measureImage);
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, [measureImage, originalUrl, enhancedUrl]);

  const applyLensTransform = useCallback(() => {
    rafRef.current = null;
    const pos = pendingPosRef.current;
    const container = containerRef.current;
    if (!pos || !container) return;

    const cw = container.clientWidth || 1;
    const ch = container.clientHeight || 1;
    const lensX = Math.max(radius, Math.min(cw - radius, pos.x));
    const lensY = Math.max(radius, Math.min(ch - radius, pos.y));

    if (lensBoxRef.current) {
      lensBoxRef.current.style.transform = `translate3d(${lensX - radius}px, ${lensY - radius}px, 0)`;
    }

    const { w, h, left, top } = imgSizeRef.current;
    const relX = (lensX - left) / (w || 1);
    const relY = (lensY - top) / (h || 1);
    const bgW = w * ZOOM;
    const bgH = h * ZOOM;
    const offsetX = relX * bgW - radius;
    const offsetY = relY * bgH - radius;

    if (origZoomImgRef.current) {
      origZoomImgRef.current.style.transform = `translate3d(${-offsetX}px, ${-offsetY}px, 0)`;
    }
    if (enhZoomImgRef.current) {
      enhZoomImgRef.current.style.transform = `translate3d(${-(offsetX + radius)}px, ${-offsetY}px, 0)`;
    }
  }, [radius]);

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    pendingPosRef.current = { x: e.clientX - rect.left, y: e.clientY - rect.top };
    if (!isHovering) setIsHovering(true);
    if (rafRef.current === null) {
      rafRef.current = requestAnimationFrame(applyLensTransform);
    }
  };

  const handleMouseLeave = () => {
    setIsHovering(false);
    pendingPosRef.current = null;
  };

  const showLens = Boolean(isHovering && enhancedUrl && !isProcessing);
  const zoomedW = imgSize.w * ZOOM;
  const zoomedH = imgSize.h * ZOOM;

  return (
    <div
      ref={containerRef}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      className="relative w-full h-full min-h-[340px] rounded-3xl overflow-hidden select-none bg-neutral-900 border border-black/10 shadow-elevated flex items-center justify-center group"
      style={{ cursor: showLens ? 'crosshair' : 'default' }}
    >
      {/* Base image — always the enhanced result (or original if not yet processed) */}
      <img
        ref={enhancedImgRef}
        src={enhancedUrl || originalUrl}
        alt="Enhanced"
        onLoad={measureImage}
        className={`absolute inset-0 w-full h-full object-contain pointer-events-none transition-all duration-300 ${
          isProcessing ? 'filter blur-[1px]' : ''
        }`}
      />

      {!enhancedUrl && !isProcessing && (
        <img
          ref={originalImgRef}
          src={originalUrl}
          alt="Original"
          onLoad={measureImage}
          className="absolute inset-0 w-full h-full object-contain pointer-events-none"
        />
      )}

      {/* ── GPU-COMPOSITED LENS ─────────────────────────────────── */}
      {enhancedUrl && !isProcessing && (
        <div
          ref={lensBoxRef}
          className="absolute top-0 left-0 z-30 pointer-events-none will-change-transform"
          style={{
            width: lensSize,
            height: lensSize,
            opacity: showLens ? 1 : 0,
            transition: 'opacity 120ms ease',
          }}
        >
          {/* Outer ring glow */}
          <div
            className="absolute inset-0 rounded-full"
            style={{
              boxShadow:
                '0 0 0 2px rgba(255,255,255,0.9), 0 0 0 3px rgba(0,0,0,0.3), 0 8px 32px rgba(0,0,0,0.6)',
            }}
          />

          {/* Left half — original image */}
          <div
            className="absolute top-0 left-0 rounded-l-full overflow-hidden bg-neutral-950"
            style={{ width: radius, height: lensSize }}
          >
            <img
              ref={origZoomImgRef}
              src={originalUrl}
              alt=""
              draggable={false}
              className="max-w-none max-h-none will-change-transform pointer-events-none"
              style={{ width: zoomedW, height: zoomedH }}
            />
          </div>

          {/* Right half — enhanced image */}
          <div
            className="absolute top-0 right-0 rounded-r-full overflow-hidden bg-neutral-950"
            style={{ width: radius, height: lensSize }}
          >
            <img
              ref={enhZoomImgRef}
              src={enhancedUrl}
              alt=""
              draggable={false}
              className="max-w-none max-h-none will-change-transform pointer-events-none"
              style={{ width: zoomedW, height: zoomedH }}
            />
          </div>

          {/* Centre divider */}
          <div
            className="absolute top-0 bottom-0 left-1/2 w-px bg-white/70 -translate-x-px"
            style={{ boxShadow: '0 0 4px rgba(0,0,0,0.5)' }}
          />

          {/* Inner micro labels */}
          <div className="absolute bottom-3 left-2 text-[8px] font-bold text-white/70 uppercase tracking-wider leading-none">
            Orig
          </div>
          <div className="absolute bottom-3 right-2 text-[8px] font-bold text-white/90 uppercase tracking-wider leading-none">
            {modelName.length > 6 ? 'AI' : modelName}
          </div>

          {/* Crosshair dot */}
          <div className="absolute top-1/2 left-1/2 w-1.5 h-1.5 rounded-full bg-white shadow-sm -translate-x-1/2 -translate-y-1/2" />
        </div>
      )}

      {/* Idle hint when no lens active yet */}
      {enhancedUrl && !isProcessing && !isHovering && (
        <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-10 px-4 py-2 rounded-full bg-black/60 backdrop-blur-md text-white text-[11px] font-medium border border-white/10 pointer-events-none animate-pulse">
          Hover to compare with lens
        </div>
      )}

      {/* Floating Badges */}
      <div className="absolute top-4 left-4 z-10 flex items-center gap-2 px-3 py-1.5 rounded-full bg-black/60 backdrop-blur-md text-white text-[11px] font-medium border border-white/10 shadow-sm pointer-events-none">
        <ImageIcon className="w-3 h-3 text-neutral-300" />
        <span>Source / Result</span>
      </div>

      <div className="absolute top-4 right-4 z-10 flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/90 backdrop-blur-md text-neutral-900 text-[11px] font-bold border border-black/5 shadow-pill pointer-events-none">
        <Scaling className="w-3 h-3 text-neutral-900" />
        <span>{enhancedUrl ? `${modelName}` : 'Preview Mode'}</span>
      </div>

      {/* Processing Overlay */}
      {isProcessing && (
        <div className="absolute inset-0 bg-black/50 backdrop-blur-sm z-30 flex flex-col items-center justify-center text-white">
          <div className="relative w-16 h-16 mb-4">
            <div className="absolute inset-0 rounded-full border-4 border-white/20 border-t-white animate-spin" />
            <div className="absolute inset-2 rounded-full border-4 border-white/10 border-b-white animate-spin [animation-direction:reverse]" />
          </div>
          <p className="text-sm font-semibold tracking-wide">Enhancing Image...</p>
          <p className="text-xs text-neutral-400 mt-1">Processing tiles on {gpuName}</p>
        </div>
      )}
    </div>
  );
};
