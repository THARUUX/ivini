import React, { useState, useRef, useCallback } from 'react';
import { ChevronsLeftRight, Scaling, Image as ImageIcon } from 'lucide-react';

interface ComparisonSliderProps {
  originalUrl: string;
  enhancedUrl?: string;
  isProcessing: boolean;
  modelName: string;
  gpuName?: string;
}

export const ComparisonSlider: React.FC<ComparisonSliderProps> = ({
  originalUrl,
  enhancedUrl,
  isProcessing,
  modelName,
  gpuName = 'GPU',
}) => {
  const [sliderPosition, setSliderPosition] = useState(50);
  const containerRef = useRef<HTMLDivElement>(null);
  const isDragging = useRef(false);

  const handleMove = useCallback((clientX: number) => {
    if (!containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const x = clientX - rect.left;
    const clampedPercentage = Math.max(0, Math.min(100, (x / rect.width) * 100));
    setSliderPosition(clampedPercentage);
  }, []);

  const onMouseDown = () => {
    isDragging.current = true;
  };

  const onMouseUp = () => {
    isDragging.current = false;
  };

  const onMouseMove = (e: React.MouseEvent) => {
    if (!isDragging.current) return;
    handleMove(e.clientX);
  };

  const onTouchMove = (e: React.TouchEvent) => {
    if (e.touches.length > 0) {
      handleMove(e.touches[0].clientX);
    }
  };

  return (
    <div
      ref={containerRef}
      onMouseMove={onMouseMove}
      onMouseUp={onMouseUp}
      onMouseLeave={onMouseUp}
      onTouchMove={onTouchMove}
      className="relative w-full h-full min-h-[340px] rounded-3xl overflow-hidden select-none bg-neutral-900 border border-black/10 shadow-elevated flex items-center justify-center group"
    >
      {/* Background/Enhanced Image (Shown on Right) */}
      <img
        src={enhancedUrl || originalUrl}
        alt="Enhanced"
        className={`absolute inset-0 w-full h-full object-contain pointer-events-none transition-all duration-300 ${
          isProcessing ? 'filter blur-[1px]' : ''
        }`}
      />

      {/* Foreground/Original Image (Clipped to Slider Left) */}
      {enhancedUrl && (
        <div
          className="absolute inset-0 overflow-hidden pointer-events-none"
          style={{ clipPath: `inset(0 ${100 - sliderPosition}% 0 0)` }}
        >
          <img
            src={originalUrl}
            alt="Original"
            className="absolute inset-0 w-full h-full object-contain filter contrast-[0.95] brightness-[0.98]"
          />
        </div>
      )}

      {/* Slider Divider Line & Handle */}
      {enhancedUrl && (
        <div
          className="absolute top-0 bottom-0 w-0.5 bg-white cursor-ew-resize z-20 shadow-[0_0_10px_rgba(0,0,0,0.5)]"
          style={{ left: `${sliderPosition}%` }}
          onMouseDown={onMouseDown}
          onTouchStart={onMouseDown}
        >
          <div className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-8 h-8 rounded-full bg-white text-black shadow-pill flex items-center justify-center cursor-ew-resize border border-black/10 transition-transform active:scale-90">
            <ChevronsLeftRight className="w-4 h-4 text-neutral-800" />
          </div>
        </div>
      )}

      {/* Floating Badges */}
      <div className="absolute top-4 left-4 z-10 flex items-center gap-2 px-3 py-1.5 rounded-full bg-black/60 backdrop-blur-md text-white text-[11px] font-medium border border-white/10 shadow-sm pointer-events-none">
        <ImageIcon className="w-3 h-3 text-neutral-300" />
        <span>Source</span>
      </div>

      <div className="absolute top-4 right-4 z-10 flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/90 backdrop-blur-md text-neutral-900 text-[11px] font-bold border border-black/5 shadow-pill pointer-events-none">
        <Scaling className="w-3 h-3 text-neutral-900" />
        <span>{enhancedUrl ? `${modelName} (Processed)` : 'Preview Mode'}</span>
      </div>

      {/* Processing Overlay with Ambient Pulse */}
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
