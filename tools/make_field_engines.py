"""Build field-recording engine loops and write their manifest and provenance.

Usage: python tools/make_field_engines.py <source-directory> <output-directory> [engine]
Requires FFmpeg, NumPy and SciPy. See game/assets/audio/CREDITS.md for sources.
"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import subprocess
import wave

import numpy as np
from scipy.signal import butter,sosfiltfilt,iirnotch,filtfilt
from scipy.ndimage import gaussian_filter1d
from scipy.interpolate import CubicSpline
SR=44100
MAS='Maserati_GranTurismo_S_Exhaust.ogg';BMW='WWS_Policemotorbike8211engine.ogg';D3='WWS_MotorcycleTOMOSColibrispecialD-3.ogg'
TRK='G14-25-Truck_Idling_and_Stop.flac';PR='G03-15-Proctor_Light_Plane_Idles_and_Taxis.flac';PT='G03-12-Proctor_Light_Plane_Takes_Off.flac'
DR='WWS_SaabJ35DDrakenstartengineandtaxiing.ogg';AB='G10-02-Constant_Jet_Noise.flac';AL='G10-01-Jet_Starts_then_Stops..flac'
# kind: [name, file, start, end, line Hz at start, line Hz at end, rpm per line Hz, seconds of loop, highpass, options]
L={
 'sports':[('idle',MAS,4.0,7.6,56.5,56.5,15,1.25,30,dict(shelf=[800,8])),('low',MAS,54.4,55.4,100,115,15,.8,40,dict(shelf=[800,8])),('mid',MAS,31.3,32.2,165,175,15,.75,50,dict(shelf=[800,8])),('high',MAS,48.3,49.35,268,278,15,.85,60,dict(shelf=[800,8]))],
 'dirt':[('idle',D3,36,39,57,57,60,1.2,45,dict(shelf=[3500,-6])),('low',D3,4.7,6.6,82,83,60,1.2,60,dict(shelf=[3500,-6])),('mid',D3,64.8,65.8,125,135,60,.8,80,dict(shelf=[3500,-6])),('high',D3,33.3,34.7,152,160,60,1.1,90,dict(shelf=[3500,-6]))],
 'sport':[('idle',BMW,45.9,47.3,45,45,60,1.2,30,{}),('mid',BMW,27.5,31.5,66,66,60,1.25,40,{}),('high',BMW,20.5,21.4,84,87,60,.7,45,{})],
 'truck':[('idle',TRK,36.0,40.8,66,65.5,15,1.3,38,dict(hum=1,shelf=[500,6])),('low',TRK,28.3,30.4,80,75,15,1.3,40,dict(hum=1,shelf=[500,6])),('mid',TRK,11.8,14.0,98,103,15,1.3,45,dict(hum=1,shelf=[500,6])),('high',TRK,20,23.0,111,112,15,1.3,50,dict(hum=1,shelf=[500,6]))],
 'stunt':[('idle',PR,3.2,8.9,56,56,20,1.3,38,dict(hum=1,shelf=[600,4])),('low',PR,20.4,23.4,69,69,20,1.25,40,dict(hum=1,shelf=[600,4])),('mid',PR,15.6,18.0,88,89,20,1.3,45,dict(hum=1,shelf=[600,4])),('high',PT,11,14.6,117,114,20,1.3,45,dict(hum=1,shelf=[600,4],closeLayer=[PR,15.6,18.0,88,89]))],
 'jet':[('idle',DR,66,72,0,0,0,2.3,35,{}),('power',DR,105.4,109.4,2130,2110,0,2.3,35,{}),('burner',AB,20,30,0,0,0,2.3,30,dict(lowpass=2100))],
 'airliner':[('idle',AL,10,16,0,0,0,2.3,35,dict(shelf=[1100,-8])),('power',AL,62,68,0,0,0,2.3,35,dict(shelf=[1100,-8]))],
}
def load(p):
    b=subprocess.run(['ffmpeg','-v','error','-i',p,'-ac','2','-ar',str(SR),'-f','f32le','-'],capture_output=True,check=True).stdout
    x=np.frombuffer(b,'<f4').reshape(-1,2).astype(float); return x
def line(x,f0,f1,bw=.05):
    """follow one engine order: refine the expected straight line with an STFT peak, then smooth"""
    n=len(x);hop=int(.02*SR);w=int(min(.35,14/f0+.12)*SR);nf=1<<19;T=[];F=[]
    for c in range(w//2,n-w//2,hop):
        e=f0+(f1-f0)*c/n; z=np.abs(np.fft.rfft(x[c-w//2:c-w//2+w]*np.hanning(w),nf));a=int(e*(1-bw)*nf/SR);b=int(e*(1+bw)*nf/SR)+2
        T.append(c);F.append((a+np.argmax(z[a:b]))*SR/nf)
    F=gaussian_filter1d(np.array(F),3); return np.interp(np.arange(n),T,F),(min(F),max(F))
def kweight(x):
    z=np.fft.rfft(x);f=np.maximum(np.fft.rfftfreq(len(x),1/SR),1)
    g=(f*f/(f*f+38.**2))*(1+.585*(f/1500)**2/(1+(f/1500)**2)); return np.sqrt(np.mean(np.fft.irfft(z*g,len(x))**2))
def shelf(y,hz,db):
    z=np.fft.rfft(y);q=(np.fft.rfftfreq(len(y),1/SR)/hz)**2;return np.fft.irfft(z*(1+(10**(db/20)-1)*q/(1+q)),len(y))
def make(src,t0,t1,f0,f1,secs,hp,o):
    raw=load(src);s=raw[int(t0*SR):int(t1*SR)]
    pk=np.abs(s).max();cl=float(np.mean(np.abs(s)>=.985));assert cl<2e-5,f'clipped {os.path.basename(src)} {t0} {cl}'
    x=raw.mean(1); pad=int(.3*SR);i0=max(0,int(t0*SR)-pad);y=x[i0:int(t1*SR)+pad]
    if o.get('hum'):
        for h in (60,120,180): y=filtfilt(*iirnotch(h,45,SR),y)
    y=sosfiltfilt(butter(2,hp,'highpass',fs=SR,output='sos'),y)
    if o.get('lowpass'): y=sosfiltfilt(butter(4,o['lowpass'],'lowpass',fs=SR,output='sos'),y)
    a=int(t0*SR)-i0;y=y[a:a+int((t1-t0)*SR)];drift=None;f=None
    if f0:
        tr,drift=line(y,f0,f1);f=tr.mean()
        ph=np.concatenate([[0],np.cumsum(tr[:-1])/f]);m=int(ph[-1]);y=CubicSpline(ph,y)(np.arange(m))
    if o.get('closeLayer'):                                # same aircraft from close up, brought to the same engine speed
        fl,a0,a1,g0,g1=o['closeLayer'];c=load(os.path.dirname(src)+'/'+fl)[int(a0*SR):int(a1*SR)];assert np.mean(np.abs(c)>=.985)<2e-5
        c=c.mean(1)
        for h in (60,120,180): c=filtfilt(*iirnotch(h,45,SR),c)
        c=sosfiltfilt(butter(2,190,'highpass',fs=SR,output='sos'),c);tr2,_=line(c,g0,g1);ph=np.concatenate([[0],np.cumsum(tr2[:-1])/f])
        c=CubicSpline(ph,c)(np.arange(int(ph[-1])));n=min(len(c),len(y));y=y[:n]/np.std(y[:n])+.55*c[:n]/np.std(c[:n])
    if o.get('shelf'): y=shelf(y,*o['shelf'])
    v=sosfiltfilt(butter(3,min(900,8*f) if f else 900,'lowpass',fs=SR,output='sos'),y);env=np.sqrt(np.maximum(gaussian_filter1d(y*y,.18*SR,mode='nearest'),1e-9));y=y/env
    # whole engine cycles; join where the end already looks like the start
    n=int(secs*SR);cyc=SR/f if f else 0;xf=int(.09*SR if f else .35*SR);best=None
    lens=[round(k*cyc) for k in range(int(n*.72/cyc),int(n/cyc)+1)] if f else [n]
    for st in range(0,max(1,len(y)-n-xf-1),max(1,int(.02*SR))):
        for N in lens:
            for d in ((-60,-30,-15,-8,-4,-2,-1,0,1,2,4,8,15,30,60) if f else (0,)):
                M=N+d
                if st+M+xf>len(y): continue
                p,q=v[st:st+xf:4],v[st+M:st+M+xf:4];r=np.dot(p,q)/np.sqrt(np.dot(p,p)*np.dot(q,q))
                if best is None or r+.08*M/n>best[0]: best=(r+.08*M/n,r,st,M)
    _,ra,st,M=best;p,q=y[st:st+xf],y[st+M:st+M+xf];r=np.dot(p,q)/np.sqrt(np.dot(p,p)*np.dot(q,q));loop=y[st:st+M].copy();w=.5-.5*np.cos(np.pi*np.arange(xf)/xf);rr=max(0,r)
    loop[:xf]=(y[st+M:st+M+xf]*(1-w)+y[st:st+xf]*w)/np.sqrt((1-w)**2+w**2+2*rr*w*(1-w))
    return loop-loop.mean(),dict(peak=round(float(pk),3),clipped=cl,line=f and round(f,2),drift=drift and [round(float(v),1) for v in drift],join=round(float(r),3),joinLow=round(float(ra),3),startSec=round(t0+st/SR,2))
def main(dl,out,only=None):
    os.makedirs(out,exist_ok=True);man={};prov={};tot=0
    for k,rows in L.items():
        if only and k!=only: continue
        man[k]=[];prov[k]=[]
        for j,(name,file,t0,t1,f0,f1,mul,secs,hp,o) in enumerate(rows):
            y,info=make(f'{dl}/{file}',t0,t1,f0,f1,secs,hp,o)
            y*=.13/kweight(y);pk=np.abs(y).max()
            if pk>.89: y=np.where(np.abs(y)>.6,np.sign(y)*(.6+.29*np.tanh((np.abs(y)-.6)/.29)),y)
            rpm=round(info['line']*mul) if mul else j
            fn=f'{k}_{rpm}.wav' if mul else f'{k}_{name}.wav';d=np.round(y*32767).astype('<i2')
            with wave.open(f'{out}/{fn}','wb') as w: w.setnchannels(1);w.setsampwidth(2);w.setframerate(SR);w.writeframes(d.tobytes())
            b=os.path.getsize(f'{out}/{fn}');tot+=b;man[k].append(dict(file=f'recordings/{fn}',bytes=b,rpm=rpm))
            jump=abs(y[0]-y[-1])/np.percentile(np.abs(np.diff(y)),99.9)
            prov[k].append(dict(loop=fn,source=file,start=t0,end=t1,highpassHz=hp,**o,**info,sha256=hashlib.sha256(open(f'{dl}/{file}','rb').read()).hexdigest()))
            print(f'{fn:22s} {len(y)/SR:.2f}s {b//1024}KB srcpeak {info["peak"]} drift {info["drift"]} join r={info["join"]} low {info["joinLow"]} jump/p99.9 {jump:.2f} peak {pk:.2f}')
    print('total', tot)
    with open(f'{out}/build.json', 'w') as manifest:
        json.dump(dict(manifest=man, provenance=prov), manifest, indent=1)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument('sources', type=Path)
    parser.add_argument('output', type=Path)
    parser.add_argument('engine', nargs='?', choices=L)
    args = parser.parse_args()
    main(args.sources, args.output, args.engine)
