import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, UploadCloud, SlidersHorizontal, ScanSearch, FolderCog, ArrowRight } from 'lucide-react';
import { APP_VERSION } from '../services/systemSpecs';
import iviniLogo from '../assets/ivini-logo.png';

interface OnboardingModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const steps = [
  {
    step: '01',
    title: 'Load 1 or Multiple Images',
    description:
      'Drop a single photo for instant studio editing, or select multiple images at once in the same Upscale / Expand tab to start a sequential bulk queue.',
    icon: UploadCloud,
  },
  {
    step: '02',
    title: 'Pick AI Model & Scale',
    description:
      'Choose UltraSharp 4x, Real-ESRGAN, Digital Art, Remacri, or LaMa Inpaint on the right panel and click Execute Enhancement or Run Batch.',
    icon: SlidersHorizontal,
  },
  {
    step: '03',
    title: 'Compare with Slider or 2.5× Lens',
    description:
      'Switch between the split Slider and the 2.5× magnifying Lens to inspect pixel-level details side by side.',
    icon: ScanSearch,
  },
  {
    step: '04',
    title: 'Custom Save Folder & Notifications',
    description:
      'Set your preferred Save Location in the right panel. Exported single PNGs or bulk batches save directly there with instant confirmation notifications.',
    icon: FolderCog,
  },
];

export const OnboardingModal: React.FC<OnboardingModalProps> = ({ isOpen, onClose }) => {
  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-6"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            transition={{ duration: 0.2 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl rounded-3xl bg-white shadow-2xl border border-black/10 overflow-hidden"
          >
            {/* Header */}
            <div className="bg-black text-white px-7 py-6 flex items-start justify-between">
              <div>
                <img
                  src={iviniLogo}
                  alt="IVINI"
                  className="h-5 w-auto object-contain invert mb-2.5"
                />
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/10 text-[10px] font-bold uppercase tracking-widest text-emerald-400 mb-2">
                  Studio v{APP_VERSION} • Quick Start
                </span>
                <h3 className="text-xl font-bold tracking-tight">How to Use IVINI Studio</h3>
                <p className="text-xs text-neutral-400 mt-1">
                  100% local AI upscaling &amp; canvas expansion
                </p>
              </div>
              <button
                onClick={onClose}
                className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center transition-colors"
                title="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Steps Grid */}
            <div className="p-7 grid grid-cols-2 gap-4 bg-[#f7f8fa]">
              {steps.map((s) => {
                const Icon = s.icon;
                return (
                  <div
                    key={s.step}
                    className="p-4 rounded-2xl bg-white border border-black/[0.05] shadow-sm flex flex-col gap-2"
                  >
                    <div className="flex items-center justify-between">
                      <div className="w-8 h-8 rounded-xl bg-black text-white flex items-center justify-center">
                        <Icon className="w-4 h-4" />
                      </div>
                      <span className="text-[11px] font-mono font-bold text-neutral-300">
                        STEP {s.step}
                      </span>
                    </div>
                    <h4 className="text-sm font-bold text-neutral-900 mt-1">{s.title}</h4>
                    <p className="text-xs text-neutral-500 leading-relaxed">{s.description}</p>
                  </div>
                );
              })}
            </div>

            {/* Footer */}
            <div className="px-7 py-4 bg-white border-t border-black/[0.05] flex items-center justify-between">
              <span className="text-[11px] text-neutral-400">
                You can reopen this guide anytime from the sidebar.
              </span>
              <button
                onClick={onClose}
                className="flex items-center gap-2 px-5 py-2.5 rounded-full text-xs font-bold bg-black text-white hover:bg-neutral-800 shadow-pill transition-all active:scale-95"
              >
                <span>Get Started</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
