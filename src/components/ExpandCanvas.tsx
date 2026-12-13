import React from 'react';
import { ExpandSettings } from '../types';
import { Cpu, MoveHorizontal, MoveVertical, Ratio } from 'lucide-react';

interface ExpandCanvasProps {
  imageUrl: string;
  settings: ExpandSettings;
  onChangeSettings: (settings: ExpandSettings) => void;
  isProcessing: boolean;
}

export const ExpandCanvas: React.FC<ExpandCanvasProps> = ({
  imageUrl,
  settings,
  onChangeSettings,
  isProcessing: _isProcessing,
}) => {
  const presets: Array<{ id: ExpandSettings['aspectPreset']; label: string }> = [
    { id: 'custom', label: 'Custom Drag' },
    { id: '1:1', label: '1:1 Square' },
    { id: '16:9', label: '16:9 Cinema' },
    { id: '4:3', label: '4:3 Standard' },
    { id: '9:16', label: '9:16 Story' },
  ];

  const applyPreset = (preset: ExpandSettings['aspectPreset']) => {
    let top = 0;
    let bottom = 0;
    let left = 0;
    let right = 0;

    switch (preset) {
      case '16:9':
        left = 25;
        right = 25;
        top = 0;
        bottom = 0;
        break;
      case '1:1':
        top = 15;
        bottom = 15;
        left = 0;
        right = 0;
        break;
      case '4:3':
        left = 15;
        right = 15;
        break;
      case '9:16':
        top = 35;
        bottom = 35;
        break;
      case 'custom':
      default:
        left = 20;
        right = 20;
        break;
    }

    onChangeSettings({
      ...settings,
      aspectPreset: preset,
      topPercent: top,
      bottomPercent: bottom,
      leftPercent: left,
      rightPercent: right,
    });
  };

  return (
    <div className="relative w-full h-full min-h-[340px] rounded-3xl overflow-hidden glass-panel border border-black/10 shadow-elevated flex flex-col items-center justify-between p-6">
      {/* Top Ratio Preset Pills */}
      <div className="w-full flex items-center justify-between z-10">
        <div className="flex items-center gap-1.5 p-1 rounded-full bg-neutral-100/80 border border-black/[0.04] shadow-sm">
          <Ratio className="w-3.5 h-3.5 ml-2 mr-1 text-neutral-400" />
          {presets.map((p) => (
            <button
              key={p.id}
              onClick={() => applyPreset(p.id)}
              className={`px-3 py-1 rounded-full text-xs font-semibold transition-all ${
                settings.aspectPreset === p.id
                  ? 'bg-black text-white shadow-pill'
                  : 'text-neutral-500 hover:text-neutral-900'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 text-xs font-semibold px-3 py-1.5 rounded-full bg-white shadow-sm border border-black/[0.05]">
          <Cpu className="w-3.5 h-3.5 text-neutral-800" />
          <span>LaMa Inpaint Engine</span>
        </div>
      </div>

      {/* Center Interactive Outpainting Canvas */}
      <div className="relative flex-1 w-full flex items-center justify-center p-8">
        <div className="relative flex items-center justify-center max-w-full max-h-[340px]">
          {/* Outward Expansion Guide Box */}
          <div
            className="absolute rounded-2xl border-2 border-dashed border-black/30 bg-black/[0.03] transition-all duration-300 pointer-events-none flex items-center justify-center"
            style={{
              top: `-${settings.topPercent}%`,
              bottom: `-${settings.bottomPercent}%`,
              left: `-${settings.leftPercent}%`,
              right: `-${settings.rightPercent}%`,
            }}
          >
            <span className="text-[11px] font-bold text-neutral-400 uppercase tracking-widest bg-white/80 px-2 py-0.5 rounded-full border border-black/[0.04]">
              Generative Fill Zone
            </span>
          </div>

          {/* Source Image */}
          <img
            src={imageUrl}
            alt="Source for expansion"
            className="relative z-10 max-h-[280px] w-auto object-contain rounded-xl shadow-lg border border-white"
          />

          {/* Interactive Drag Handles for Directional Uncropping */}
          <div className="absolute -top-4 z-20 flex items-center gap-2">
            <input
              type="range"
              min="0"
              max="100"
              value={settings.topPercent}
              onChange={(e) =>
                onChangeSettings({ ...settings, topPercent: Number(e.target.value), aspectPreset: 'custom' })
              }
              className="w-24 accent-black cursor-pointer h-1 bg-neutral-300 rounded-lg"
              title="Expand Top"
            />
          </div>

          <div className="absolute -bottom-4 z-20 flex items-center gap-2">
            <input
              type="range"
              min="0"
              max="100"
              value={settings.bottomPercent}
              onChange={(e) =>
                onChangeSettings({ ...settings, bottomPercent: Number(e.target.value), aspectPreset: 'custom' })
              }
              className="w-24 accent-black cursor-pointer h-1 bg-neutral-300 rounded-lg"
              title="Expand Bottom"
            />
          </div>

          <div className="absolute -left-6 z-20 flex items-center gap-2 -rotate-90">
            <input
              type="range"
              min="0"
              max="100"
              value={settings.leftPercent}
              onChange={(e) =>
                onChangeSettings({ ...settings, leftPercent: Number(e.target.value), aspectPreset: 'custom' })
              }
              className="w-24 accent-black cursor-pointer h-1 bg-neutral-300 rounded-lg"
              title="Expand Left"
            />
          </div>

          <div className="absolute -right-6 z-20 flex items-center gap-2 rotate-90">
            <input
              type="range"
              min="0"
              max="100"
              value={settings.rightPercent}
              onChange={(e) =>
                onChangeSettings({ ...settings, rightPercent: Number(e.target.value), aspectPreset: 'custom' })
              }
              className="w-24 accent-black cursor-pointer h-1 bg-neutral-300 rounded-lg"
              title="Expand Right"
            />
          </div>
        </div>
      </div>

      {/* Bottom Dimension Indicator & Sliders */}
      <div className="w-full flex items-center justify-between text-xs text-neutral-500 pt-2 border-t border-black/[0.04]">
        <div className="flex items-center gap-4">
          <span className="flex items-center gap-1 font-medium">
            <MoveHorizontal className="w-3.5 h-3.5" />
            Width Expansion: +{settings.leftPercent + settings.rightPercent}%
          </span>
          <span className="flex items-center gap-1 font-medium">
            <MoveVertical className="w-3.5 h-3.5" />
            Height Expansion: +{settings.topPercent + settings.bottomPercent}%
          </span>
        </div>

        <div className="font-mono text-neutral-800 font-semibold bg-neutral-100 px-3 py-1 rounded-full border border-black/[0.03]">
          Outpaint Mode: LaMa Neural Expansion
        </div>
      </div>
    </div>
  );
};
