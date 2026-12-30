"""Pair the fixed-camera shots from creek_shots.mjs. Pass the folder of shots."""
from pathlib import Path
import sys
from PIL import Image, ImageDraw, ImageFont

out = Path(sys.argv[1])
views = [
    ('bank','Tindle Creek'), ('pipe','Culvert inlet'),
    ('air','Road crossing from above'), ('road','View along the road'),
    ('river','South Yamhill River'), ('bridge','Sheridan truss bridge'),
    ('mill','Mill Creek joins the river'), ('fork','North and South Yamhill'),
    ('town','Highway bridge'), ('salem','Central Salem'),
    ('seam','Tile boundary in the hills'), ('wide','Wide river and islands'),
    ('campus','Campus ponds'), ('plain-bridge','Plain look  /  Sheridan'),
    ('plain-bank','Plain look  /  Creek bank'), ('plain-pipe','Plain look  /  Culvert'),
]
paper, ink, green = '#f3f4ed', '#163831', '#276d58'


def font(n, bold=False):
    for f in (('Arial Bold.ttf', 'DejaVuSans-Bold.ttf') if bold else ('Arial.ttf', 'DejaVuSans.ttf')):
        try:
            return ImageFont.truetype(f, n)
        except OSError:
            pass
    return ImageFont.load_default(size=n)


w, h, pad, space, gap = 704, 440, 48, 44, 10
top, band = 142, 68
width = pad*2+w*4+gap*2+space
img = Image.new('RGB', (width,top+(band+h)*8+pad),paper)
draw = ImageDraw.Draw(img)
draw.rectangle((0,0,width,top),fill=ink)
draw.text((pad,top/2),'Yamhill Racer   /   Rivers and crossings',font=font(54,True),fill=paper,anchor='lm')
draw.text((width-pad,top/2),'Before and after   ·   Same cameras and daylight',font=font(32),fill='#cee5be',anchor='rm')
for i,(key,label) in enumerate(views):
    x, y = pad+(2*w+gap+space)*(i%2), top+(band+h)*(i//2)
    look = 'plain' if key.startswith('plain-') else 'real'
    draw.text((x,y+band*.55),label,font=font(30,True),fill=ink,anchor='lm')
    for j,(variant,name) in enumerate([('now','Before'),('a','After')]):
        left=x+j*(w+gap)
        draw.text((left+w,y+band*.55),name,font=font(26,True),fill=green if j else '#65716a',anchor='rm')
        with Image.open(out/f"{look}-{variant}-{key.removeprefix('plain-')}.jpg") as src:
            img.paste(src.resize((w,h),Image.Resampling.LANCZOS),(left,y+band))
img.save(out.parent/'sheet.jpg',quality=94,subsampling=0)
