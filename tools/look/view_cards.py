import sys,glob,numpy as np
from PIL import Image
src,out,*names=sys.argv[1:]; W=None; fs=[f'{src}/cards/{n}.rgba' for n in names] or sorted(glob.glob(src+'/cards/*.rgba')); n=5
W=Image.new('RGB',(n*380,((len(fs)+n-1)//n)*380),(150,170,190))
for i,f in enumerate(fs):
    a=np.fromfile(f,np.uint8)[:2048*2048*4].reshape(2048,2048,4)[::-1].copy(); im=Image.fromarray(a,'RGBA').resize((380,380),Image.BOX); W.paste(im,(i%n*380,i//n*380),im); 
W.save(out)
