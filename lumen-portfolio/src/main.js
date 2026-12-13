import Lenis from 'lenis';
import 'lenis/dist/lenis.css';

// Initialize Lenis smooth scrolling
const lenis = new Lenis({
  duration: 1.15,
  easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
  smoothWheel: true,
  wheelMultiplier: 1,
  touchMultiplier: 1.5,
});

function raf(time) {
  if (!document.hidden) {
    lenis.raf(time);
  }
  requestAnimationFrame(raf);
}
requestAnimationFrame(raf);

// Smooth anchor navigation via Lenis
document.querySelectorAll('a[href^="#"]').forEach((anchor) => {
  anchor.addEventListener('click', (e) => {
    const href = anchor.getAttribute('href');
    if (!href || href === '#') return;
    const target = document.querySelector(href);
    if (!target) return;
    e.preventDefault();
    const dropdown = document.getElementById('nav-dropdown');
    if (dropdown && !dropdown.classList.contains('hidden')) {
      dropdown.classList.add('hidden');
    }
    lenis.scrollTo(target, { offset: -20 });
  });
});

// Close nav dropdown when clicking outside
document.addEventListener('click', (e) => {
  const dropdown = document.getElementById('nav-dropdown');
  const toggleBtn = document.getElementById('nav-toggle-btn');
  if (!dropdown || !toggleBtn) return;
  if (
    !dropdown.classList.contains('hidden') &&
    !dropdown.contains(e.target) &&
    !toggleBtn.contains(e.target)
  ) {
    dropdown.classList.add('hidden');
  }
});

// Initialize Lucide icons once deferred script is ready
function initLucideIcons() {
  if (window.lucide && typeof window.lucide.createIcons === 'function') {
    window.lucide.createIcons();
  }
}
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initLucideIcons);
} else {
  initLucideIcons();
}

// Interactive Sample Before/After Comparison Slider & Switcher
(function () {
  const box = document.getElementById('sample-compare-box');
  const rawClip = document.getElementById('sample-raw-clip');
  const sliderLine = document.getElementById('sample-slider-line');
  const rawImg = document.getElementById('sample-raw-img');
  const upscaledImg = document.getElementById('sample-upscaled-img');
  const thumbRaw = document.getElementById('sample-thumb-raw');
  const thumb4x = document.getElementById('sample-thumb-4x');
  const caption = document.getElementById('sample-caption');
  const rawDims = document.getElementById('sample-raw-dims');
  const upDims = document.getElementById('sample-4x-dims');
  const switchBtns = document.querySelectorAll('.sample-switch-btn');

  if (!box || !rawClip || !sliderLine) return;

  const samples = {
    bmw: {
      raw: '/samples/bmw-raw.webp',
      upscaled: '/samples/bmw-4x.webp',
      caption: 'BMW.jpeg (735×1236) → BMW_4x.png (2940×4944)',
      rawDims: '735 × 1236 px',
      upDims: '2940 × 4944 px',
    },
    portrait: {
      raw: '/samples/portrait-raw.webp',
      upscaled: '/samples/portrait-4x.webp',
      caption: '_ (4).jpeg (673×1200) → _ (4)_4x.png (2692×4800)',
      rawDims: '673 × 1200 px',
      upDims: '2692 × 4800 px',
    },
  };

  let dragging = false;
  let currentPct = 50;

  function applyPercent(pct) {
    currentPct = Math.max(0, Math.min(100, pct));
    rawClip.style.clipPath = `inset(0 ${100 - currentPct}% 0 0)`;
    sliderLine.style.left = `${currentPct}%`;
    box.setAttribute('aria-valuenow', String(Math.round(currentPct)));
  }

  function setPosition(clientX) {
    const rect = box.getBoundingClientRect();
    const pct = ((clientX - rect.left) / (rect.width || 1)) * 100;
    applyPercent(pct);
  }

  box.addEventListener('keydown', (e) => {
    const step = e.shiftKey ? 10 : 3;
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      applyPercent(currentPct - step);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      applyPercent(currentPct + step);
    }
  });

  box.addEventListener('mousedown', (e) => {
    dragging = true;
    setPosition(e.clientX);
  });
  window.addEventListener('mouseup', () => {
    dragging = false;
  });
  window.addEventListener('mousemove', (e) => {
    if (dragging) setPosition(e.clientX);
  });
  box.addEventListener(
    'touchstart',
    (e) => {
      if (e.touches.length > 0) setPosition(e.touches[0].clientX);
    },
    { passive: true }
  );
  box.addEventListener(
    'touchmove',
    (e) => {
      if (e.touches.length > 0) setPosition(e.touches[0].clientX);
    },
    { passive: true }
  );

  switchBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-sample-id');
      const data = samples[id];
      if (!data) return;

      switchBtns.forEach((b) => {
        b.classList.remove('bg-zinc-900', 'text-white', 'border-zinc-900');
        b.classList.add('bg-white', 'text-zinc-700', 'border-black/15');
      });
      btn.classList.remove('bg-white', 'text-zinc-700', 'border-black/15');
      btn.classList.add('bg-zinc-900', 'text-white', 'border-zinc-900');

      if (rawImg) rawImg.src = data.raw;
      if (upscaledImg) upscaledImg.src = data.upscaled;
      if (thumbRaw) thumbRaw.src = data.raw;
      if (thumb4x) thumb4x.src = data.upscaled;
      if (caption) caption.textContent = data.caption;
      if (rawDims) rawDims.textContent = data.rawDims;
      if (upDims) upDims.textContent = data.upDims;
    });
  });
})();

// Pipeline Tabs (NCNN Vulkan vs LaMa ONNX)
(function () {
  const tabNcnn = document.getElementById('tab-ncnn');
  const tabLama = document.getElementById('tab-lama');
  const engineTitle = document.getElementById('pipeline-title');
  const engineSubtitle = document.getElementById('pipeline-subtitle');
  const engineDesc = document.getElementById('pipeline-desc');
  const stat1Label = document.getElementById('stat-1-label');
  const stat1Val = document.getElementById('stat-1-val');
  const stat2Label = document.getElementById('stat-2-label');
  const stat2Val = document.getElementById('stat-2-val');
  const stat3Label = document.getElementById('stat-3-label');
  const stat3Val = document.getElementById('stat-3-val');

  if (!tabNcnn || !tabLama || !engineTitle) return;

  const modes = {
    ncnn: {
      title: 'NCNN Vulkan Engine',
      subtitle: 'Zero-Python Super-Resolution',
      desc: 'Powered by native upscayl-bin with 200px safe tile partitioning and real per-tile progress streaming — delivering fast 2x, 4x, and double-pass 8x upscaling without PyTorch bloat.',
      s1l: 'Tile Size',
      s1v: '200px',
      s2l: 'Scale',
      s2v: '2x–8x',
      s3l: 'Min VRAM',
      s3v: '200 MB',
    },
    lama: {
      title: 'LaMa Fourier Inpaint',
      subtitle: 'Edge-Feathered Outpainting',
      desc: 'Executes 512×512 LaMa FP32 ONNX inference on CPUExecutionProvider with Gaussian mask feathering — expanding canvas boundaries seamlessly while keeping the source core untouched.',
      s1l: 'Runtime',
      s1v: 'ONNX',
      s2l: 'Feather',
      s2v: '32px',
      s3l: 'OOM Risk',
      s3v: '0%',
    },
  };

  function selectTab(key) {
    const m = modes[key];
    engineTitle.textContent = m.title;
    engineSubtitle.textContent = m.subtitle;
    engineDesc.textContent = m.desc;
    stat1Label.textContent = m.s1l;
    stat1Val.textContent = m.s1v;
    stat2Label.textContent = m.s2l;
    stat2Val.textContent = m.s2v;
    stat3Label.textContent = m.s3l;
    stat3Val.textContent = m.s3v;

    if (key === 'ncnn') {
      tabNcnn.className =
        'text-sm font-semibold border-r pt-3 pr-8 pb-3 pl-8 backdrop-blur-sm bg-white/85 border-black/10 text-zinc-900';
      tabLama.className =
        'transition-colors text-sm font-semibold pt-3 pr-8 pb-3 pl-8 hover:text-black text-black/50 bg-white/50';
    } else {
      tabLama.className =
        'text-sm font-semibold pt-3 pr-8 pb-3 pl-8 backdrop-blur-sm bg-white/85 text-zinc-900';
      tabNcnn.className =
        'transition-colors text-sm font-semibold border-r pt-3 pr-8 pb-3 pl-8 hover:text-black text-black/50 border-black/10 bg-white/50';
    }
  }

  tabNcnn.addEventListener('click', () => selectTab('ncnn'));
  tabLama.addEventListener('click', () => selectTab('lama'));
})();

// Copy buttons + Sponsor Tier Selection
(function () {
  document.querySelectorAll('[data-copy-cmd]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const cmd = btn.getAttribute('data-copy-cmd');
      if (!cmd) return;
      try {
        await navigator.clipboard.writeText(cmd);
        const orig = btn.innerHTML;
        btn.textContent = 'Copied!';
        setTimeout(() => {
          btn.innerHTML = orig;
        }, 1800);
      } catch (_) {}
    });
  });

  const tierButtons = document.querySelectorAll('[data-sponsor-tier]');
  const tierStatus = document.getElementById('sponsor-tier-status');

  tierButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      tierButtons.forEach((b) => {
        b.classList.remove('bg-zinc-900', 'text-white', 'border-zinc-900');
        b.classList.add('bg-white', 'text-zinc-900', 'border-black/10');
      });
      btn.classList.remove('bg-white', 'text-zinc-900', 'border-black/10');
      btn.classList.add('bg-zinc-900', 'text-white', 'border-zinc-900');
      const selected = btn.getAttribute('data-sponsor-tier');
      if (tierStatus) {
        tierStatus.textContent = `Selected: ${selected} — Thank you for backing IVINI Studio.`;
      }
    });
  });
})();
