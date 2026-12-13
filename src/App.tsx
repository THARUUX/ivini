import React, { useState } from 'react';
import { getCurrentWebview } from '@tauri-apps/api/webview';
import { listen } from '@tauri-apps/api/event';
import { Sidebar } from './components/Sidebar';
import { Header } from './components/Header';
import { StudioWorkspace } from './components/StudioWorkspace';
import { HardwareAdvisor } from './components/HardwareAdvisor';
import { OnboardingModal } from './components/OnboardingModal';
import { ToolMode, ExpandSettings, ProcessTask, BatchItem, AppNotification, GateStatusResponse } from './types';
import {
  APP_VERSION,
  fallbackSystemSpecs,
  availableUpscaleModels,
  fetchLiveSystemSpecs,
  verifyAppGate,
  openExternalUrl,
  processUpscale,
  processExpand,
  fetchVramUsage,
  exportImage,
  exportBatchImages,
  getDefaultSaveDirectory,
  pickSaveDirectory,
  isTauriRuntime,
  readDroppedImages,
  readImageFiles,
} from './services/systemSpecs';
import { motion, AnimatePresence } from 'framer-motion';
import { CheckCircle2, AlertCircle, Info, X, UploadCloud, ShieldAlert, ExternalLink, RefreshCw, Loader2 } from 'lucide-react';

const SAVE_DIR_KEY = 'ivini_custom_save_dir';
const SEEN_VERSION_KEY = 'ivini_seen_version';

export const App: React.FC = () => {
  const [specs, setSpecs] = useState(fallbackSystemSpecs);
  const [activeMode, setActiveMode] = useState<ToolMode>('upscale');
  const [vramUsage, setVramUsage] = useState<{ usedMb: number; totalMb: number } | null>(null);
  const [gateStatus, setGateStatus] = useState<GateStatusResponse | null>(null);
  const [isCheckingGate, setIsCheckingGate] = useState<boolean>(() => isTauriRuntime());

  const runGateCheck = React.useCallback(async () => {
    if (!isTauriRuntime()) return;
    setIsCheckingGate(true);
    try {
      const status = await verifyAppGate();
      setGateStatus(status);
    } catch (err) {
      setGateStatus({
        allowed: false,
        reason: 'gate_error',
        message: err instanceof Error ? err.message : 'Unable to verify with ivini.tharuux.lk.',
        downloadUrl: 'https://ivini.tharuux.lk/#download',
        latestVersion: APP_VERSION,
        currentVersion: APP_VERSION,
        licenseMode: 'unknown',
      });
    } finally {
      setIsCheckingGate(false);
    }
  }, []);

  const [saveDirectory, setSaveDirectory] = useState<string | null>(() => {
    try {
      return localStorage.getItem(SAVE_DIR_KEY);
    } catch {
      return null;
    }
  });
  const [defaultSaveDirectory, setDefaultSaveDirectory] = useState<string>('Downloads');
  const [showGuide, setShowGuide] = useState<boolean>(() => {
    try {
      return localStorage.getItem(SEEN_VERSION_KEY) !== APP_VERSION;
    } catch {
      return true;
    }
  });

  const [notifications, setNotifications] = useState<AppNotification[]>([]);

  const pushNotification = React.useCallback(
    (type: AppNotification['type'], title: string, message: string) => {
      const id = `notif-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setNotifications((prev) => [...prev, { id, type, title, message }]);
      setTimeout(() => {
        setNotifications((prev) => prev.filter((n) => n.id !== id));
      }, 4500);
    },
    []
  );

  React.useEffect(() => {
    runGateCheck();
    fetchLiveSystemSpecs().then(setSpecs);
    getDefaultSaveDirectory().then(setDefaultSaveDirectory);
    const pollVram = async () => {
      const v = await fetchVramUsage();
      if (v) setVramUsage(v);
    };
    pollVram();
    const interval = setInterval(pollVram, 4000);

    let unlistenProgress: (() => void) | undefined;
    let cancelled = false;
    if (isTauriRuntime()) {
      listen<{ taskId: string; progress: number; stage: string }>('process-progress', (event) => {
        const { taskId, progress, stage } = event.payload;
        const mappedBatchId = activeTaskBatchMapRef.current[taskId] || taskId;
        setTasks((prev) =>
          prev.map((t) =>
            t.id === taskId && t.status === 'processing'
              ? { ...t, progress, stage }
              : t
          )
        );
        setBatchItems((prev) =>
          prev.map((item) =>
            item.id === mappedBatchId && item.status === 'processing'
              ? { ...item, progress, stage }
              : item
          )
        );
      })
        .then((unlisten) => {
          if (cancelled) unlisten();
          else unlistenProgress = unlisten;
        })
        .catch(() => { });
    }

    return () => {
      cancelled = true;
      clearInterval(interval);
      if (unlistenProgress) unlistenProgress();
    };
  }, [runGateCheck]);

  const handleCloseGuide = () => {
    setShowGuide(false);
    try {
      localStorage.setItem(SEEN_VERSION_KEY, APP_VERSION);
    } catch (_) { }
  };

  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [enhancedUrl, setEnhancedUrl] = useState<string | null>(null);
  const [currentFileName, setCurrentFileName] = useState<string>('');
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [selectedModelId, setSelectedModelId] = useState<string>('ultrasharp-4x');
  const [scaleFactor, setScaleFactor] = useState<number>(4);

  const [expandSettings, setExpandSettings] = useState<ExpandSettings>({
    topPercent: 0,
    bottomPercent: 0,
    leftPercent: 20,
    rightPercent: 20,
    aspectPreset: 'custom',
    featherPx: 32,
    model: 'lama-fourier',
  });

  const [tasks, setTasks] = useState<ProcessTask[]>([]);
  const [activeTaskId, setActiveTaskId] = useState<string | undefined>();

  // Unified batch state inside Upscale / Expand tab
  const [batchItems, setBatchItems] = useState<BatchItem[]>([]);
  const [isBatchRunning, setIsBatchRunning] = useState<boolean>(false);
  const [inspectingBatchId, setInspectingBatchId] = useState<string | null>(null);
  const batchStopRef = React.useRef<boolean>(false);
  const activeTaskBatchMapRef = React.useRef<Record<string, string>>({});
  const [isDraggingFiles, setIsDraggingFiles] = useState<boolean>(false);
  const dragDepthRef = React.useRef<number>(0);

  const handleImagesSelected = (files: Array<{ url: string; name: string }>) => {
    if (files.length === 0) return;

    // If user already has items in queue or dropped multiple files, add to unified batch queue
    if (files.length > 1 || batchItems.length > 0) {
      const existingAsBatch: BatchItem[] =
        batchItems.length === 0 && imageUrl
          ? [
            {
              id: `batch-existing-${Date.now()}`,
              filename: currentFileName || 'source.png',
              sourceUrl: imageUrl,
              resultUrl: enhancedUrl || undefined,
              status: enhancedUrl ? 'completed' : 'queued',
            },
          ]
          : [];

      const newItems: BatchItem[] = files.map((f, idx) => ({
        id: `batch-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
        filename: f.name,
        sourceUrl: f.url,
        status: 'queued',
      }));

      setBatchItems((prev) => [...prev, ...existingAsBatch, ...newItems]);
      setInspectingBatchId(null);
      return;
    }

    // Single image mode
    setImageUrl(files[0].url);
    setEnhancedUrl(null);
    setCurrentFileName(files[0].name);
  };

  const applyDroppedImages = React.useCallback(
    (images: Array<{ url: string; name: string }>, skippedCount: number) => {
      if (isProcessing || isBatchRunning) {
        pushNotification(
          'info',
          'Processing in Progress',
          'Wait for the current enhancement to finish before dropping new images.'
        );
        return;
      }

      if (images.length === 0) {
        if (skippedCount > 0) {
          pushNotification(
            'error',
            'Unsupported File',
            'Drop PNG, JPG, WebP, BMP, GIF, TIFF, or AVIF image files.'
          );
        }
        return;
      }

      if (activeMode === 'specs' || activeMode === 'history') {
        setActiveMode('upscale');
      }

      handleImagesSelected(images);

      if (skippedCount > 0) {
        pushNotification(
          'info',
          'Some Files Skipped',
          `Loaded ${images.length} image(s); skipped ${skippedCount} non-image item(s).`
        );
      }
    },
    [activeMode, handleImagesSelected, isBatchRunning, isProcessing, pushNotification]
  );

  const dropHandlerRef = React.useRef(applyDroppedImages);
  dropHandlerRef.current = applyDroppedImages;

  React.useEffect(() => {
    const hasFiles = (dt: DataTransfer | null) =>
      Boolean(dt && Array.from(dt.types).includes('Files'));

    const onWindowDragEnter = (e: DragEvent) => {
      if (!hasFiles(e.dataTransfer)) return;
      e.preventDefault();
      dragDepthRef.current += 1;
      setIsDraggingFiles(true);
    };

    const onWindowDragOver = (e: DragEvent) => {
      if (!hasFiles(e.dataTransfer)) return;
      e.preventDefault();
      if (e.dataTransfer) {
        e.dataTransfer.dropEffect = 'copy';
      }
    };

    const onWindowDragLeave = (e: DragEvent) => {
      if (!hasFiles(e.dataTransfer)) return;
      e.preventDefault();
      dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
      if (
        dragDepthRef.current === 0 ||
        e.relatedTarget === null ||
        e.clientX <= 0 ||
        e.clientY <= 0 ||
        e.clientX >= window.innerWidth ||
        e.clientY >= window.innerHeight
      ) {
        dragDepthRef.current = 0;
        setIsDraggingFiles(false);
      }
    };

    const onWindowDrop = async (e: DragEvent) => {
      if (!hasFiles(e.dataTransfer)) return;
      e.preventDefault();
      dragDepthRef.current = 0;
      setIsDraggingFiles(false);
      const { images, skippedCount } = await readImageFiles(e.dataTransfer?.files || null);
      dropHandlerRef.current(images, skippedCount);
    };

    window.addEventListener('dragenter', onWindowDragEnter);
    window.addEventListener('dragover', onWindowDragOver);
    window.addEventListener('dragleave', onWindowDragLeave);
    window.addEventListener('drop', onWindowDrop);

    let unlistenTauri: (() => void) | undefined;
    let cancelled = false;

    if (isTauriRuntime()) {
      getCurrentWebview()
        .onDragDropEvent(async (event) => {
          if (event.payload.type === 'enter' || event.payload.type === 'over') {
            setIsDraggingFiles(true);
          } else if (event.payload.type === 'leave') {
            setIsDraggingFiles(false);
          } else if (event.payload.type === 'drop') {
            setIsDraggingFiles(false);
            try {
              const { images, skippedCount } = await readDroppedImages(event.payload.paths);
              dropHandlerRef.current(images, skippedCount);
            } catch (err) {
              pushNotification(
                'error',
                'Drop Failed',
                err instanceof Error ? err.message : 'Unable to read dropped image files.'
              );
            }
          }
        })
        .then((unlisten) => {
          if (cancelled) {
            unlisten();
          } else {
            unlistenTauri = unlisten;
          }
        })
        .catch(() => { });
    }

    return () => {
      cancelled = true;
      window.removeEventListener('dragenter', onWindowDragEnter);
      window.removeEventListener('dragover', onWindowDragOver);
      window.removeEventListener('dragleave', onWindowDragLeave);
      window.removeEventListener('drop', onWindowDrop);
      if (unlistenTauri) unlistenTauri();
    };
  }, [pushNotification]);

  const handleReset = () => {
    setImageUrl(null);
    setEnhancedUrl(null);
    setCurrentFileName('');
    setIsProcessing(false);
    setBatchItems([]);
    setInspectingBatchId(null);
  };

  const handlePickSaveDirectory = async () => {
    try {
      const chosen = await pickSaveDirectory(saveDirectory || defaultSaveDirectory);
      if (chosen) {
        setSaveDirectory(chosen);
        localStorage.setItem(SAVE_DIR_KEY, chosen);
        pushNotification('info', 'Save Location Updated', chosen);
      }
    } catch (err) {
      pushNotification('error', 'Folder Picker Failed', err instanceof Error ? err.message : 'Unable to select folder');
    }
  };

  const handleResetSaveDirectory = () => {
    setSaveDirectory(null);
    localStorage.removeItem(SAVE_DIR_KEY);
    pushNotification('info', 'Save Location Reset', 'App will ask where to save each export.');
  };

  const handleExport = async () => {
    if (!enhancedUrl) return;
    const baseName = (currentFileName || 'ivini-output').replace(/\.[^.]+$/, '');
    const fileName = `${baseName}_${activeMode === 'expand' ? 'expanded' : `${scaleFactor}x`}.png`;
    try {
      const saved = await exportImage(enhancedUrl, fileName, saveDirectory);
      if (saved) {
        pushNotification('success', 'Image Saved', saved);
      } else {
        pushNotification('info', 'Save Cancelled', 'Image was not saved.');
      }
    } catch (err) {
      pushNotification('error', 'Save Failed', err instanceof Error ? err.message : 'Could not write image file.');
    }
  };

  // Keep single-canvas preview synced whenever an item in the bulk queue is being inspected
  React.useEffect(() => {
    if (!inspectingBatchId) return;
    const item = batchItems.find((x) => x.id === inspectingBatchId);
    if (!item) {
      setInspectingBatchId(null);
      return;
    }
    setImageUrl(item.sourceUrl);
    setEnhancedUrl(item.resultUrl || null);
    setCurrentFileName(item.filename);
  }, [batchItems, inspectingBatchId]);

  const executeEnhancement = async () => {
    if (batchItems.length > 1 && !inspectingBatchId) {
      await handleStartBatch();
      return;
    }
    if (!imageUrl || isProcessing || isBatchRunning) return;

    const targetBatchId = inspectingBatchId;
    setIsProcessing(true);
    const selectedModel = availableUpscaleModels.find((m) => m.id === selectedModelId) || availableUpscaleModels[0];
    const taskId = `task-${Date.now()}`;
    if (targetBatchId) {
      activeTaskBatchMapRef.current[taskId] = targetBatchId;
      setBatchItems((prev) =>
        prev.map((x) =>
          x.id === targetBatchId
            ? { ...x, status: 'processing', progress: 0, stage: 'Starting...', error: undefined }
            : x
        )
      );
    }
    setActiveTaskId(taskId);

    const newTask: ProcessTask = {
      id: taskId,
      mode: activeMode === 'expand' ? 'expand' : 'upscale',
      filename: currentFileName || 'source_image.png',
      sourceUrl: imageUrl,
      progress: 0,
      stage: 'Starting...',
      status: 'processing',
      elapsedSec: 0,
      modelUsed: activeMode === 'expand' ? 'Reflect-Pad + Feather Expand' : selectedModel.name,
      gpuUsed: specs.gpus[0]?.name || 'Local GPU',
    };

    setTasks((prev) => [newTask, ...prev]);

    // Real progress arrives via Tauri 'process-progress' events; only use asymptotic fallback in browser dev mode.
    const progressTimer = !isTauriRuntime()
      ? setInterval(() => {
        setTasks((prev) =>
          prev.map((t) =>
            t.id === taskId && t.status === 'processing' && t.progress < 90
              ? { ...t, progress: t.progress + Math.max(1, Math.round((92 - t.progress) / 6)) }
              : t
          )
        );
      }, 500)
      : null;

    try {
      const data =
        activeMode === 'expand'
          ? await processExpand({
            imageDataUrl: imageUrl,
            topPercent: expandSettings.topPercent,
            bottomPercent: expandSettings.bottomPercent,
            leftPercent: expandSettings.leftPercent,
            rightPercent: expandSettings.rightPercent,
            featherPx: expandSettings.featherPx,
            taskId,
          })
          : await processUpscale({
            imageDataUrl: imageUrl,
            modelId: selectedModel.id,
            scale: scaleFactor,
            taskId,
          });
      if (progressTimer) clearInterval(progressTimer);
      setEnhancedUrl(data.resultDataUrl);
      setIsProcessing(false);

      if (targetBatchId) {
        delete activeTaskBatchMapRef.current[taskId];
        setBatchItems((prev) =>
          prev.map((x) =>
            x.id === targetBatchId
              ? {
                ...x,
                status: 'completed',
                progress: 100,
                stage: 'Completed',
                resultUrl: data.resultDataUrl,
                elapsedSec: data.elapsedSec,
                originalDimensions: data.originalDimensions,
                targetDimensions: data.targetDimensions,
              }
              : x
          )
        );
      }

      setTasks((prev) =>
        prev.map((t) =>
          t.id === taskId
            ? {
              ...t,
              progress: 100,
              status: 'completed',
              elapsedSec: data.elapsedSec,
              resultUrl: data.resultDataUrl,
              originalDimensions: data.originalDimensions,
              targetDimensions: data.targetDimensions,
            }
            : t
        )
      );
    } catch (err) {
      if (progressTimer) clearInterval(progressTimer);
      setIsProcessing(false);
      console.error('Enhancement failed:', err);
      const errMsg = err instanceof Error ? err.message : 'Enhancement failed.';
      if (targetBatchId) {
        delete activeTaskBatchMapRef.current[taskId];
        setBatchItems((prev) =>
          prev.map((x) => (x.id === targetBatchId ? { ...x, status: 'error', error: errMsg } : x))
        );
      }
      setTasks((prev) =>
        prev.map((t) => (t.id === taskId ? { ...t, status: 'error' } : t))
      );
      pushNotification('error', 'Processing Failed', errMsg);
    }
  };

  const handleStartBatch = async () => {
    if (isBatchRunning) return;
    const targets = batchItems.filter((i) => i.status === 'queued' || i.status === 'error');
    if (targets.length === 0) return;

    batchStopRef.current = false;
    setIsBatchRunning(true);
    const modeForBatch: 'upscale' | 'expand' = activeMode === 'expand' ? 'expand' : 'upscale';
    const selectedModel = availableUpscaleModels.find((m) => m.id === selectedModelId) || availableUpscaleModels[0];

    for (const item of targets) {
      if (batchStopRef.current) break;

      const batchTaskId = `task-${Date.now()}-${item.id}`;
      activeTaskBatchMapRef.current[batchTaskId] = item.id;
      setActiveTaskId(batchTaskId);

      const liveTask: ProcessTask = {
        id: batchTaskId,
        mode: modeForBatch,
        filename: item.filename,
        sourceUrl: item.sourceUrl,
        progress: 0,
        stage: 'Starting...',
        status: 'processing',
        elapsedSec: 0,
        modelUsed: modeForBatch === 'expand' ? 'Reflect-Pad + Feather Expand' : selectedModel.name,
        gpuUsed: specs.gpus[0]?.name || 'Local GPU',
      };
      setTasks((prev) => [liveTask, ...prev]);

      setBatchItems((prev) =>
        prev.map((x) => (x.id === item.id ? { ...x, status: 'processing', progress: 0, stage: 'Starting...', error: undefined } : x))
      );

      try {
        const data =
          modeForBatch === 'expand'
            ? await processExpand({
              imageDataUrl: item.sourceUrl,
              topPercent: expandSettings.topPercent,
              bottomPercent: expandSettings.bottomPercent,
              leftPercent: expandSettings.leftPercent,
              rightPercent: expandSettings.rightPercent,
              featherPx: expandSettings.featherPx,
              taskId: batchTaskId,
            })
            : await processUpscale({
              imageDataUrl: item.sourceUrl,
              modelId: selectedModel.id,
              scale: scaleFactor,
              taskId: batchTaskId,
            });

        delete activeTaskBatchMapRef.current[batchTaskId];

        setBatchItems((prev) =>
          prev.map((x) =>
            x.id === item.id
              ? {
                ...x,
                status: 'completed',
                progress: 100,
                stage: 'Completed',
                resultUrl: data.resultDataUrl,
                elapsedSec: data.elapsedSec,
                originalDimensions: data.originalDimensions,
                targetDimensions: data.targetDimensions,
              }
              : x
          )
        );

        setTasks((prev) =>
          prev.map((t) =>
            t.id === batchTaskId
              ? {
                ...t,
                progress: 100,
                stage: 'Completed',
                status: 'completed',
                elapsedSec: data.elapsedSec,
                resultUrl: data.resultDataUrl,
                originalDimensions: data.originalDimensions,
                targetDimensions: data.targetDimensions,
              }
              : t
          )
        );
      } catch (err) {
        delete activeTaskBatchMapRef.current[batchTaskId];
        const msg = err instanceof Error ? err.message : 'Failed';
        setBatchItems((prev) =>
          prev.map((x) => (x.id === item.id ? { ...x, status: 'error', error: msg } : x))
        );
        setTasks((prev) =>
          prev.map((t) => (t.id === batchTaskId ? { ...t, status: 'error' } : t))
        );
      }
    }

    setIsBatchRunning(false);
    pushNotification('info', 'Batch Complete', 'Queue finished processing. Click Save All to export.');
  };

  const getBatchOutputName = (item: BatchItem) => {
    const base = item.filename.replace(/\.[^.]+$/, '');
    return `${base}_${activeMode === 'expand' ? 'expanded' : `${scaleFactor}x`}.png`;
  };

  const handleSaveBatchItem = async (item: BatchItem) => {
    if (!item.resultUrl) return;
    try {
      const saved = await exportImage(item.resultUrl, getBatchOutputName(item), saveDirectory);
      if (saved) {
        pushNotification('success', 'Image Saved', saved);
      } else {
        pushNotification('info', 'Save Cancelled', 'Image was not saved.');
      }
    } catch (err) {
      pushNotification('error', 'Save Failed', err instanceof Error ? err.message : 'Failed to save image.');
    }
  };

  const handleSaveAllBatch = async () => {
    const completed = batchItems.filter((i) => i.status === 'completed' && i.resultUrl);
    if (completed.length === 0) return;
    try {
      const savedDir = await exportBatchImages(
        completed.map((item) => ({
          imageDataUrl: item.resultUrl!,
          filename: getBatchOutputName(item),
        })),
        saveDirectory
      );
      if (savedDir) {
        pushNotification('success', `Saved ${completed.length} Images`, savedDir);
      } else {
        pushNotification('info', 'Batch Save Cancelled', 'No images were saved.');
      }
    } catch (err) {
      pushNotification('error', 'Batch Save Failed', err instanceof Error ? err.message : 'Could not save batch.');
    }
  };

  const handleInspectBatchItem = (item: BatchItem | null) => {
    if (!item) {
      setInspectingBatchId(null);
      return;
    }
    setInspectingBatchId(item.id);
    setImageUrl(item.sourceUrl);
    setEnhancedUrl(item.resultUrl || null);
    setCurrentFileName(item.filename);
  };

  const handleRemoveBatchItem = (id: string) => {
    setBatchItems((prev) => {
      const next = prev.filter((x) => x.id !== id);
      if (next.length === 1) {
        const remaining = next[0];
        setInspectingBatchId(null);
        setImageUrl(remaining.sourceUrl);
        setEnhancedUrl(remaining.resultUrl || null);
        setCurrentFileName(remaining.filename);
        return [];
      }
      if (next.length === 0) {
        setInspectingBatchId(null);
        setImageUrl(null);
        setEnhancedUrl(null);
        setCurrentFileName('');
      } else if (inspectingBatchId === id) {
        const removedIdx = prev.findIndex((x) => x.id === id);
        const fallback = next[Math.min(removedIdx, next.length - 1)];
        setInspectingBatchId(fallback ? fallback.id : null);
      }
      return next;
    });
  };

  const inspectedBatchItem = inspectingBatchId
    ? batchItems.find((x) => x.id === inspectingBatchId) || null
    : null;

  const handleSelectTask = (task: ProcessTask) => {
    setActiveTaskId(task.id);
    if (task.sourceUrl) {
      setBatchItems([]);
      setInspectingBatchId(null);
      setImageUrl(task.sourceUrl);
      setEnhancedUrl(task.resultUrl || null);
      setCurrentFileName(task.filename);
    }
  };

  if (isCheckingGate && isTauriRuntime()) {
    return (
      <div className="flex h-screen w-screen items-center justify-center bg-[#eef0f4] p-8">
        <div className="max-w-md w-full p-8 rounded-3xl glass-panel shadow-elevated text-center border border-black/10">
          <Loader2 className="w-8 h-8 animate-spin mx-auto mb-4 text-neutral-900" />
          <h2 className="text-lg font-bold text-neutral-900">Verifying IVINI Studio</h2>
          <p className="text-xs text-neutral-500 mt-1.5">
            Checking release signature &amp; security key with ivini.tharuux.lk...
          </p>
        </div>
      </div>
    );
  }

  if (gateStatus && !gateStatus.allowed) {
    return (
      <div className="flex h-screen w-screen items-center justify-center bg-[#eef0f4] p-8">
        <div className="max-w-lg w-full p-8 rounded-3xl bg-white shadow-2xl border border-black/10">
          <div className="w-12 h-12 rounded-2xl bg-red-50 text-red-600 flex items-center justify-center mb-5 border border-red-100">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <span className="inline-block px-2.5 py-1 rounded-full bg-neutral-100 text-[10px] font-mono font-bold uppercase tracking-wider text-neutral-600 mb-3">
            Version v{gateStatus.currentVersion} • {gateStatus.reason.replace(/_/g, ' ')}
          </span>
          <h2 className="text-2xl font-bold tracking-tight text-neutral-900">
            Update or Verification Required
          </h2>
          <p className="text-sm text-neutral-600 mt-2 leading-relaxed">
            {gateStatus.message}
          </p>
          <div className="mt-5 p-3.5 rounded-2xl bg-neutral-50 border border-black/[0.06] text-xs space-y-1.5 font-mono text-neutral-700">
            <div className="flex justify-between">
              <span className="text-neutral-400">Installed Version</span>
              <span>v{gateStatus.currentVersion}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-neutral-400">Latest Version</span>
              <span className="text-emerald-700 font-bold">v{gateStatus.latestVersion}</span>
            </div>
          </div>

          <div className="mt-6 flex items-center gap-3">
            <button
              type="button"
              onClick={() => openExternalUrl(gateStatus.downloadUrl).catch(() => { })}
              className="flex-1 flex items-center justify-center gap-2 px-5 py-3 rounded-full text-xs font-bold bg-black text-white hover:bg-neutral-800 shadow-pill transition-all"
            >
              <span>Download Latest Version</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={runGateCheck}
              className="flex items-center justify-center gap-1.5 px-4 py-3 rounded-full text-xs font-semibold bg-neutral-100 hover:bg-neutral-200 text-neutral-800 transition-all"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Retry
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-[#eef0f4] ambient-glow relative">
      {/* Sleek Floating Sidebar */}
      <Sidebar
        activeMode={activeMode}
        onSelectMode={setActiveMode}
        onOpenGuide={() => setShowGuide(true)}
        systemName={specs.gpus[0]?.name || 'Detecting GPU...'}
        vulkanVersion={specs.gpus[0]?.vulkanVersion || '1.3+'}
        vramMb={specs.gpus[0]?.vramMb || 0}
        recommendedTier={specs.recommendedTier}
      />

      {/* Main Studio Viewport */}
      <main className="flex-1 h-screen flex flex-col overflow-hidden">
        <Header
          activeMode={activeMode}
          isProcessing={isProcessing || isBatchRunning}
          onStartProcess={executeEnhancement}
          onReset={handleReset}
          onExport={handleExport}
          hasImage={Boolean(imageUrl) || batchItems.length > 0}
          hasEnhanced={Boolean(enhancedUrl) && (batchItems.length <= 1 || Boolean(inspectingBatchId))}
        />

        <AnimatePresence mode="wait">
          {activeMode === 'specs' ? (
            <motion.div
              key="specs"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.2 }}
              className="flex-1 px-8 pb-6 overflow-hidden"
            >
              <HardwareAdvisor specs={specs} />
            </motion.div>
          ) : activeMode === 'history' ? (
            <motion.div
              key="history"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.2 }}
              className="flex-1 px-8 pb-6 overflow-y-auto"
            >
              <div className="p-6 rounded-3xl glass-panel shadow-elevated">
                <h3 className="text-base font-bold text-neutral-900 mb-4">Export History & Processed Cache</h3>
                {tasks.length === 0 ? (
                  <p className="text-xs text-neutral-400">No export records yet. Process an image in the studio first.</p>
                ) : (
                  <div className="grid grid-cols-4 gap-4">
                    {tasks.map((t) => (
                      <div
                        key={t.id}
                        onClick={() => {
                          handleSelectTask(t);
                          setActiveMode('upscale');
                        }}
                        className="p-3 rounded-2xl bg-white border border-black/[0.04] cursor-pointer hover:shadow-md transition-all"
                      >
                        <div className="h-32 rounded-xl bg-neutral-900 overflow-hidden mb-2">
                          <img src={t.sourceUrl} alt={t.filename} className="w-full h-full object-cover" />
                        </div>
                        <p className="text-xs font-semibold text-neutral-800 truncate">{t.filename}</p>
                        <p className="text-[10px] text-neutral-400">{t.modelUsed} • {t.elapsedSec}s</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </motion.div>
          ) : (
            <motion.div
              key="studio"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="flex-1 flex overflow-hidden"
            >
              <StudioWorkspace
                activeMode={activeMode}
                imageUrl={imageUrl}
                enhancedUrl={enhancedUrl}
                isProcessing={isProcessing || inspectedBatchItem?.status === 'processing'}
                models={availableUpscaleModels}
                selectedModelId={selectedModelId}
                onSelectModel={setSelectedModelId}
                scaleFactor={scaleFactor}
                onSelectScale={setScaleFactor}
                expandSettings={expandSettings}
                onChangeExpandSettings={setExpandSettings}
                onImagesSelected={handleImagesSelected}
                tasks={tasks}
                onSelectTask={handleSelectTask}
                activeTaskId={activeTaskId}
                gpuName={specs.gpus[0]?.name || 'GPU'}
                vulkanVersion={specs.gpus[0]?.vulkanVersion || '1.x'}
                vramUsage={vramUsage}
                batchItems={batchItems}
                isBatchRunning={isBatchRunning}
                onRemoveBatchItem={handleRemoveBatchItem}
                onClearBatch={handleReset}
                onStartBatch={handleStartBatch}
                onStopBatch={() => {
                  batchStopRef.current = true;
                }}
                onSaveBatchItem={handleSaveBatchItem}
                onSaveAllBatch={handleSaveAllBatch}
                inspectingBatchId={inspectingBatchId}
                onInspectBatchItem={handleInspectBatchItem}
                saveDirectory={saveDirectory}
                defaultSaveDirectory={defaultSaveDirectory}
                onPickSaveDirectory={handlePickSaveDirectory}
                onResetSaveDirectory={handleResetSaveDirectory}
                isExternalDragging={isDraggingFiles}
                onNotify={pushNotification}
              />
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      {/* Floating Save & Status Notifications */}
      <div className="fixed bottom-5 right-6 z-50 flex flex-col gap-2 max-w-sm pointer-events-none">
        <AnimatePresence>
          {notifications.map((n) => (
            <motion.div
              key={n.id}
              initial={{ opacity: 0, y: 12, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.96 }}
              transition={{ duration: 0.2 }}
              className="pointer-events-auto flex items-start gap-3 p-3.5 rounded-2xl bg-neutral-900/95 backdrop-blur-md text-white shadow-2xl border border-white/10"
            >
              {n.type === 'success' && <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />}
              {n.type === 'error' && <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />}
              {n.type === 'info' && <Info className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />}
              <div className="flex-1 min-w-0">
                <p className="text-xs font-bold text-white">{n.title}</p>
                <p className="text-[11px] text-neutral-300 break-all mt-0.5">{n.message}</p>
              </div>
              <button
                onClick={() => setNotifications((prev) => prev.filter((x) => x.id !== n.id))}
                className="text-neutral-400 hover:text-white"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>

      {/* Global Drop Overlay when dragging onto non-Studio tabs */}
      {isDraggingFiles && (activeMode === 'specs' || activeMode === 'history') && (
        <div className="fixed inset-0 z-50 bg-black/45 backdrop-blur-sm flex items-center justify-center p-8 pointer-events-none">
          <div className="w-full max-w-lg rounded-3xl bg-white/95 border-2 border-dashed border-black p-10 text-center shadow-2xl">
            <div className="w-14 h-14 rounded-full bg-black text-white flex items-center justify-center mx-auto mb-4">
              <UploadCloud className="w-6 h-6" />
            </div>
            <h3 className="text-lg font-bold text-neutral-900">Drop image(s) to Upscale</h3>
            <p className="text-xs text-neutral-500 mt-1">
              Release to open in Upscale Studio (multiple images enter Bulk Queue).
            </p>
          </div>
        </div>
      )}

      {/* First Install / Update Quick Start Modal */}
      <OnboardingModal isOpen={showGuide} onClose={handleCloseGuide} />
    </div>
  );
};

export default App;
