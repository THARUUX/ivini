import React from 'react';
import { ProcessTask } from '../types';
import { Activity, Check, Clock, AlertCircle } from 'lucide-react';

interface ProcessQueueProps {
  tasks: ProcessTask[];
  onSelectTask: (task: ProcessTask) => void;
  activeTaskId?: string;
  vramUsage?: { usedMb: number; totalMb: number } | null;
  gpuName?: string;
}

export const ProcessQueue: React.FC<ProcessQueueProps> = ({
  tasks,
  onSelectTask,
  activeTaskId,
  vramUsage,
  gpuName,
}) => {
  return (
    <div className="w-full h-full p-4 rounded-3xl glass-card-dark text-white flex flex-col justify-between shadow-2xl relative overflow-hidden select-none">
      {/* Glossy wave background accent matching the reference image's dark card */}
      <div className="absolute -right-16 -top-16 w-48 h-48 rounded-full bg-neutral-800 blur-2xl opacity-30 pointer-events-none" />

      {/* Top Header */}
      <div className="relative z-10 flex items-center justify-between pb-3 border-b border-white/10">
        <div>
          <span className="text-[10px] font-bold text-neutral-400 uppercase tracking-widest block">Telemetry</span>
          <h4 className="text-sm font-bold text-white tracking-tight">Active Engine Pipeline</h4>
        </div>
        <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/10 text-emerald-400 text-[11px] font-mono">
          <Activity className="w-3 h-3 animate-pulse" />
          <span>GPU Ready</span>
        </div>
      </div>

      {/* Task List / Live Log */}
      <div className="relative z-10 flex-1 my-3 overflow-y-auto space-y-2 pr-1">
        {tasks.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center p-4 text-neutral-500">
            <Clock className="w-6 h-6 mb-2 opacity-40" />
            <p className="text-xs">No active process</p>
            <span className="text-[10px] text-neutral-600">Select an image to enhance</span>
          </div>
        ) : (
          tasks.map((task) => {
            const isSelected = task.id === activeTaskId;
            return (
              <div
                key={task.id}
                onClick={() => onSelectTask(task)}
                className={`p-3 rounded-2xl cursor-pointer transition-all border ${isSelected
                    ? 'bg-white/10 border-white/20'
                    : 'bg-white/5 border-white/5 hover:bg-white/[0.08]'
                  }`}
              >
                <div className="flex items-center justify-between mb-1">
                  <span className="text-xs font-semibold text-white truncate max-w-[140px]">
                    {task.filename}
                  </span>
                  <span className="text-[10px] font-mono text-neutral-400">
                    {task.status === 'processing' && `${task.progress}%`}
                    {task.status === 'completed' && `${task.elapsedSec}s`}
                  </span>
                </div>

                {/* Progress bar */}
                {task.status === 'processing' && (
                  <div className="w-full bg-white/10 h-1 rounded-full overflow-hidden my-1.5">
                    <div
                      className="bg-white h-full transition-all duration-200"
                      style={{ width: `${task.progress}%` }}
                    />
                  </div>
                )}

                <div className="flex items-center justify-between text-[10px] text-neutral-400 mt-1">
                  <span className="truncate">
                    {task.modelUsed}
                    {task.targetDimensions && task.targetDimensions.width > 0
                      ? ` • ${task.targetDimensions.width}×${task.targetDimensions.height}`
                      : ''}
                  </span>
                  {task.status === 'completed' && (
                    <span className="flex items-center gap-1 text-emerald-400">
                      <Check className="w-3 h-3" /> Done
                    </span>
                  )}
                  {task.status === 'processing' && (
                    <span className="text-amber-400 animate-pulse">
                      {task.stage || 'Processing...'}
                    </span>
                  )}
                  {task.status === 'error' && (
                    <span className="flex items-center gap-1 text-red-400">
                      <AlertCircle className="w-3 h-3" /> Failed
                    </span>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Bottom Live Hardware Monitor */}
      <div className="relative z-10 pt-3 border-t border-white/10">
        <div className="flex items-center justify-between text-[11px] mb-2 text-neutral-400">
          <span>GPU VRAM {vramUsage ? 'Live Usage' : 'Allotted'}</span>
          <span className="font-mono text-white">
            {vramUsage
              ? `${vramUsage.usedMb} MB / ${vramUsage.totalMb} MB`
              : 'Polling…'}
          </span>
        </div>
        <div className="w-full bg-white/10 h-1.5 rounded-full overflow-hidden">
          <div
            className="bg-emerald-400 h-full transition-all duration-700"
            style={{
              width: vramUsage
                ? `${Math.min(100, Math.round((vramUsage.usedMb / vramUsage.totalMb) * 100))}%`
                : '0%',
            }}
          />
        </div>
        <div className="flex items-center justify-between text-[10px] text-neutral-500 mt-2">
          <span>{gpuName ?? 'GPU'}</span>
          <span>Tiling: 200×200 blocks</span>
        </div>
      </div>
    </div>
  );
};
