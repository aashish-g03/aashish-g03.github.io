"""Straighten the Customer obsessed certificate from the owner's desk photo (award-photo-brief.md, owner 2026-12-04).

A four-corner perspective warp of the frame's inner opening to a rectangle; the card sets it whole in its frame with an
even margin (object-fit: contain and padding, `.aw-m[data-fit='contain']`). No paint-in: the occluded
lower-left (the chocolate box in front of the frame) stays as the photo shows it. Colours are the photo's.

Run: python3 scripts/warp-award.py  (needs opencv-python), then node scripts/export-media.mjs --only=award-customer-obsessed-straight.png
"""
import cv2
import numpy as np

SRC = 'docs/superpowers/mockup-v3/media/award-customer-obsessed-desk.png'
OUT = 'docs/superpowers/mockup-v3/media/award-customer-obsessed-straight.png'
# The frame's inner edge (where the glass meets the frame), read off the photo at 4x: TL, TR, BR, BL. The BL corner is
# behind the box: the meeting point of the left edge (534,290 → 527.5,760) and the bottom edge (1351,890 → 900,894).
QUAD = np.float32([[534, 290], [1309, 281], [1351, 890], [525.6, 897.3]])
# The rectangle's size: the mean of the opposite edges, so the warp keeps the photo's scale.
W = int(round((np.linalg.norm(QUAD[1] - QUAD[0]) + np.linalg.norm(QUAD[2] - QUAD[3])) / 2))
H = int(round((np.linalg.norm(QUAD[3] - QUAD[0]) + np.linalg.norm(QUAD[2] - QUAD[1])) / 2))
img = cv2.imread(SRC, cv2.IMREAD_COLOR)
m = cv2.getPerspectiveTransform(QUAD, np.float32([[0, 0], [W, 0], [W, H], [0, H]]))
cert = cv2.warpPerspective(img, m, (W, H), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)
# The certificate alone: the card sets it whole in its frame, with an even margin of its black ground (globals.css,
# `.aw-m[data-fit='contain']`), so a phone's narrow thumbnail gets the full width.
cv2.imwrite(OUT, cert)
print(f'{OUT}: certificate {W}x{H}')
