import React from 'react';
import { Scaling, Maximize2, Cpu, History, HelpCircle } from 'lucide-react';
import { ToolMode } from '../types';
import { APP_VERSION } from '../services/systemSpecs';
import iviniLogo from '../assets/ivini-logo.png';

interface SidebarProps {
  activeMode: ToolMode;
  onSelectMode: (mode: ToolMode) => void;
  onOpenGuide: () => void;
  systemName: string;
  vulkanVersion: string;
  vramMb: number;
  recommendedTier?: 'tier-1' | 'tier-2' | 'tier-3';
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeMode,
  onSelectMode,
  onOpenGuide,
  systemName,
  vulkanVersion: _vulkanVersion,
  vramMb,
  recommendedTier = 'tier-1',
}) => {
  const navItems = [
    { id: 'upscale' as ToolMode, label: 'Upscale', icon: Scaling },
    { id: 'expand' as ToolMode, label: 'Expand AI', icon: Maximize2 },
    { id: 'specs' as ToolMode, label: 'Hardware', icon: Cpu },
    { id: 'history' as ToolMode, label: 'Exports', icon: History },
  ];

  return (
    <aside className="w-64 h-[calc(100vh-2rem)] my-4 ml-4 flex flex-col justify-between p-4 rounded-3xl glass-panel shadow-elevated select-none">
      {/* Brand Header */}
      <div>
        <div className="px-3 py-3 mb-6">
          <img src={iviniLogo} alt="IVINI" className="h-6 w-auto object-contain" />
        </div>

        {/* Navigation Items (Capsule Pill Design) */}
        <nav className="space-y-1.5">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeMode === item.id;
            return (
              <button
                key={item.id}
                onClick={() => onSelectMode(item.id)}
                className={`w-full flex items-center gap-3 px-4 py-3 rounded-full text-sm font-medium transition-all duration-200 ${isActive
                    ? 'bg-black text-white shadow-pill font-semibold'
                    : 'text-neutral-500 hover:text-neutral-900 hover:bg-neutral-100/70'
                  }`}
              >
                <Icon className={`w-4 h-4 ${isActive ? 'text-white' : 'text-neutral-400'}`} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* System Hardware Status Pill (Matching reference bottom card) */}
      <div className="space-y-3">
        <div
          onClick={() => onSelectMode('specs')}
          className="cursor-pointer p-3 rounded-2xl bg-neutral-100/80 hover:bg-neutral-100 transition-colors border border-black/[0.04]"
        >
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-[10px] font-bold text-neutral-400 uppercase tracking-wider">Target GPU</span>
            <span className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-600">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
              GPU Ready
            </span>
          </div>
          <p className="text-xs font-semibold text-neutral-800 truncate">{systemName}</p>
          <div className="mt-2 w-full bg-neutral-200 h-1 rounded-full overflow-hidden">
            <div className="bg-black h-full w-[25%]" />
          </div>
          <div className="flex justify-between items-center mt-1 text-[10px] text-neutral-400">
            <span>{vramMb > 0 ? `${(vramMb / 1024).toFixed(1)} GB VRAM` : 'Probing VRAM...'}</span>
            <span>{recommendedTier.toUpperCase()}</span>
          </div>
        </div>

        <button
          onClick={onOpenGuide}
          className="w-full flex items-center justify-between px-4 py-2.5 rounded-full text-xs font-medium text-neutral-600 hover:text-neutral-900 hover:bg-neutral-100/70 transition-colors"
        >
          <span className="flex items-center gap-2">
            <HelpCircle className="w-3.5 h-3.5" />
            How to Use
          </span>
          <span className="text-[10px] text-neutral-400 font-mono">v{APP_VERSION}</span>
        </button>
      </div>
    </aside>
  );
};
