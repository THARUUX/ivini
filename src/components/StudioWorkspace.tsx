import React, { useRef, useState } from 'react';
import { ComparisonSlider } from './ComparisonSlider';
import { LensView } from './LensView';
import { ExpandCanvas } from './ExpandCanvas';
import { ModelSelector } from './ModelSelector';
import { ProcessQueue } from './ProcessQueue';
import { ToolMode, UpscaleModel, ExpandSettings, ProcessTask, BatchItem, AppNotification } from '../types';
import { readImageFiles } from '../services/systemSpecs';
import {
  UploadCloud,
  SlidersHorizontal,
  Columns2,
  ScanSearch,
  Images,
  FolderCog,
  RotateCcw,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Eye,
  Download,
  FolderDown,
  Play,
  Square,
  X,
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';

interface StudioWorkspaceProps {
  activeMode: ToolMode;
  imageUrl: string | null;
  enhancedUrl: string | null;
  isProcessing: boolean;
  models: UpscaleModel[];
  selectedModelId: string;
  onSelectModel: (id: string) => void;
  scaleFactor: number;
  onSelectScale: (scale: number) => void;
  expandSettings: ExpandSettings;
  onChangeExpandSettings: (settings: ExpandSettings) => void;
  onImagesSelected: (files: Array<{ url: string; name: string }>) => void;
  tasks: ProcessTask[];
  onSelectTask: (task: ProcessTask) => void;
  activeTaskId?: string;
  gpuName: string;
  vulkanVersion: string;
  vramUsage?: { usedMb: number; totalMb: number } | null;
  // Unified bulk management props
  batchItems: BatchItem[];
  isBatchRunning: boolean;
  onRemoveBatchItem: (id: string) => void;
  onClearBatch: () => void;
  onStartBatch: () => void;
  onStopBatch: () => void;
  onSaveBatchItem: (item: BatchItem) => void;
  onSaveAllBatch: () => void;
  inspectingBatchId: string | null;
  onInspectBatchItem: (item: BatchItem | null) => void;
  // Custom save location props
  saveDirectory: string | null;
  defaultSaveDirectory: string;
  onPickSaveDirectory: () => void;
  onResetSaveDirectory: () => void;
  isExternalDragging?: boolean;
  onNotify?: (type: AppNotification['type'], title: string, message: string) => void;
}

export const StudioWorkspace: React.FC<StudioWorkspaceProps> = ({
  activeMode,
  imageUrl,
  enhancedUrl,
  isProcessing,
  models,
  selectedModelId,
  onSelectModel,
  scaleFactor,
  onSelectScale,
  expandSettings,
  onChangeExpandSettings,
  onImagesSelected,
  tasks,
  onSelectTask,
  activeTaskId,
  gpuName,
  vulkanVersion: _vulkanVersion,
  vramUsage,
  batchItems,
  isBatchRunning,
  onRemoveBatchItem,
  onClearBatch,
  onStartBatch,
  onStopBatch,
  onSaveBatchItem,
  onSaveAllBatch,
  inspectingBatchId,
  onInspectBatchItem,
  saveDirectory,
  defaultSaveDirectory,
  onPickSaveDirectory,
  onResetSaveDirectory,
  isExternalDragging = false,
  onNotify,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [viewMode, setViewMode] = useState<'slider' | 'lens'>('slider');
  const isDragging = isExternalDragging;

  // Reset to slider view whenever a new source image is loaded
  React.useEffect(() => {
    setViewMode('slider');
  }, [imageUrl]);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const { images, skippedCount } = await readImageFiles(e.target.files);
    e.target.value = '';
    if (images.length > 0) {
      onImagesSelected(images);
    }
    if (skippedCount > 0 && onNotify) {
      onNotify(
        images.length > 0 ? 'info' : 'error',
        images.length > 0 ? 'Some Files Skipped' : 'Unsupported File',
        images.length > 0
          ? `Loaded ${images.length} image(s); skipped ${skippedCount} unsupported item(s).`
          : 'Please choose PNG, JPG, WebP, BMP, GIF, TIFF, or AVIF image files.'
      );
    }
  };

  const loadSample = (type: 'cyberpunk' | 'nature' | 'portrait') => {
    const samples = {
      cyberpunk: 'https://images.unsplash.com/photo-1578632767115-351597cf2477?w=600&auto=format&fit=crop&q=80',
      nature: 'https://images.unsplash.com/photo-1470071459604-3b5ec3a7fe05?w=600&auto=format&fit=crop&q=80',
      portrait: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=600&auto=format&fit=crop&q=80',
    };
    onImagesSelected([{ url: samples[type], name: `sample_${type}.jpg` }]);
  };

  const selectedModel = models.find((m) => m.id === selectedModelId) || models[0];
  const isBulkMode = batchItems.length > 1 && !inspectingBatchId;

  const completedCount = batchItems.filter((i) => i.status === 'completed').length;
  const errorCount = batchItems.filter((i) => i.status === 'error').length;
  const queuedCount = batchItems.filter((i) => i.status === 'queued' || i.status === 'error').length;
  const processingItem = batchItems.find((i) => i.status === 'processing');
  const finishedTotal = completedCount + errorCount;
  const activeItemFraction =
    processingItem && typeof processingItem.progress === 'number'
      ? Math.min(0.99, Math.max(0, processingItem.progress / 100))
      : 0;
  const batchPercent =
    batchItems.length > 0
      ? Math.round(((finishedTotal + activeItemFraction) / batchItems.length) * 100)
      : 0;

  const inspectingIndex = inspectingBatchId
    ? batchItems.findIndex((i) => i.id === inspectingBatchId)
    : -1;
  const inspectingItem = inspectingIndex >= 0 ? batchItems[inspectingIndex] : null;
  const hasPrevBatchItem = inspectingIndex > 0;
  const hasNextBatchItem = inspectingIndex >= 0 && inspectingIndex < batchItems.length - 1;

  // Keyboard navigation (Left / Right arrows & Escape) when previewing bulk queue items one by one
  React.useEffect(() => {
    if (!inspectingBatchId || batchItems.length <= 1) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'ArrowLeft' && inspectingIndex > 0) {
        e.preventDefault();
        onInspectBatchItem(batchItems[inspectingIndex - 1]);
      } else if (e.key === 'ArrowRight' && inspectingIndex >= 0 && inspectingIndex < batchItems.length - 1) {
        e.preventDefault();
        onInspectBatchItem(batchItems[inspectingIndex + 1]);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        onInspectBatchItem(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [batchItems, inspectingBatchId, inspectingIndex, onInspectBatchItem]);

  return (
    <div className="flex-1 h-[calc(100vh-7rem)] flex gap-6 px-8 pb-6">
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept="image/*"
        className="hidden"
        onChange={handleFileUpload}
      />

      {/* Main Canvas Area (Center) */}
      <div className="flex-1 h-full flex flex-col justify-between min-w-0">
        {isBulkMode ? (
          /* ── UNIFIED BULK MANAGEMENT & LIVE PROGRESS VIEW ─────────────────── */
          <div
            className={`relative w-full h-full flex flex-col p-6 rounded-3xl glass-panel shadow-elevated border-2 transition-all ${isDragging ? 'border-black bg-white/95' : 'border-transparent'
              }`}
          >
            {isDragging && (
              <div className="absolute inset-0 z-30 rounded-3xl bg-white/85 backdrop-blur-sm border-2 border-dashed border-black flex flex-col items-center justify-center p-6 text-center pointer-events-none">
                <div className="w-14 h-14 rounded-full bg-black text-white flex items-center justify-center mb-3 shadow-pill">
                  <UploadCloud className="w-6 h-6" />
                </div>
                <h3 className="text-base font-bold text-neutral-900">Drop images to add to Bulk Queue</h3>
                <p className="text-xs text-neutral-500 mt-1">
                  Release to append image(s) to the current upscale queue.
                </p>
              </div>
            )}
            {/* Bulk Toolbar */}
            <div className="flex items-center justify-between pb-4 mb-4 border-b border-black/[0.05]">
              <div>
                <h3 className="text-sm font-bold text-neutral-900">
                  Bulk Queue ({batchItems.length} images)
                </h3>
                <p className="text-[11px] text-neutral-400">
                  {completedCount} completed • {queuedCount} pending
                  {errorCount > 0 ? ` • ${errorCount} failed` : ''}
                </p>
              </div>

              <div className="flex items-center gap-2">
                {batchItems.length > 0 && (
                  <button
                    onClick={() => onInspectBatchItem(batchItems[0])}
                    className="flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold bg-white hover:bg-neutral-100 text-neutral-800 border border-black/[0.08] shadow-sm transition-all"
                    title="Open and preview queue images one by one"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    Preview One by One
                  </button>
                )}

                <button
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isBatchRunning}
                  className="flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold bg-white hover:bg-neutral-100 text-neutral-700 border border-black/[0.06] shadow-sm transition-all disabled:opacity-50"
                >
                  <UploadCloud className="w-3.5 h-3.5" />
                  Add Images
                </button>

                <button
                  onClick={onClearBatch}
                  disabled={isBatchRunning}
                  className="px-3.5 py-2 rounded-full text-xs font-medium bg-white hover:bg-neutral-100 text-neutral-600 border border-black/[0.06] shadow-sm transition-all disabled:opacity-50"
                >
                  Clear All
                </button>

                {completedCount > 0 && (
                  <button
                    onClick={onSaveAllBatch}
                    className="flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-bold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 shadow-sm transition-all"
                  >
                    <FolderDown className="w-3.5 h-3.5" />
                    Save All ({completedCount})
                  </button>
                )}

                {isBatchRunning ? (
                  <button
                    onClick={onStopBatch}
                    className="flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-bold bg-red-600 hover:bg-red-700 text-white shadow-pill transition-all"
                  >
                    <Square className="w-3 h-3 fill-white" />
                    Stop
                  </button>
                ) : (
                  <button
                    onClick={onStartBatch}
                    disabled={queuedCount === 0}
                    className={`flex items-center gap-1.5 px-5 py-2 rounded-full text-xs font-bold shadow-pill transition-all ${queuedCount > 0
                        ? 'bg-black text-white hover:bg-neutral-800 active:scale-95'
                        : 'bg-neutral-200 text-neutral-400 cursor-not-allowed'
                      }`}
                  >
                    <Play className="w-3.5 h-3.5 fill-white" />
                    Run Batch ({queuedCount})
                  </button>
                )}
              </div>
            </div>

            {/* Live Upscaling Progress Bar */}
            {(isBatchRunning || finishedTotal > 0) && (
              <div className="mb-4 p-3.5 rounded-2xl bg-neutral-900 text-white">
                <div className="flex items-center justify-between text-xs mb-2">
                  <span className="font-semibold flex items-center gap-2">
                    {isBatchRunning ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-400" />
                        <span>
                          Processing {Math.min(finishedTotal + 1, batchItems.length)} of {batchItems.length}:{' '}
                          <span className="text-neutral-300 font-mono">{processingItem?.filename || '...'}</span>
                        </span>
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                        <span>
                          Batch Finished ({completedCount}/{batchItems.length} succeeded)
                        </span>
                      </>
                    )}
                  </span>
                  <span className="font-mono text-emerald-400 font-bold">{batchPercent}%</span>
                </div>
                <div className="w-full h-2 rounded-full bg-white/10 overflow-hidden">
                  <div
                    className="h-full bg-emerald-400 transition-all duration-300"
                    style={{ width: `${batchPercent}%` }}
                  />
                </div>
              </div>
            )}

            {/* Batch Items Grid */}
            <div className="flex-1 overflow-y-auto grid grid-cols-3 gap-4 pr-1 content-start">
              {batchItems.map((item, idx) => (
                <div
                  key={item.id}
                  onClick={() => onInspectBatchItem(item)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onInspectBatchItem(item);
                    }
                  }}
                  className="p-3 rounded-2xl bg-white border border-black/[0.05] hover:border-black/30 hover:shadow-md cursor-pointer shadow-sm flex flex-col justify-between gap-2 relative group transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black"
                >
                  <span className="absolute top-5 left-5 z-10 px-2 py-0.5 rounded-full bg-black/65 backdrop-blur-sm text-white text-[10px] font-mono font-bold pointer-events-none">
                    #{idx + 1}
                  </span>

                  {!isBatchRunning && (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onRemoveBatchItem(item.id);
                      }}
                      className="absolute top-5 right-5 z-10 w-6 h-6 rounded-full bg-black/60 text-white opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center hover:bg-black"
                      title="Remove"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}

                  <div className="h-32 rounded-xl bg-neutral-900 overflow-hidden relative">
                    <img
                      src={item.resultUrl || item.sourceUrl}
                      alt={item.filename}
                      className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                    />
                    {item.status === 'processing' ? (
                      <div className="absolute inset-0 bg-black/55 backdrop-blur-[1px] flex flex-col items-center justify-center text-white px-3">
                        <Loader2 className="w-5 h-5 animate-spin mb-1" />
                        <span className="text-[10px] font-semibold">
                          {typeof item.progress === 'number' ? `${item.progress}%` : 'Upscaling...'}
                        </span>
                        {item.stage && (
                          <span className="text-[9px] text-neutral-300 truncate max-w-full mt-0.5">
                            {item.stage}
                          </span>
                        )}
                      </div>
                    ) : (
                      <div className="absolute inset-0 bg-black/35 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center pointer-events-none">
                        <span className="flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/95 text-neutral-900 text-[10px] font-bold shadow-sm">
                          <Eye className="w-3 h-3" />
                          {item.resultUrl ? 'Compare Result' : 'Preview Image'}
                        </span>
                      </div>
                    )}
                  </div>

                  <div>
                    <p className="text-xs font-semibold text-neutral-900 truncate">{item.filename}</p>
                    <div className="flex items-center justify-between mt-1 text-[10px]">
                      {item.status === 'queued' && (
                        <span className="text-neutral-400 font-medium">Queued • Click to preview</span>
                      )}
                      {item.status === 'processing' && (
                        <span className="text-amber-600 font-semibold animate-pulse">
                          {typeof item.progress === 'number' ? `Running (${item.progress}%)` : 'Running...'}
                        </span>
                      )}
                      {item.status === 'completed' && (
                        <span className="text-emerald-600 font-semibold flex items-center gap-1">
                          <CheckCircle2 className="w-3 h-3" />
                          {item.targetDimensions
                            ? `${item.targetDimensions.width}×${item.targetDimensions.height}`
                            : 'Done'}{' '}
                          • {item.elapsedSec}s
                        </span>
                      )}
                      {item.status === 'error' && (
                        <span className="text-red-600 font-semibold flex items-center gap-1 truncate" title={item.error}>
                          <AlertCircle className="w-3 h-3 shrink-0" />
                          Failed
                        </span>
                      )}

                      <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                        <button
                          onClick={() => onInspectBatchItem(item)}
                          className="p-1 rounded-full hover:bg-neutral-100 text-neutral-600"
                          title={item.resultUrl ? 'Inspect (Slider / Lens)' : 'Preview Image'}
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                        {item.status === 'completed' && item.resultUrl && (
                          <button
                            onClick={() => onSaveBatchItem(item)}
                            className="p-1 rounded-full hover:bg-emerald-50 text-emerald-700"
                            title="Save PNG"
                          >
                            <Download className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : !imageUrl ? (
          /* ── EMPTY STATE / MULTI-IMAGE DROPZONE ───────────────────────────── */
          <div
            role="button"
            tabIndex={0}
            aria-label="Drop or browse images to upscale"
            onClick={() => fileInputRef.current?.click()}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                fileInputRef.current?.click();
              }
            }}
            className={`w-full h-full rounded-3xl glass-panel border-2 border-dashed cursor-pointer transition-all duration-300 flex flex-col items-center justify-center p-8 text-center group shadow-elevated focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black ${isDragging ? 'border-black bg-white/95 scale-[0.995]' : 'border-neutral-300 hover:border-black'
              }`}
          >
            <div
              className={`w-16 h-16 rounded-full transition-all duration-300 flex items-center justify-center mb-4 shadow-sm ${isDragging
                  ? 'bg-black text-white scale-110'
                  : 'bg-neutral-100 group-hover:bg-black group-hover:text-white text-neutral-700'
                }`}
            >
              <UploadCloud className="w-7 h-7" />
            </div>

            <h3 className="text-lg font-bold text-neutral-900 tracking-tight">
              {isDragging ? 'Release to load image(s)' : 'Drop 1 or multiple images to upscale or expand'}
            </h3>
            <p className="text-xs text-neutral-400 mt-1 max-w-sm">
              Drop a single image for Studio view, or select multiple images for automatic Bulk Queue processing on your {gpuName}.
            </p>

            <button
              onClick={(e) => {
                e.stopPropagation();
                fileInputRef.current?.click();
              }}
              className="mt-6 px-5 py-2.5 rounded-full text-xs font-bold bg-black text-white hover:bg-neutral-800 shadow-pill transition-all"
            >
              Browse Single or Multiple Files
            </button>

            <div className="mt-8 pt-6 border-t border-black/[0.04] w-full max-w-md" onClick={(e) => e.stopPropagation()}>
              <span className="text-[11px] font-bold text-neutral-400 uppercase tracking-widest block mb-3">
                Or Try Sample Images
              </span>
              <div className="flex items-center justify-center gap-2">
                <button
                  onClick={() => loadSample('cyberpunk')}
                  className="px-3 py-1.5 rounded-full text-xs font-semibold bg-white hover:bg-neutral-100 border border-black/[0.06] text-neutral-700 shadow-sm transition-all"
                >
                  Cyberpunk Art
                </button>
                <button
                  onClick={() => loadSample('portrait')}
                  className="px-3 py-1.5 rounded-full text-xs font-semibold bg-white hover:bg-neutral-100 border border-black/[0.06] text-neutral-700 shadow-sm transition-all"
                >
                  Studio Portrait
                </button>
                <button
                  onClick={() => loadSample('nature')}
                  className="px-3 py-1.5 rounded-full text-xs font-semibold bg-white hover:bg-neutral-100 border border-black/[0.06] text-neutral-700 shadow-sm transition-all"
                >
                  Landscape
                </button>
              </div>
            </div>
          </div>
        ) : (
          /* ── SINGLE IMAGE / ONE-BY-ONE BULK PREVIEW CANVAS AREA ───────────── */
          <div className="w-full h-full flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2 min-w-0">
                {inspectingBatchId && (
                  <>
                    <button
                      onClick={() => onInspectBatchItem(null)}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-bold bg-black text-white shadow-sm hover:bg-neutral-800 transition-all shrink-0"
                    >
                      <ArrowLeft className="w-3 h-3" />
                      Queue ({batchItems.length})
                    </button>

                    {batchItems.length > 1 && inspectingItem && (
                      <div className="flex items-center gap-1 px-1.5 py-1 rounded-full bg-white border border-black/[0.06] shadow-sm min-w-0">
                        <button
                          onClick={() => hasPrevBatchItem && onInspectBatchItem(batchItems[inspectingIndex - 1])}
                          disabled={!hasPrevBatchItem}
                          aria-label="Previous image in queue"
                          title="Previous image (Left Arrow)"
                          className="p-1 rounded-full hover:bg-neutral-100 text-neutral-700 disabled:opacity-30 disabled:cursor-not-allowed transition-all"
                        >
                          <ChevronLeft className="w-3.5 h-3.5" />
                        </button>

                        <span className="text-[11px] font-mono font-bold text-neutral-900 px-1 shrink-0">
                          {inspectingIndex + 1} / {batchItems.length}
                        </span>

                        <span className="text-[11px] font-medium text-neutral-600 truncate max-w-[150px]" title={inspectingItem.filename}>
                          {inspectingItem.filename}
                        </span>

                        {inspectingItem.status === 'completed' && (
                          <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-bold shrink-0">
                            Done
                          </span>
                        )}
                        {inspectingItem.status === 'processing' && (
                          <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 text-[10px] font-bold animate-pulse shrink-0">
                            Upscaling...
                          </span>
                        )}
                        {inspectingItem.status === 'queued' && (
                          <span className="px-2 py-0.5 rounded-full bg-neutral-100 text-neutral-500 text-[10px] font-semibold shrink-0">
                            Queued
                          </span>
                        )}
                        {inspectingItem.status === 'error' && (
                          <span className="px-2 py-0.5 rounded-full bg-red-50 text-red-600 text-[10px] font-bold shrink-0">
                            Failed
                          </span>
                        )}

                        <button
                          onClick={() => hasNextBatchItem && onInspectBatchItem(batchItems[inspectingIndex + 1])}
                          disabled={!hasNextBatchItem}
                          aria-label="Next image in queue"
                          title="Next image (Right Arrow)"
                          className="p-1 rounded-full hover:bg-neutral-100 text-neutral-700 disabled:opacity-30 disabled:cursor-not-allowed transition-all"
                        >
                          <ChevronRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </>
                )}

                {enhancedUrl && (
                  <div className="flex items-center gap-1 px-1 py-1 rounded-full bg-white border border-black/[0.06] shadow-sm shrink-0">
                    <button
                      onClick={() => setViewMode('slider')}
                      className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-bold transition-all duration-200 ${viewMode === 'slider'
                          ? 'bg-black text-white shadow-sm'
                          : 'text-neutral-500 hover:text-neutral-800'
                        }`}
                    >
                      <Columns2 className="w-3 h-3" />
                      Slider
                    </button>
                    <button
                      onClick={() => setViewMode('lens')}
                      className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-bold transition-all duration-200 ${viewMode === 'lens'
                          ? 'bg-black text-white shadow-sm'
                          : 'text-neutral-500 hover:text-neutral-800'
                        }`}
                    >
                      <ScanSearch className="w-3 h-3" />
                      Lens
                    </button>
                  </div>
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {inspectingItem ? (
                  <>
                    {inspectingItem.status === 'completed' && inspectingItem.resultUrl && (
                      <button
                        onClick={() => onSaveBatchItem(inspectingItem)}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-bold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 shadow-sm transition-all"
                      >
                        <Download className="w-3.5 h-3.5" />
                        Save This PNG
                      </button>
                    )}

                    {isBatchRunning ? (
                      <button
                        onClick={onStopBatch}
                        className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-[11px] font-bold bg-red-600 hover:bg-red-700 text-white shadow-sm transition-all"
                      >
                        <Square className="w-3 h-3 fill-white" />
                        Stop Batch ({finishedTotal}/{batchItems.length})
                      </button>
                    ) : (
                      queuedCount > 0 && (
                        <button
                          onClick={onStartBatch}
                          disabled={isProcessing}
                          className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-[11px] font-bold bg-black hover:bg-neutral-800 text-white shadow-sm transition-all disabled:opacity-50"
                        >
                          <Play className="w-3 h-3 fill-white" />
                          Run Batch ({queuedCount})
                        </button>
                      )
                    )}
                  </>
                ) : (
                  <button
                    onClick={() => fileInputRef.current?.click()}
                    disabled={isProcessing}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-semibold bg-white hover:bg-neutral-100 text-neutral-700 border border-black/[0.06] shadow-sm transition-all disabled:opacity-50"
                  >
                    <Images className="w-3.5 h-3.5" />
                    Add More (Bulk)
                  </button>
                )}
              </div>
            </div>

            <div className="flex-1 min-h-0 relative">
              {isDragging && (
                <div className="absolute inset-0 z-40 rounded-3xl bg-white/85 backdrop-blur-sm border-2 border-dashed border-black flex flex-col items-center justify-center p-6 text-center pointer-events-none">
                  <div className="w-14 h-14 rounded-full bg-black text-white flex items-center justify-center mb-3 shadow-pill">
                    <UploadCloud className="w-6 h-6" />
                  </div>
                  <h3 className="text-base font-bold text-neutral-900">Drop image(s) to upscale</h3>
                  <p className="text-xs text-neutral-500 mt-1">
                    Drop 1 image to replace the current canvas, or multiple to start a Bulk Queue.
                  </p>
                </div>
              )}
              {activeMode === 'upscale' || enhancedUrl ? (
                viewMode === 'lens' && enhancedUrl ? (
                  <LensView
                    originalUrl={imageUrl}
                    enhancedUrl={enhancedUrl}
                    isProcessing={isProcessing}
                    modelName={activeMode === 'expand' ? 'LaMa Inpaint' : selectedModel.name}
                    gpuName={gpuName}
                  />
                ) : (
                  <ComparisonSlider
                    originalUrl={imageUrl}
                    enhancedUrl={enhancedUrl || undefined}
                    isProcessing={isProcessing}
                    modelName={activeMode === 'expand' ? 'LaMa Inpaint' : selectedModel.name}
                    gpuName={gpuName}
                  />
                )
              ) : (
                <ExpandCanvas
                  imageUrl={imageUrl}
                  settings={expandSettings}
                  onChangeSettings={onChangeExpandSettings}
                  isProcessing={isProcessing}
                />
              )}
            </div>

            {/* Bottom Thumbnail Filmstrip for One-by-One Bulk Queue Navigation */}
            {inspectingBatchId && batchItems.length > 1 && (
              <div className="flex items-center gap-2 p-2 rounded-2xl glass-panel border border-black/[0.05] shadow-sm overflow-x-auto">
                {batchItems.map((item, idx) => {
                  const isActive = item.id === inspectingBatchId;
                  return (
                    <button
                      key={item.id}
                      onClick={() => onInspectBatchItem(item)}
                      title={`#${idx + 1} ${item.filename}`}
                      className={`relative w-16 h-12 rounded-xl overflow-hidden shrink-0 border-2 transition-all ${isActive
                          ? 'border-black ring-2 ring-black/20 scale-[1.03]'
                          : 'border-transparent opacity-70 hover:opacity-100'
                        }`}
                    >
                      <img
                        src={item.resultUrl || item.sourceUrl}
                        alt={item.filename}
                        className="w-full h-full object-cover"
                      />
                      <span className="absolute top-0.5 left-1 px-1 rounded bg-black/65 text-white text-[9px] font-mono font-bold">
                        {idx + 1}
                      </span>
                      {item.status === 'processing' && (
                        <span className="absolute inset-0 bg-black/50 flex items-center justify-center text-white">
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        </span>
                      )}
                      {item.status === 'completed' && (
                        <span className="absolute bottom-0.5 right-0.5 w-4 h-4 rounded-full bg-emerald-500 text-white flex items-center justify-center shadow">
                          <CheckCircle2 className="w-2.5 h-2.5" />
                        </span>
                      )}
                      {item.status === 'error' && (
                        <span className="absolute bottom-0.5 right-0.5 w-4 h-4 rounded-full bg-red-500 text-white flex items-center justify-center shadow">
                          <AlertCircle className="w-2.5 h-2.5" />
                        </span>
                      )}
                    </button>
                  );
                })}
                {!isBatchRunning && (
                  <button
                    onClick={() => fileInputRef.current?.click()}
                    title="Add more images to Bulk Queue"
                    className="w-12 h-12 rounded-xl shrink-0 border-2 border-dashed border-neutral-300 hover:border-black text-neutral-500 hover:text-black flex items-center justify-center transition-all"
                  >
                    <UploadCloud className="w-4 h-4" />
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Right Controls & Telemetry Column */}
      <div className="w-80 h-full flex flex-col justify-between gap-3">
        {/* Model & Scale Control Card */}
        <div className="p-4 rounded-3xl glass-panel shadow-elevated">
          <div className="flex items-center justify-between pb-2.5 mb-3 border-b border-black/[0.04]">
            <span className="text-xs font-bold text-neutral-900 tracking-tight flex items-center gap-1.5">
              <SlidersHorizontal className="w-3.5 h-3.5 text-neutral-500" />
              Enhancement Controls
            </span>
            <span className="text-[10px] font-mono text-neutral-400">GPU Accelerated</span>
          </div>

          <ModelSelector
            models={models}
            selectedModelId={selectedModelId}
            onSelectModel={onSelectModel}
            scaleFactor={scaleFactor}
            onSelectScale={onSelectScale}
          />
        </div>

        {/* Custom Save Location Card */}
        <div className="px-4 py-3 rounded-2xl glass-panel border border-black/[0.04] shadow-sm">
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-[10px] font-bold text-neutral-400 uppercase tracking-wider flex items-center gap-1.5">
              <FolderCog className="w-3 h-3 text-neutral-500" />
              Save Location
            </span>
            <div className="flex items-center gap-1.5">
              {saveDirectory && (
                <button
                  onClick={onResetSaveDirectory}
                  className="text-[10px] text-neutral-400 hover:text-neutral-800 flex items-center gap-0.5"
                  title="Reset to Ask / Default"
                >
                  <RotateCcw className="w-2.5 h-2.5" />
                  Ask
                </button>
              )}
              <button
                onClick={onPickSaveDirectory}
                className="text-[10px] font-bold text-black hover:underline"
              >
                Change
              </button>
            </div>
          </div>
          <p className="text-[11px] font-mono text-neutral-700 truncate" title={saveDirectory || `Ask (default: ${defaultSaveDirectory})`}>
            {saveDirectory ? saveDirectory : `Ask each time (${defaultSaveDirectory})`}
          </p>
        </div>

        {/* Telemetry / Queue Dark Card */}
        <div className="flex-1 min-h-[180px]">
          <ProcessQueue
            tasks={tasks}
            onSelectTask={onSelectTask}
            activeTaskId={activeTaskId}
            vramUsage={vramUsage}
            gpuName={gpuName}
          />
        </div>
      </div>
    </div>
  );
};
