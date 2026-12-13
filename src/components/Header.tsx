import React from 'react';
import { ArrowRight, Play, RotateCcw, Download } from 'lucide-react';
import { ToolMode } from '../types';

interface HeaderProps {
  activeMode: ToolMode;
  isProcessing: boolean;
  onStartProcess: () => void;
  onReset: () => void;
  onExport?: () => void;
  exportLabel?: string | null;
  hasImage: boolean;
  hasEnhanced: boolean;
}

export const Header: React.FC<HeaderProps> = ({
  activeMode,
  isProcessing,
  onStartProcess,
  onReset,
  onExport,
  exportLabel,
  hasImage,
  hasEnhanced,
}) => {
  return (
    <header className="flex items-center justify-between px-8 py-4 mb-2">
      {/* Title & Mode Switcher Pills */}
      <div className="flex items-center gap-6">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-neutral-900 capitalize">
            {activeMode === 'upscale' && 'Super Resolution Studio'}
            {activeMode === 'expand' && 'Generative Canvas Expansion'}
            {activeMode === 'specs' && 'Hardware & Setup Advisor'}
            {activeMode === 'history' && 'Exported Gallery'}
          </h2>
          <p className="text-xs text-neutral-400 font-medium">
            {activeMode === 'upscale' && 'Single & bulk AI pixel synthesis'}
            {activeMode === 'expand' && 'Single & bulk edge-feathered canvas expansion'}
            {activeMode === 'specs' && 'Tailoring models and tile sizing to your hardware'}
            {activeMode === 'history' && 'Past local upscaled images and batch tasks'}
          </p>
        </div>
      </div>

      {/* Primary Action Controls */}
      <div className="flex items-center gap-3">
        {hasImage && (
          <button
            onClick={onReset}
            disabled={isProcessing}
            className="flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-medium text-neutral-600 bg-white hover:bg-neutral-100 border border-black/[0.05] shadow-sm transition-all disabled:opacity-50"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Clear
          </button>
        )}

        {hasEnhanced && !isProcessing && onExport && (
          <button
            onClick={onExport}
            className="flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-bold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 shadow-sm transition-all active:scale-95"
          >
            <Download className="w-3.5 h-3.5" />
            {exportLabel ? exportLabel : 'Export PNG'}
          </button>
        )}

        {activeMode !== 'specs' && activeMode !== 'history' && (
          <button
            onClick={onStartProcess}
            disabled={!hasImage || isProcessing}
            className={`flex items-center gap-2 px-6 py-2.5 rounded-full text-xs font-bold transition-all shadow-pill ${isProcessing
                ? 'bg-neutral-800 text-white cursor-wait animate-pulse'
                : hasImage
                  ? 'bg-black text-white hover:bg-neutral-800 active:scale-95'
                  : 'bg-neutral-200 text-neutral-400 cursor-not-allowed'
              }`}
          >
            {isProcessing ? (
              <>
                <div className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                <span>Processing...</span>
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5 fill-white" />
                <span>Execute Enhancement</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </>
            )}
          </button>
        )}
      </div>
    </header>
  );
};
