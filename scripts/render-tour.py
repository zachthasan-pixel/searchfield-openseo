"""Render the original captioned SearchfieldSEO walkthrough with Pillow and FFmpeg.

Run with Python 3 and Pillow on a system with FFmpeg and common system fonts.
Optional environment variables SEARCHFIELD_SANS, SEARCHFIELD_BOLD, SEARCHFIELD_SERIF
and SEARCHFIELD_MONO set the paths to alternative local fonts.
"""
from functools import lru_cache
from pathlib import Path
import math
import os
import subprocess
import sys
from PIL import Image, ImageDraw, ImageFont

OUT = Path(__file__).resolve().parent
W, H, FPS = 1280, 720, 24
DURATION = 26
IVORY, FOREST, INK = "#F7F4E9", "#123C34", "#173E34"
FADED, LINE, CLAY, MINT = "#596D61", "#CFD8C8", "#AB542E", "#C3EDB8"
SANS = "/usr/share/fonts/truetype/open-sans/OpenSans-Regular.ttf"
BOLD = "/usr/share/fonts/truetype/open-sans/OpenSans-Semibold.ttf"
SERIF = "/usr/share/fonts/opentype/urw-base35/P052-Roman.otf"
MONO = "/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf"
FONTS = dict(sans=SANS,bold=BOLD,serif=SERIF,mono=MONO)
CUES = [
 (0,3,"In Search Console, export the Queries table as a CSV."),
 (3,6.5,"Import the file, preview the rows, then choose Use this export."),
 (6.5,9.5,"Open Keyword Explorer and sort by opportunity."),
 (9.5,13,"This query has 6,840 impressions and an average position of 8.4."),
 (13,16,"Open the query to inspect its clicks, position and click-through rate."),
 (16,19.5,"Choose Save to brief to keep the query and its evidence together."),
 (19.5,22.5,"Open Saved Brief and enter the goal for your editor."),
 (22.5,26,"Choose Download brief for an editable Markdown file."),
]
STAGES = ["Import your queries", "Choose a search opportunity", "Save the evidence", "Download your brief"]
@lru_cache(maxsize=None)
def font(size, kind):
    path = os.getenv("SEARCHFIELD_"+kind.upper(), FONTS[kind])
    if not Path(path).is_file():
        path = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
    return ImageFont.truetype(path,size)

def txt(d, x,y, s, size=24, c=INK,k="sans", anchor="lt"):
    d.text((x,y),str(s),font=font(size,k),fill=c,anchor=anchor)

def rounded(d, xy, fill, r=12, outline=None, width=1):
    d.rounded_rectangle(xy,radius=r,fill=fill,outline=outline,width=width)

def line(d,xy,fill=LINE,w=2):
    d.line(xy,fill=fill,width=w,joint="curve")

def smooth(t):
    t=max(0,min(1,t)); return t*t*(3-2*t)

def icon(d,x,y,k,color=INK,s=1):
    def pts(p): return [(x+a*s,y+b*s) for a,b in p]
    w=max(2,int(2.8*s))
    if k=="file":
        line(d,pts([(1,0),(15,0),(23,8),(23,27),(1,27),(1,0)]),color,w)
        line(d,pts([(15,0),(15,8),(23,8)]),color,w)
        for yy in (14,19): line(d,pts([(6,yy),(18,yy)]),color,w)
    if k=="book": line(d,pts([(3,0),(22,0),(22,28),(13,22),(3,28),(3,0)]),color,w)
    if k=="tick": line(d,pts([(0,13),(8,21),(24,3)]),color,w)
    if k=="down": 
        line(d,pts([(12,0),(12,19),(5,12)]),color,w);line(d,pts([(12,19),(19,12)]),color,w);line(d,pts([(1,21),(1,27),(23,27),(23,21)]),color,w)

def brand(d,x,y,c=FOREST):
    for n in range(3):
        pts=[]
        for j in range(31):
            a=j*2*math.pi/30
            rad=(13-3.4*n)*(1+.12*math.sin(3*a+.4)+.07*math.cos(2*a))
            pts.append((x+rad*math.cos(a),y+.78*rad*math.sin(a)))
        line(d,pts,c,2)
    txt(d,x+23,y+1,"SearchfieldSEO",23,c,"bold","lm")

def contours(d,cx,cy,r,steps,col):
    for j in range(steps):
        k=(j+1)/steps
        pts=[]
        for i in range(91):
            a=i*math.pi*2/90
            z=1+.13*math.cos(3*a+.7*k)+.06*math.sin(5*a-1.2*k)+.07*math.sin(2*a+.9*k)
            pts.append((cx+r*k*z*math.cos(a)+17*k,cy+r*.68*k*z*math.sin(a)-12*k))
        line(d,pts,col,1 if j%4 else 2)

def button(d,x,y,w,label,k=None,clicked=False):
    rounded(d,(x,y,x+w,y+50),MINT if clicked else FOREST,r=9)
    color=FOREST if clicked else "white"
    margin=17
    if k:
        icon(d,x+margin,y+13,k,color,.82);margin+=32
    txt(d,x+margin,y+25,label,22,color,"bold","lm")

def cursor(d,x,y,phase=None):
    if phase is not None and 0<=phase<=1:
        rad=8+phase*26
        d.ellipse((x-rad,y-rad,x+rad,y+rad),outline=CLAY,width=2)
    p=[(x,y),(x+2,y+27),(x+9,y+20),(x+15,y+31),(x+20,y+28),(x+14,y+17),(x+25,y+16)]
    d.polygon(p,fill="#E8AD7F",outline=INK,width=2)

def panel(d,title):
    rounded(d,(69,189,1211,558),"#FEFEFA",16,LINE,2)
    rounded(d,(70,190,1210,249),"#E9EFE3",15)
    d.rectangle((70,228,1210,248),fill="#E9EFE3")
    line(d,[(70,249),(1210,249)],LINE,2)
    txt(d,98,220,title,23,FOREST,"bold","lm")

def preview_cell(d,xy,top,bottom):
    x,y=xy;txt(d,x,y,top,19,FADED,"sans");txt(d,x,y+35,bottom,39,INK,"bold")

def scene(index,at):
    im=Image.new("RGB",(W,H),IVORY);d=ImageDraw.Draw(im)
    brand(d,79,55)
    txt(d,1209,54,"Studio walkthrough",18,FADED,"mono","rm")
    line(d,[(68,86),(1212,86)],LINE,2)
    txt(d,68,111,STAGES[index],56,INK,"serif")
    stage=["Import","Explore","Save","Export"][index]
    rounded(d,(1060,119,1210,157),"#E2EBDC",19)
    txt(d,1135,138,stage,20,INK,"bold","mm")
    if index==0:
        panel(d,"Import search queries")
        icon(d,101,285,"file",CLAY,1.6);txt(d,154,295,"Queries.csv",36,INK,"bold")
        txt(d,155,348,"Search Console export",23,FADED)
        line(d,[(655,280),(655,520)],LINE,2)
        txt(d,698,287,"Preview",27,INK,"bold")
        txt(d,698,344,"how to publish a field guide",29,INK)
        txt(d,698,393,"6,840 impressions",23,FADED)
        txt(d,698,431,"Average position 8.4",23,FADED)
        clicked=at>4.65
        button(d,98,463,221,("Use this export" if at>2.7 else "Preview import"),None,clicked)
        if at>2.7:
            icon(d,702,491,"tick",FOREST,.82);txt(d,733,501,"Rows ready to import",21,FOREST,"bold","lm")
        f=smooth((at-.65)/1.9)
        cursor(d,487-227*f,385+104*f,(at-4.65)/.55)
    elif index==1:
        panel(d,"Keyword explorer")
        txt(d,99,282,"Search query",21,FADED,"bold");txt(d,910,282,"Impressions",21,FADED,"bold","rt");txt(d,1181,282,"Avg. position",21,FADED,"bold","rt")
        entries=[("how to publish a field guide","6,840","8.4"),("independent publishing guide","5,280","7.2"),("book marketing for authors","4,120","5.6")]
        for i,(q,num,pos) in enumerate(entries):
            yy=328+63*i
            if not i and at>=1.1:
                rounded(d,(84,yy-10,1195,yy+43),"#DDEEDA",7)
            txt(d,100,yy,q,26,INK,"bold" if i==0 else "sans");txt(d,909,yy,num,26,INK,"mono","rt");txt(d,1179,yy,pos,26,INK,"mono","rt")
        txt(d,99,522,"Sort: Opportunity first",19,FADED,"mono")
        f=smooth((at-.25)/2);cursor(d,560-100*f,480-140*f,(at-4.1)/.55)
    elif index==2:
        panel(d,"Query details")
        txt(d,99,278,"how to publish a field guide",44,INK,"serif")
        preview_cell(d,(99,361),"Impressions","6,840");preview_cell(d,(395,361),"Clicks","142");preview_cell(d,(647,361),"Avg. position","8.4")
        line(d,[(343,355),(343,435)],LINE,2);line(d,[(586,355),(586,435)],LINE,2)
        txt(d,99,493,"Click-through rate  2.08%",23,FADED,"sans")
        ok=at>3.55;button(d,906,465,266,("Saved to brief" if ok else "Save to brief"),"tick" if ok else "book",ok)
        f=smooth((at-.65)/2.45);cursor(d,700+382*f,390+101*f,(at-3.55)/.55)
    else:
        panel(d,"Saved brief")
        txt(d,98,282,"Editorial goal",23,FADED,"bold")
        rounded(d,(98,323,1175,383),"#F4F6EF",8,LINE)
        goal="Update our independent publishing guide."
        typed=round(len(goal)*smooth((at-.1)/1.8))
        txt(d,115,352,goal[:typed]+("│" if typed<len(goal) else ""),29,INK,"sans","lm")
        txt(d,99,408,"how to publish a field guide",29,INK,"bold")
        txt(d,99,453,"6,840 impressions  ·  142 clicks  ·  Position 8.4",21,FADED)
        ok=at>3.65
        button(d,903,465,270,"Download brief","down",ok)
        if ok: txt(d,99,508,"searchfieldseo-editorial-brief.md",19,FOREST,"mono")
        f=smooth((at-1.15)/2.05);cursor(d,700+380*f,430+66*f,(at-3.65)/.55)
    return im

def poster():
    im=Image.new("RGB",(W,H),FOREST);d=ImageDraw.Draw(im)
    for i in range(0,1280,48): line(d,[(i,0),(i,720)],"#19473E",1)
    for j in range(0,720,48): line(d,[(0,j),(1280,j)],"#19473E",1)
    contours(d,994,434,406,38,"#2A5D50")
    brand(d,83,65,"#D8EAD1")
    txt(d,72,195,"From query",91,IVORY,"serif")
    txt(d,72,301,"to brief.",96,MINT,"serif")
    txt(d,78,501,"A SearchfieldSEO walkthrough",32,"#DBE6D7","sans")
    txt(d,79,568,"26 seconds  /  Captioned",21,"#BCCFBE","mono")
    card=Image.new("RGBA",(533,366));c=ImageDraw.Draw(card)
    rounded(c,(5,5,515,346),"#E6E7D7",12);rounded(c,(0,0,511,333),IVORY,12)
    txt(c,26,30,"Keyword explorer",27,INK,"bold")
    line(c,[(26,81),(484,81)],"#BECDBE",2)
    txt(c,26,111,"how to publish",43,FOREST,"serif")
    txt(c,26,164,"a field guide",43,FOREST,"serif")
    txt(c,26,245,"Impressions",20,FADED);txt(c,26,276,"6,840",34,INK,"bold")
    txt(c,263,245,"Avg. position",20,FADED);txt(c,263,276,"8.4",34,INK,"bold")
    card=card.rotate(-6,Image.Resampling.BICUBIC,expand=True)
    im.paste(card,(660,161),card)
    d=ImageDraw.Draw(im);rounded(d,(802,527,1189,603),MINT,12)
    icon(d,824,548,"book",FOREST,1.1);txt(d,875,564,"Saved brief",34,INK,"bold","lm")
    im.save(OUT/"query-to-brief.webp","WEBP",quality=85,method=6)

def timestamp(t):
    return f"00:00:{int(t):02d}.{int(round((t%1)*1000)):03d}"

def render():
    poster()
    (OUT/"query-to-brief.vtt").write_text("WEBVTT\n\n"+"\n\n".join(f"{timestamp(a)} --> {timestamp(b)}\n{s}" for a,b,s in CUES)+"\n",encoding="utf8")
    cmd=["ffmpeg","-hide_banner","-loglevel","error","-y","-f","rawvideo","-pix_fmt","rgb24","-s",f"{W}x{H}","-r",str(FPS),"-i","-","-an","-c:v","libx264","-preset","veryfast","-crf","22","-pix_fmt","yuv420p","-threads","3","-movflags","+faststart",str(OUT/"query-to-brief.mp4")]
    with subprocess.Popen(cmd,stdin=subprocess.PIPE) as proc:
        for i in range(DURATION*FPS):
            t=i/FPS;idx=min(3,int(t/6.5));at=t-idx*6.5
            page=scene(idx,at)
            if idx and at<.32:
                page=Image.blend(scene(idx-1,6.49),page,smooth(at/.32))
            d=ImageDraw.Draw(page)
            d.rectangle((0,592,W,H),fill=FOREST)
            cue=next(s for a,b,s in CUES if a<=t<b)
            size=30
            while d.textlength(cue,font=font(size,"bold"))>1150:size-=1
            txt(d,640,651,cue,size,"#F5F4E9","bold","mm")
            d.rectangle((0,713,W,719),fill="#365C50")
            d.rectangle((0,713,round(W*t/DURATION),719),fill="#CC9670")
            proc.stdin.write(page.tobytes())
        proc.stdin.close()
        if proc.wait():raise RuntimeError("FFmpeg encoding failed")

if __name__=="__main__":
    render()
