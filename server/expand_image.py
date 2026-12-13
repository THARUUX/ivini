import sys
import os
import json
import numpy as np
from PIL import Image, ImageFilter

in_p, out_p = sys.argv[1], sys.argv[2]
t, b, l, r = float(sys.argv[3]), float(sys.argv[4]), float(sys.argv[5]), float(sys.argv[6])
f = int(sys.argv[7]) if len(sys.argv) > 7 else 32

img = Image.open(in_p).convert("RGB")
w, h = img.size
pt, pb = int(round(h * t / 100.0)), int(round(h * b / 100.0))
pl, pr = int(round(w * l / 100.0)), int(round(w * r / 100.0))
nw, nh = w + pl + pr, h + pt + pb

if nw == w and nh == h:
    img.save(out_p, quality=95)
    print(json.dumps({"orig_w": w, "orig_h": h, "new_w": nw, "new_h": nh, "engine": "noop"}))
    sys.exit(0)

# Build initial canvas with edge/reflect prior and binary outpaint mask
arr = np.array(img, dtype=np.float32)
padded = np.pad(arr, ((pt, pb), (pl, pr), (0, 0)), mode="edge")
base_canvas = Image.fromarray(np.clip(padded, 0, 255).astype(np.uint8))

mask_arr = np.zeros((nh, nw), dtype=np.uint8)
mask_arr[:, :] = 255
mask_arr[pt:pt + h, pl:pl + w] = 0
mask_img = Image.fromarray(mask_arr, mode="L")

model_path = os.path.expanduser("~/.local/share/ivini/models/lama_fp32.onnx")
engine_used = "reflect-fallback"

if os.path.exists(model_path):
    try:
        import onnxruntime as ort

        sess = ort.InferenceSession(model_path, providers=["CPUExecutionProvider"])

        img_512 = base_canvas.resize((512, 512), Image.Resampling.LANCZOS)
        mask_512 = mask_img.resize((512, 512), Image.Resampling.NEAREST)

        img_in = np.asarray(img_512, dtype=np.float32) / 255.0
        img_in = np.transpose(img_in, (2, 0, 1))[None, ...]  # (1, 3, 512, 512)

        mask_in = (np.asarray(mask_512, dtype=np.float32) > 127).astype(np.float32)
        mask_in = mask_in[None, None, ...]  # (1, 1, 512, 512)

        out = sess.run(["output"], {"image": img_in, "mask": mask_in})[0]
        out_hwc = np.transpose(np.clip(out[0], 0, 255), (1, 2, 0)).astype(np.uint8)
        inpainted = Image.fromarray(out_hwc).resize((nw, nh), Image.Resampling.LANCZOS)

        # Feather boundary smoothly while keeping center original 100% crisp
        feather_radius = max(4, min(32, f // 2))
        blend_mask = mask_img.filter(ImageFilter.GaussianBlur(radius=feather_radius))
        res = Image.composite(inpainted, base_canvas, blend_mask)
        res.paste(img, (pl, pt))
        engine_used = "lama-onnx"
    except Exception as e:
        sys.stderr.write(f"LaMa ONNX fallback triggered: {e}\n")
        res = base_canvas
        res.paste(img, (pl, pt))
else:
    blurred = base_canvas.filter(ImageFilter.GaussianBlur(radius=max(8, min(28, f))))
    feather_mask = mask_img.filter(ImageFilter.GaussianBlur(radius=max(4, f // 2)))
    res = Image.composite(blurred, base_canvas, feather_mask)
    res.paste(img, (pl, pt))

res.save(out_p, quality=95)
print(json.dumps({"orig_w": w, "orig_h": h, "new_w": nw, "new_h": nh, "engine": engine_used}))
