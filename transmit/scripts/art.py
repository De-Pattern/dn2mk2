"""The background and the icon: teal and maroon fields folded into each other, a white seam, one small ember of orange, heavy grain."""
import numpy as np, cv2, sys
W, H = 1920, 1200
r = np.random.default_rng(int(sys.argv[1]) if len(sys.argv) > 1 else 11)
def noise(c, w=W, h=H):
    n = r.random((max(2, int(c * h / w)) + 3, c + 3), dtype=np.float32)
    n = cv2.resize(n, (w, h), interpolation=cv2.INTER_CUBIC); return (n - n.min()) / (n.max() - n.min())
def smooth(x, a, b): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
yy, xx = np.mgrid[0:H, 0:W].astype(np.float32); xx /= W; yy /= H
wx, wy = noise(2) - .5, noise(2) - .5
ang = r.uniform(.5, .9)
base = np.cos(ang) * xx + np.sin(ang) * yy * H / W + .85 * wx + .35 * (noise(3) - .5)          # one long diagonal, bent
base = (base - base.min()) / (base.max() - base.min())
col = lambda h: np.array([int(h[i:i+2], 16) / 255 for i in (4, 2, 0)], np.float32)          # BGR
ink, teal, teal2, mar, mar2, white, ember = map(col, ("060708", "083c40", "17706e", "430d1d", "8a2440", "f1eee6", "e0702a"))
img = np.broadcast_to(ink, (H, W, 3)).copy()
def lay(c, m):
    global img; img = img * (1 - m[..., None]) + c * m[..., None]
lay(teal, smooth(base, .50, .22)); lay(teal2, .9 * smooth(base, .34, .06) * (.45 + .55 * noise(3)))
lay(mar, smooth(base, .54, .74)); lay(mar2, .95 * smooth(base, .70, .95) * (.5 + .5 * noise(3)))
d = base - .52 - .10 * (noise(3) - .5)                                                        # the white: hard on one side, a long fade on the other
seam = np.where(d > 0, np.exp(-(d / .012) ** 2), np.exp(d / .055)) * smooth(noise(2), .30, .85); lay(white, .62 * seam)
py, px = np.unravel_index(np.argmax(cv2.GaussianBlur(base, (0, 0), 30)), base.shape)
lay(ember, .62 * np.exp(-(((xx - px / W) / .11) ** 2 + ((yy - py / H) / .13) ** 2)) * (.5 + .5 * noise(9)))
g = r.normal(0, 1, (H, W)).astype(np.float32); g2 = cv2.resize(r.normal(0, 1, (H // 2, W // 2)).astype(np.float32), (W, H), interpolation=cv2.INTER_NEAREST)
lum = img.mean(2); img += ((.085 * g + .035 * g2) * (.35 + 1.3 * np.sqrt(np.clip(lum, 0, 1))))[..., None]
cv2.imwrite("src/art/field.jpg", np.clip(img * 255, 0, 255).astype(np.uint8), [cv2.IMWRITE_JPEG_QUALITY, 88])
# a tile of grain and scratches for the panels
s = 360; t = np.zeros((s, s, 4), np.uint8); v = r.normal(0, 1, (s, s)); t[..., :3] = np.where(v > 0, 255, 0)[..., None].astype(np.uint8); t[..., 3] = np.clip(np.abs(v) * 7, 0, 26).astype(np.uint8)
cv2.imwrite("src/art/grain.png", t)
# icon: a piece of the field, two offset bars passing each other
S = 512; crop = cv2.resize(img[int(H*.1):int(H*.1)+900, int(np.clip(px-450, 0, W-900)):int(np.clip(px-450, 0, W-900))+900], (S, S), interpolation=cv2.INTER_AREA)
m = np.zeros((S*2, S*2), np.uint8)
def poly(p): cv2.fillPoly(m, [np.array(p, np.int32) * 2], 255, cv2.LINE_AA)
poly([(96, 176), (330, 176), (330, 118), (424, 206), (330, 294), (330, 236), (96, 236)]); m2 = m[::-1, ::-1].copy(); m[:] = 0
poly([(96, 176), (330, 176), (330, 118), (424, 206), (330, 206), (96, 206)]); a = cv2.resize(m, (S, S), interpolation=cv2.INTER_AREA) / 255.; b = cv2.resize(m[::-1, ::-1], (S, S), interpolation=cv2.INTER_AREA) / 255.
ic = np.broadcast_to(col("0a0b0c"), (S, S, 3)).copy(); ic = ic * (1 - a[..., None]) + col("f1eee6") * a[..., None]; boosted = np.clip(crop * 1.7 + .06, 0, 1); ic = ic * (1 - b[..., None]) + boosted * b[..., None]
rr = np.zeros((S*2, S*2), np.uint8); R = 180; cv2.rectangle(rr, (R, 0), (2*S-R, 2*S), 255, -1); cv2.rectangle(rr, (0, R), (2*S, 2*S-R), 255, -1)
for c in ((R, R), (2*S-R, R), (R, 2*S-R), (2*S-R, 2*S-R)): cv2.circle(rr, c, R, 255, -1, cv2.LINE_AA)
al = cv2.resize(rr, (S, S), interpolation=cv2.INTER_AREA)
# the accents' strip: the field's colours in a row, bright enough to read as text on black, same grain
w, h = 1600, 120; stops = [(0, "2c9a95"), (.26, "8fc4bf"), (.44, "f4f1e9"), (.62, "d58a9c"), (.82, "c2456a"), (1, "e07a3c")]
u = np.clip(np.linspace(0, 1, w)[None, :] + .05 * np.sin(np.linspace(0, 5, h))[:, None], 0, 1); st = np.zeros((h, w, 3), np.float32)
for c in range(3): st[..., c] = np.interp(u, [a for a, _ in stops], [col(x)[c] for _, x in stops])
st += (r.normal(0, .075, (h, w)))[..., None]; cv2.imwrite("src/art/strip.jpg", np.clip(st * 255, 0, 255).astype(np.uint8), [cv2.IMWRITE_JPEG_QUALITY, 92])
