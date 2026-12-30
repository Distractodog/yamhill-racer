"""Contact sheets from creek_shots.mjs. Pass its output directory."""
from pathlib import Path
import sys
from PIL import Image, ImageDraw, ImageFont

out = Path(sys.argv[1])
names = [('bank', 'Creek bank'), ('pipe', 'Upstream at the street'), ('air', 'Street crossing from above'), ('street', 'View from the car')]
paper, ink, green = '#F5F5EF', '#183630', '#34695B'


def font(n, bold=False):
    for f in (('Arial Bold.ttf', 'DejaVuSans-Bold.ttf') if bold else ('Arial.ttf', 'DejaVuSans.ttf')):
        try:
            return ImageFont.truetype(f, n)
        except OSError:
            pass
    return ImageFont.load_default(size=n)


def sheet(look, single=False):
    cols, w, h = (2, 1200, 750) if single else (4, 1040, 650)
    gap, pad = 18, 40
    label = 0 if single else 210
    width = pad*2+label+w*cols+gap*(cols-1)
    top, band = 140, 74
    img = Image.new('RGB', (width, top+2*(band+h)+gap+pad), paper)
    draw = ImageDraw.Draw(img)
    draw.rectangle((0, 0, width, top), fill=ink)
    title = 'Tindle Creek today' if single else 'Tindle Creek   /   Natural banks and a corrugated steel culvert'
    draw.text((pad, top/2), title, fill=paper, font=font(53, True), anchor='lm')
    tag = 'DETAILED LOOK' if look == 'real' else 'PLAIN LOOK'
    draw.text((width-pad, top/2), tag, fill='#C4DFAD', font=font(30, True), anchor='rm')
    for row in range(2):
        variant = 'now' if single or not row else 'a'
        y = top+band+row*(h+band+gap)
        if not single:
            draw.text((pad, y+10), 'NOW' if row == 0 else 'A', fill=ink, font=font(46,True))
            draw.text((pad, y+77), 'Existing' if row == 0 else 'Natural', fill=green, font=font(32))
        for col in range(cols):
            key, name = names[row*cols+col if single else col]
            x = pad+label+col*(w+gap)
            draw.text((x, y-band/2), name, fill=ink, font=font(34,True), anchor='lm')
            with Image.open(out/f'{look}-{variant}-{key}.jpg') as src:
                img.paste(src.resize((w,h), Image.Resampling.LANCZOS), (x,y))
    suffix = 'now' if single else ('styles' if look == 'real' else 'plain')
    img.save(out/f'rivers-{suffix}.jpg',quality=95,subsampling=0)


sheet('real', True)
sheet('real')
sheet('plain')
