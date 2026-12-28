import os
import re
import shutil
import numpy as np

SRC_HDR = r'C:\Users\admin\.gemini\antigravity\scratch\class-fund-3d-studio\src\assets\env_cosmos.hdr'
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DST_HDR = os.path.join(ROOT, 'src', 'assets', 'env_studio.hdr')
os.makedirs(os.path.dirname(DST_HDR), exist_ok=True)


def read_radiance_hdr(path):
    with open(path, 'rb') as f:
        header_lines = []
        while True:
            line = f.readline()
            if not line:
                raise ValueError('Unexpected EOF in HDR header')
            if line in (b'\n', b'\r\n'):
                break
            header_lines.append(line.decode('ascii', errors='ignore').strip())
        res_line = f.readline().decode('ascii').strip()
        m = re.match(r'-Y\s+(\d+)\s+\+X\s+(\d+)', res_line)
        if not m:
            raise ValueError(f'Unsupported HDR resolution line: {res_line}')
        h, w = int(m.group(1)), int(m.group(2))
        raw = f.read()

    rgbe = np.zeros((h, w, 4), dtype=np.uint8)
    pos = 0
    for y in range(h):
        if pos + 4 > len(raw):
            raise ValueError('Truncated HDR scanline')
        b0, b1, b2, b3 = raw[pos], raw[pos + 1], raw[pos + 2], raw[pos + 3]
        if b0 == 2 and b1 == 2 and (b2 & 0x80) == 0 and ((b2 << 8) | b3) == w:
            # New-style adaptive RLE scanline
            pos += 4
            for ch in range(4):
                x = 0
                while x < w:
                    code = raw[pos]
                    pos += 1
                    if code > 128:
                        count = code - 128
                        val = raw[pos]
                        pos += 1
                        rgbe[y, x:x + count, ch] = val
                        x += count
                    else:
                        count = code
                        rgbe[y, x:x + count, ch] = np.frombuffer(raw[pos:pos + count], dtype=np.uint8)
                        pos += count
                        x += count
        else:
            # Uncompressed scanline
            chunk = np.frombuffer(raw[pos:pos + w * 4], dtype=np.uint8).reshape((w, 4))
            rgbe[y] = chunk
            pos += w * 4

    # Convert RGBE -> float32 linear RGB
    rgb = np.zeros((h, w, 3), dtype=np.float32)
    e = rgbe[:, :, 3].astype(np.int32)
    nonzero = e > 0
    scale = np.zeros((h, w), dtype=np.float32)
    scale[nonzero] = np.ldexp(1.0, e[nonzero] - 136).astype(np.float32)
    for c in range(3):
        rgb[:, :, c] = (rgbe[:, :, c].astype(np.float32) + 0.5) * scale
    return rgb


def encode_rle_channel(row_bytes):
    out = bytearray()
    n = len(row_bytes)
    i = 0
    while i < n:
        # Check for run of identical bytes
        run_len = 1
        while i + run_len < n and run_len < 127 and row_bytes[i + run_len] == row_bytes[i]:
            run_len += 1
        if run_len >= 4:
            out.append(128 + run_len)
            out.append(int(row_bytes[i]))
            i += run_len
        else:
            start = i
            lit_len = 0
            while i < n and lit_len < 128:
                if i + 3 < n and row_bytes[i] == row_bytes[i + 1] == row_bytes[i + 2] == row_bytes[i + 3]:
                    break
                i += 1
                lit_len += 1
            out.append(lit_len)
            out.extend(bytes(row_bytes[start:start + lit_len]))
    return out


def write_radiance_hdr(path, rgb):
    h, w, _ = rgb.shape
    v = np.max(rgb, axis=2)
    rgbe = np.zeros((h, w, 4), dtype=np.uint8)
    mask = v >= 1e-32
    mantissa, exponent = np.frexp(v[mask])
    factor = (mantissa * 256.0) / v[mask]
    for c in range(3):
        rgbe[:, :, c][mask] = np.clip(rgb[:, :, c][mask] * factor, 0, 255).astype(np.uint8)
    rgbe[:, :, 3][mask] = np.clip(exponent + 128, 0, 255).astype(np.uint8)

    with open(path, 'wb') as f:
        f.write(b'#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n')
        f.write(f'-Y {h} +X {w}\n'.encode('ascii'))
        for y in range(h):
            f.write(bytes([2, 2, (w >> 8) & 0xFF, w & 0xFF]))
            for ch in range(4):
                f.write(encode_rle_channel(rgbe[y, :, ch]))


try:
    img = read_radiance_hdr(SRC_HDR)
    h, w, _ = img.shape
    print(f'[make_compact_hdr] Decoded {SRC_HDR}: {w}x{h}, max={img.max():.2f}, mean={img.mean():.3f}')
    if not np.isfinite(img).all() or img.max() < 2.0:
        raise ValueError('Decoded HDR radiance failed sanity check')

    # 2x2 linear box downsample preserving full float HDR dynamic range (512x256)
    h2, w2 = h // 2, w // 2
    down = img[:h2 * 2, :w2 * 2].reshape(h2, 2, w2, 2, 3).mean(axis=(1, 3))
    write_radiance_hdr(DST_HDR, down)

    # Round-trip decode verify
    check = read_radiance_hdr(DST_HDR)
    assert check.shape == (h2, w2, 3) and np.isfinite(check).all() and check.max() > 2.0
    kb = os.path.getsize(DST_HDR) / 1024.0
    print(f'[make_compact_hdr] OK -> {DST_HDR} ({w2}x{h2}, {kb:.1f} KB, max={check.max():.2f})')
except Exception as err:
    print(f'[make_compact_hdr] Fallback direct copy due to: {err}')
    shutil.copy2(SRC_HDR, DST_HDR)
    kb = os.path.getsize(DST_HDR) / 1024.0
    print(f'[make_compact_hdr] Copied original HDR ({kb:.1f} KB)')
