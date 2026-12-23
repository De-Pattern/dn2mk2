"""The icon (owner, 2026-12-23): art.py's first one, exactly, its white arrow given the red one's grain and a little shade.
Usage: icon.py FIRST.png OUT.png OUT.jpg"""
import numpy as np, cv2, sys
a = cv2.imread(sys.argv[1], cv2.IMREAD_UNCHANGED).astype(np.float32); S = a.shape[0]; r = np.random.default_rng(11)
bgr, al = a[..., :3] / 255, a[..., 3:]; ink = np.array([12, 11, 10], np.float32) / 255
top = np.zeros((S, S), bool); top[:S // 2] = True; m = np.clip((bgr.mean(2) - ink.mean()) / (.925 - ink.mean()), 0, 1) * top      # the white arrow's cover
x = np.linspace(0, 1, S)[None, :]; t = np.clip((x - .18) / .42, 0, 1); shade = .66 + .30 * t * t * (3 - 2 * t)                     # darker at the tail, as the red one is
n = .105 * r.normal(0, 1, (S, S)) + .05 * cv2.resize(r.normal(0, 1, (S // 2, S // 2)), (S, S), interpolation=cv2.INTER_NEAREST)
w = np.clip((shade + n)[..., None] * np.array([230, 238, 241], np.float32) / 255 * 1.03, 0, 1)
out = np.where(top[..., None], ink * (1 - m[..., None]) + w * m[..., None], bgr)
cv2.imwrite(sys.argv[2], np.clip(np.dstack([out * 255, al]), 0, 255).astype(np.uint8))
f = al / 255; j = out * f + ink * (1 - f); cv2.imwrite(sys.argv[3], np.clip(cv2.resize(j, (480, 480), interpolation=cv2.INTER_AREA) * 255, 0, 255).astype(np.uint8), [cv2.IMWRITE_JPEG_QUALITY, 93, cv2.IMWRITE_JPEG_SAMPLING_FACTOR, 0x111111])
