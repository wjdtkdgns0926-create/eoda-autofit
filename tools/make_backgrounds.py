"""완성 이미지용 배경을 코드로 그린다 (외부 사진 없음). 결과: samples/finished/sources/
사용: python3 tools/make_backgrounds.py   (Pillow 필요)
"""
import math, random, pathlib
from PIL import Image, ImageDraw, ImageFilter
OUT = pathlib.Path(__file__).resolve().parent.parent / 'samples' / 'finished' / 'sources'
OUT.mkdir(parents=True, exist_ok=True)
random.seed(7)

def vgrad(w,h,stops):
    im=Image.new('RGB',(w,h)); d=ImageDraw.Draw(im)
    for y in range(h):
        t=y/(h-1)
        for i in range(len(stops)-1):
            t0,c0=stops[i]; t1,c1=stops[i+1]
            if t0<=t<=t1:
                k=(t-t0)/(t1-t0); d.line([(0,y),(w,y)],fill=tuple(int(c0[j]+(c1[j]-c0[j])*k) for j in range(3))); break
    return im

def hills(im, layers):
    d=ImageDraw.Draw(im); w,h=im.size
    for base,amp,freq,phase,col in layers:
        pts=[(0,h)]+[(x, base*h + amp*h*math.sin(x/w*freq*math.pi*2+phase) + amp*0.4*h*math.sin(x/w*freq*5.3+phase*2)) for x in range(0,w+1,8)]+[(w,h)]
        d.polygon(pts,fill=col)

# 아침 하늘 + 해 + 언덕 (1:1)
a=vgrad(2160,2160,[(0,(255,183,120)),(0.55,(255,226,170)),(1,(255,240,210))])
glow=Image.new('L',a.size,0); ImageDraw.Draw(glow).ellipse([780,700,1380,1300],fill=255); glow=glow.filter(ImageFilter.GaussianBlur(120))
a.paste(Image.new('RGB',a.size,(255,250,225)),(0,0),glow)
ImageDraw.Draw(a).ellipse([900,820,1260,1180],fill=(255,140,70))
hills(a,[(0.70,0.04,1.2,0.5,(120,170,110)),(0.78,0.035,1.7,2.0,(80,140,95)),(0.88,0.03,2.3,4.0,(50,105,80))])
a.save(OUT/'bg-morning.png')

# 밤하늘 + 별 + 산 (4:5)
b=vgrad(2160,2700,[(0,(12,18,48)),(0.6,(48,40,96)),(1,(120,70,110))])
d=ImageDraw.Draw(b)
for _ in range(500):
    x,y=random.randrange(2160),random.randrange(1700); r=random.choice([1,1,2,2,3]); v=random.randint(160,255)
    d.ellipse([x-r,y-r,x+r,y+r],fill=(v,v,min(255,v+20)))
d.ellipse([1500,320,1760,580],fill=(245,240,215))
hills(b,[(0.66,0.07,0.9,1.0,(40,35,80)),(0.76,0.05,1.4,3.0,(28,25,58)),(0.88,0.04,2.0,5.0,(16,14,36))])
b.save(OUT/'bg-night.png')

# 추상 색 덩어리 (9:16)
c=vgrad(2160,3840,[(0,(255,94,98)),(0.5,(255,153,102)),(1,(255,206,120))])
lay=Image.new('RGB',c.size,(0,0,0)); m=Image.new('L',c.size,0); dm=ImageDraw.Draw(m); dl=ImageDraw.Draw(lay)
for (x,y,r,col) in [(300,600,700,(120,80,255)),(1900,1500,800,(60,200,190)),(600,3200,900,(255,240,120)),(1800,3500,600,(255,90,160))]:
    dl.ellipse([x-r,y-r,x+r,y+r],fill=col); dm.ellipse([x-r,y-r,x+r,y+r],fill=170)
m=m.filter(ImageFilter.GaussianBlur(160)); c.paste(lay,(0,0),m)
c.save(OUT/'bg-abstract.png')

# 동그란 배지 (투명 PNG, 이미지 레이어용)
g=Image.new('RGBA',(800,800),(0,0,0,0)); dg=ImageDraw.Draw(g)
dg.ellipse([20,20,780,780],fill=(255,255,255,255)); dg.ellipse([70,70,730,730],fill=(255,94,98,255))
for i in range(12):
    t=i/12*math.pi*2; dg.ellipse([400+260*math.cos(t)-28,400+260*math.sin(t)-28,400+260*math.cos(t)+28,400+260*math.sin(t)+28],fill=(255,240,200,255))
g.save(OUT/'badge.png')
print('saved to', OUT)
