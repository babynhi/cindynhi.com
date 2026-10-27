import numpy as np, wave
sr=22050; dur=1.05; n=int(sr*dur); t=np.arange(n)/sr; rng=np.random.default_rng(3)
def interp(pts): xs,ys=zip(*pts); return np.interp(t,xs,ys)
# pitch: "m" hum, swoop up into a big OOO, gentle wobble, small drop at the end
f0=interp([(0,165),(0.1,185),(0.32,235),(0.6,225),(0.85,200),(1.05,180)])
f0=f0*(1+0.025*np.sin(2*np.pi*5.2*t)*np.clip((t-0.3)/0.4,0,1))*(1+0.004*rng.standard_normal(n))
ph=np.cumsum(f0/sr)%1.0
# Rosenberg glottal pulse
oq=0.6; tp=oq*0.66; g=np.where(ph<tp,0.5*(1-np.cos(np.pi*ph/tp)),np.where(ph<oq,np.cos(np.pi/2*(ph-tp)/(oq-tp)),0))
src=np.diff(g,prepend=0)  # radiation
src+=0.003*rng.standard_normal(n)
def reson(x,F,B):
    y=np.zeros_like(x); y1=y2=0.0
    for i in range(len(x)):
        r=np.exp(-np.pi*B[i]/sr); c=-r*r; b=2*r*np.cos(2*np.pi*F[i]/sr); a=1-b-c
        yi=a*x[i]+b*y1+c*y2; y[i]=yi; y2=y1; y1=yi
    return y
# formants: nasal "m" then rounded "oo" opening a little toward "ou"
F1=interp([(0,250),(0.09,260),(0.16,330),(0.45,400),(0.8,370),(1.05,330)])
F2=interp([(0,1050),(0.09,1000),(0.16,820),(0.45,880),(0.8,830),(1.05,800)])
F3=interp([(0,2200),(1.05,2350)])
B1=interp([(0,90),(0.12,70),(1.05,70)]); B2=np.full(n,110.0); B3=np.full(n,170.0)
y=reson(src,F1,B1); y=reson(y,F2,B2); y=reson(y,F3,B3)
# keep the nasal hum dark: blend in a lowpassed copy during "m"
nas=np.clip(1-(t-0.08)/0.08,0,1)
lp=np.convolve(y,np.ones(9)/9,'same'); y=nas*lp+(1-nas)*y
amp=interp([(0,0),(0.03,0.35),(0.1,0.4),(0.2,1),(0.75,0.95),(0.95,0.4),(1.05,0)])
y*=amp; y/=np.max(np.abs(y))*1.12
w=wave.open('cartoon-moo.wav','wb'); w.setnchannels(1); w.setsampwidth(2); w.setframerate(sr); w.writeframes((y*32767).astype('<i2').tobytes()); w.close()
