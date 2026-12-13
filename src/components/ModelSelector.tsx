import React from 'react';
import { UpscaleModel } from '../types';
import { Scaling, Check } from 'lucide-react';

interface ModelSelectorProps {
  models: UpscaleModel[];
  selectedModelId: string;
  onSelectModel: (id: string) => void;
  scaleFactor: number;
  onSelectScale: (scale: number) => void;
}

export const ModelSelector: React.FC<ModelSelectorProps> = ({
  models,
  selectedModelId,
  onSelectModel,
  scaleFactor,
  onSelectScale,
}) => {
  return (
    <div className="space-y-4">
      {/* Scale Selection Pills */}
      <div>
        <label className="text-[11px] font-bold text-neutral-400 uppercase tracking-wider block mb-2">
          Target Scale Factor
        </label>
        <div className="grid grid-cols-3 gap-2 p-1 rounded-2xl bg-neutral-100/90 border border-black/[0.04]">
          {[2, 4, 8].map((factor) => (
            <button
              key={factor}
              onClick={() => onSelectScale(factor)}
              className={`py-2 rounded-xl text-xs font-bold transition-all ${
                scaleFactor === factor
                  ? 'bg-black text-white shadow-pill'
                  : 'text-neutral-500 hover:text-neutral-900'
              }`}
            >
              {factor}x {factor === 8 ? '(2-Pass)' : ''}
            </button>
          ))}
        </div>
      </div>

      {/* AI Model List (Minimal Pill Cards) */}
      <div>
        <label className="text-[11px] font-bold text-neutral-400 uppercase tracking-wider block mb-2">
          Neural Model Architecture
        </label>
        <div className="space-y-2 max-h-[220px] overflow-y-auto pr-1">
          {models.map((model) => {
            const isSelected = model.id === selectedModelId;
            return (
              <div
                key={model.id}
                onClick={() => onSelectModel(model.id)}
                className={`p-3 rounded-2xl cursor-pointer transition-all border ${
                  isSelected
                    ? 'bg-black text-white shadow-pill border-black'
                    : 'bg-white hover:bg-neutral-50 border-black/[0.05] text-neutral-800'
                }`}
              >
                <div className="flex items-center justify-between mb-1">
                  <div className="flex items-center gap-2">
                    <Scaling className={`w-3.5 h-3.5 ${isSelected ? 'text-white' : 'text-neutral-500'}`} />
                    <span className="text-xs font-bold tracking-tight">{model.name}</span>
                  </div>
                  {isSelected && <Check className="w-3.5 h-3.5 text-white" />}
                </div>
                <p className={`text-[11px] leading-tight ${isSelected ? 'text-neutral-300' : 'text-neutral-500'}`}>
                  {model.description}
                </p>
                <div className="mt-2 flex items-center justify-between text-[10px] font-mono">
                  <span className={isSelected ? 'text-neutral-400' : 'text-neutral-400'}>
                    VRAM: ~{model.vramRequiredMb} MB
                  </span>
                  <span className={isSelected ? 'text-emerald-400' : 'text-emerald-600'}>
                    GPU Ready
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
