import numpy as np
from PIL import Image, ImageFilter
rng=np.random.default_rng(7)
W,H=800,600
def noise(scale):
    small=rng.random((H//scale+2,W//scale+2))
    im=Image.fromarray((small*255).astype(np.uint8)).resize((W,H),Image.BICUBIC)
    return np.asarray(im).astype(np.float32)/255
def fbm(oct=(64,24,8,3),w=(0.5,0.25,0.15,0.1)):
    return sum(noise(s)*k for s,k in zip(oct,w))
def colorize(t,stops):
    t=np.clip(t,0,1);out=np.zeros((H,W,3),np.float32)
    xs=[s[0] for s in stops];cs=np.array([s[1] for s in stops],np.float32)
    for c in range(3):out[...,c]=np.interp(t,xs,cs[:,c])
    return out
def vign(a,k=0.55):
    y,x=np.mgrid[0:H,0:W];d=np.sqrt(((x-W/2)/(W/2))**2+((y-H/2)/(H/2))**2)
    return a*(1-k*np.clip(d-0.3,0,1)[...,None])
def save(a,name):Image.fromarray(np.clip(a,0,255).astype(np.uint8)).save(f'/tmp/boards/img/{name}.jpg',quality=88)
# leaf: dark twisted leaves
t=fbm();streak=noise(6)
leaf=colorize(t*0.8+streak*0.25,[(0.2,(20,14,8)),(0.45,(62,40,20)),(0.6,(110,74,36)),(0.75,(150,110,60))])
save(vign(leaf),'leaf')
# water ripples
y,x=np.mgrid[0:H,0:W];r=np.sqrt((x-520)**2+(y-260)**2)
rip=(np.sin(r/9+fbm()*6)*0.5+0.5)*0.35+fbm()*0.65
save(vign(colorize(rip,[(0.2,(18,34,40)),(0.5,(52,86,92)),(0.7,(120,156,152)),(0.85,(214,226,218))]),0.4),'water')
# ember / charcoal
t=fbm((40,16,6,2));glow=np.exp(-((x-360)**2+(y-380)**2)/(2*160**2))
em=colorize(t*0.7+glow*0.5,[(0.15,(12,10,9)),(0.4,(40,32,28)),(0.6,(120,44,16)),(0.8,(230,120,40)),(0.95,(255,214,140))])
save(vign(em),'ember')
# celadon ceramic cup
t=fbm((120,40,12,4));cup=np.exp(-(((x-400)/260)**2+((y-330)/200)**2))
ce=colorize(t*0.3+cup*0.6,[(0.1,(228,222,206)),(0.4,(196,204,184)),(0.7,(140,160,138)),(0.95,(92,112,94))])
save(ce,'cup')
# tea liquor amber in bowl
bowl=np.exp(-(((x-400)/240)**2+((y-300)/240)**2)*2)
li=colorize(bowl*0.8+fbm()*0.2,[(0.1,(238,232,218)),(0.3,(200,180,150)),(0.55,(160,82,30)),(0.8,(110,42,14)),(1,(70,24,8))])
save(li,'liquor')
# hall / stage light (awards)
t=fbm((90,30,10,3));spot=np.exp(-((x-400)**2/(2*120**2)))*np.exp(-((y-120)**2)/(2*300**2))
ha=colorize(t*0.25+spot*0.8,[(0.05,(16,12,18)),(0.3,(48,26,30)),(0.6,(150,96,48)),(0.9,(244,214,160))])
save(vign(ha),'hall')
# deer / art ochre paper with ink circle
t=fbm((100,30,8,2));ring=np.abs(np.sqrt((x-400)**2+(y-300)**2)-200)
ink=np.exp(-ring**2/(2*14**2))
art=colorize(t*0.4+0.45,[(0.4,(226,206,170)),(0.7,(204,168,110)),(1,(176,128,60))])*(1-ink[...,None]*0.75)
save(art,'deer')
# misty mountain (storage / old tea)
grad=y/H;m=fbm((160,60,20,5))
mt=colorize(grad*0.6+m*0.4,[(0.2,(210,214,206)),(0.45,(150,160,150)),(0.65,(84,98,88)),(0.9,(36,44,38))])
save(mt,'mist')
# cake of puerh: round pressed
cake=np.sqrt((x-400)**2+(y-300)**2)<230;t=fbm((30,12,5,2))
ck=colorize(t,[(0.2,(40,26,14)),(0.5,(96,64,32)),(0.8,(150,112,64))])
bg=colorize(fbm((200,80,30,8))*0.4+0.5,[(0.4,(232,226,212)),(1,(210,200,182))])
save(np.where(cake[...,None],ck,bg),'cake')
# hands/people warm bokeh (social tea)
b=np.zeros((H,W),np.float32)
for i in range(40):
    cx,cy,rr=rng.integers(0,W),rng.integers(0,H),rng.integers(20,70);b+=np.exp(-((x-cx)**2+(y-cy)**2)/(2*rr**2))*rng.random()
so=colorize(np.clip(b*0.5+fbm()*0.2,0,1),[(0.05,(30,22,16)),(0.3,(90,58,30)),(0.6,(200,140,70)),(0.9,(255,226,170))])
save(so,'social')
print('ok')
