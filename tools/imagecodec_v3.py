"""Full-resolution ground pictures. Requires Pillow with AVIF support."""
import io
import math
from PIL import Image, ImageChops, ImageStat

GROUND_QUALITY = 50
AVIF_SPEED = 7
MIN_PSNR = 40


def psnr(source, decoded):
    diff = ImageStat.Stat(ImageChops.difference(source, decoded))
    mse = sum(diff.sum2) / sum(diff.count)
    return 10 * math.log10(255**2 / max(mse, 1e-12))


def encode_checked(image):
    """Use four independently decodable AV1 tiles. Retry detailed pictures."""
    source = image.convert('RGB')
    for quality in (GROUND_QUALITY, 55, 60, 70, 80, 90, 100):
        out = io.BytesIO()
        source.save(out, 'AVIF', quality=quality, speed=AVIF_SPEED, codec='aom',
                    subsampling='4:2:0' if quality < 80 else '4:4:4',
                    tile_rows=1, tile_cols=1, max_threads=2)
        with Image.open(out) as decoded:
            if decoded.format != 'AVIF' or decoded.size != source.size or decoded.mode != 'RGB':
                raise ValueError('Unexpected ground image format or dimensions')
            score = psnr(source, decoded)
            if score >= MIN_PSNR:
                return out.getvalue(), quality, score, decoded.copy()
    raise ValueError(f'Ground PSNR too low: {score:.2f} dB')


def encode_ground(image):
    return encode_checked(image)[0]
