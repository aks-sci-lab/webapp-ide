# 웹앱제작기 아이콘: 보라색 둥근 네모 + 흰 창 + 칸 세 개 (레이아웃)
# python3 make-icon.py 출력.ico [ai]  — ai 를 주면 💻 "AI 연결" 아이콘 (흰 노트북 + 이어진 점 둘)
import sys
from PIL import Image, ImageDraw
S = 256
im = Image.new('RGBA', (S, S), (0, 0, 0, 0))
d = ImageDraw.Draw(im)
d.rounded_rectangle([8, 8, S - 8, S - 8], radius=56, fill=(91, 91, 214, 255))
if len(sys.argv) > 2 and sys.argv[2] == 'ai':
    d.rounded_rectangle([52, 62, S - 52, 166], radius=12, fill=(255, 255, 255, 255))
    d.rounded_rectangle([64, 74, S - 64, 154], radius=6, fill=(91, 91, 214, 50))
    d.rounded_rectangle([34, 172, S - 34, 192], radius=8, fill=(255, 255, 255, 255))
    d.rectangle([100, 108, 156, 120], fill=(18, 165, 148, 255))
    d.ellipse([80, 94, 120, 134], fill=(18, 165, 148, 255))
    d.ellipse([136, 94, 176, 134], fill=(247, 107, 21, 255))
else:
    d.rounded_rectangle([44, 56, S - 44, S - 56], radius=18, fill=(255, 255, 255, 255))
    d.rectangle([44, 56 + 18, S - 44, 92], fill=(255, 255, 255, 255))
    for i, c in enumerate([(229, 72, 77), (246, 166, 35), (70, 167, 88)]):
        d.ellipse([60 + i * 24, 66, 76 + i * 24, 82], fill=c + (255,))
    d.rectangle([44, 96, S - 44, 100], fill=(91, 91, 214, 60))
    d.rounded_rectangle([60, 112, 120, 184], radius=8, fill=(91, 91, 214, 200))
    d.rounded_rectangle([132, 112, 196, 142], radius=8, fill=(18, 165, 148, 220))
    d.rounded_rectangle([132, 154, 196, 184], radius=8, fill=(247, 107, 21, 220))
im.save(sys.argv[1], sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])
im.save(sys.argv[1].replace('.ico', '.png'))
