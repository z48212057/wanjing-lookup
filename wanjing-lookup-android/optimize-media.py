"""Stage smaller offline media copies without editing any original asset or index."""

import hashlib
import io
import json
import math
import os
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import shutil
import sys

from PIL import Image, ImageChops, ImageStat


def digest(data):
    return hashlib.sha256(data).hexdigest()


def psnr(left, right):
    mse = sum(v * v for v in ImageStat.Stat(ImageChops.difference(left, right)).rms) / len(left.getbands())
    return 99 if not mse else 10 * math.log10(255 * 255 / mse)


def mobile_image(data, is_map):
    with Image.open(io.BytesIO(data)) as image:
        alpha = "A" in image.getbands() or "transparency" in image.info
        mode = "RGBA" if alpha else "RGB"
        original = image.convert(mode)
        profile = image.info.get("icc_profile")
    color = original.convert("RGB")
    luminance = color.convert("L")
    for quality in (94, 97, None):
        output = io.BytesIO()
        original.save(output, "WEBP", method=3, quality=quality or 70, lossless=quality is None,
                      exact=True, alpha_quality=100, **({"icc_profile": profile} if profile else {}))
        encoded = output.getvalue()
        with Image.open(io.BytesIO(encoded)) as result:
            restored = result.convert(mode)
        if restored.size != original.size or (alpha and ImageChops.difference(
                restored.getchannel("A"), original.getchannel("A")).getbbox()):
            raise ValueError("Image dimensions or alpha channel changed")
        restored_color = restored.convert("RGB")
        luma = psnr(luminance, restored_color.convert("L"))
        rgb = psnr(color, restored_color)
        if quality is None or (luma >= (37 if is_map else 39) and rgb >= 35):
            if len(encoded) >= len(data) * 0.95:
                return None
            return encoded, {"size": original.size, "quality": quality, "lumaPsnr": round(luma, 2),
                             "rgbPsnr": round(rgb, 2)}
    raise AssertionError("No acceptable image representation")


def main():
    source, target, audit = (Path(arg).resolve() for arg in sys.argv[1:4])
    logical_names = sys.argv[4:] == ["--logical-names"]
    if sys.argv[4:] and not logical_names:
        raise ValueError("Unrecognized media staging option")
    if source == target or source in target.parents or target in source.parents:
        raise ValueError("The original media and staging must be separate")
    selection = json.load(sys.stdin)
    roots = [source / item for item in (selection or ["assets/wanjing", "media/wanjing"])]
    if any(not item.exists() or source not in item.resolve().parents for item in roots):
        raise ValueError("Missing or invalid source asset")
    files = sorted({child for item in roots for child in (item.rglob("*") if item.is_dir() else [item])
                    if child.is_file()})

    def stage(file):
        name = file.relative_to(source).as_posix()
        dest = target / name
        is_map = name.startswith("assets/wanjing/cards/")
        optimize = file.suffix.lower() in {".png", ".jpg", ".jpeg"} and (
            is_map or name.startswith("media/wanjing/"))
        original_size = file.stat().st_size
        if optimize:
            data = file.read_bytes()
            try:
                result = mobile_image(data, is_map)
            except Exception as error:
                raise ValueError(f"Image conversion failed: {name}") from error
            if result:
                encoded, metrics = result
                alias = name if logical_names else name + ".webp"
                dest = target / alias
                dest.parent.mkdir(parents=True, exist_ok=True)
                with dest.open("xb") as stream:
                    stream.write(encoded)
                return name, original_size, len(encoded), {
                    "name": alias, "sourceSha256": digest(data), "sha256": digest(encoded), **metrics}
        dest.parent.mkdir(parents=True, exist_ok=True)
        if dest.exists():
            raise FileExistsError(dest)
        shutil.copyfile(file, dest)
        return name, original_size, original_size, None

    aliases = {}
    source_bytes = bundled_bytes = 0
    with ThreadPoolExecutor(max_workers=min(8, os.cpu_count() or 1)) as workers:
        for index, (name, before, after, alias) in enumerate(workers.map(stage, files), start=1):
            source_bytes += before
            bundled_bytes += after
            if alias:
                aliases[name] = alias
            if index % 1000 == 0:
                print(f"Staged {index}/{len(files)} assets", flush=True)
    audit.write_text(json.dumps({"files": len(files), "sourceBytes": source_bytes, "bundledBytes": bundled_bytes,
                                 "optimized": aliases}, ensure_ascii=False), encoding="utf-8")
    print(f"Staged {len(files)} assets; optimized {len(aliases)} images; {source_bytes} -> {bundled_bytes} bytes",
          flush=True)


if __name__ == "__main__":
    main()
