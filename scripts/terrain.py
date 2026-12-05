"""Render the studio's original illustrative search landscape."""
from pathlib import Path
import math
import numpy as np
from PIL import Image, ImageDraw

W, H = 1280, 790
S = 2
im = Image.new("RGBA", (W*S,H*S), (0,0,0,0))
draw = ImageDraw.Draw(im)
N=91
grid=np.linspace(0,1,N)
def shape(u,v):
    def hill(cx,cy,sx,sy,amplitude):
        return amplitude*math.exp(-(((u-cx)/sx)**2+((v-cy)/sy)**2))
    base=hill(.51,.51,.14,.22,1.18)+hill(.71,.36,.155,.16,.78)+hill(.27,.61,.12,.16,.52)+hill(.51,.73,.19,.11,.52)+hill(.28,.30,.10,.13,.28)
    ridges= .085*math.sin(32*u+11*v)+.052*math.sin(42*v-8*u)+.032*math.sin(57*u+28*v)+.065*math.cos(20*v-15*u)
    return base*(1+ridges)+hill(.53,.53,.38,.34,.19)
def project(u,v,z):
    return ((640+(u-v)*565)*S,(487+(u+v-1)*240-z*223)*S)
Z=np.array([[shape(u,v) for v in grid] for u in grid])
P=[[project(u,v,Z[i,j]) for j,v in enumerate(grid)] for i,u in enumerate(grid)]
for i in range(N-1):
    for j in range(N-1):
        z=Z[i,j]
        slope=np.clip((Z[i+1,j]-z)*9-(Z[i,j+1]-z)*2+.25,-.12,1.)
        t=min(1,z*.60+slope*.22)
        cd=(int(12+58*t),int(44+125*t),int(47+95*t),247)
        p=[P[i][j],P[i+1][j],P[i+1][j+1],P[i][j+1]]
        draw.polygon(p,fill=cd)
        line=(int(39+125*t),int(102+128*t),int(91+121*t),255)
        draw.line(p+[p[0]], fill=line,width=1 if z<.25 else 2)
        if z>.22 and (i+j)%2==0:
            draw.line([p[0],p[2]],fill=(int(34+90*t),int(83+99*t),int(73+97*t),255),width=1)
for a,b in [((0,1),(1,1)),((1,0),(1,1)),((0,0),(0,1)),((0,0),(1,0))]:
    draw.line([project(*a,0),project(*b,0)],fill=(91,171,141,240),width=2)
im=im.resize((W,H),Image.Resampling.LANCZOS)
out=Path(__file__).resolve().parents[1]/"dist/assets/terrain.webp"
im.save(out,quality=91,method=6)
for name,u,v in [('Guides',.51,.51),('Publishing',.72,.36),('Workshops',.27,.61)]:
    x,y=project(u,v,shape(u,v));print(name,round(100*x/S/W,2),round(100*y/S/H,2))
