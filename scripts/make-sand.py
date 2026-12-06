"""Write public/textures/sand.png: the contact unit's sandblast grain (64x64 grey+alpha noise, seed 7, no dependencies).

Run: python3 scripts/make-sand.py
"""
import random
import struct
import zlib

random.seed(7)
W = 64
raw = b''.join(b'\x00' + b''.join(bytes([random.randint(40, 215), random.randint(30, 100)]) for _ in range(W)) for _ in range(W))


def chunk(kind, data):
    return struct.pack('>I', len(data)) + kind + data + struct.pack('>I', zlib.crc32(kind + data) & 0xffffffff)


png = b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', W, W, 8, 4, 0, 0, 0)) + chunk(b'IDAT', zlib.compress(raw, 9)) + chunk(b'IEND', b'')
with open('public/textures/sand.png', 'wb') as f:
    f.write(png)
