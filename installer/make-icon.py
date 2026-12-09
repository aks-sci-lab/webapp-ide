# 웹앱제작기 아이콘: 보라색 둥근 네모 + 흰 창 + 칸 세 개 (레이아웃)
import sys
from PIL import Image, ImageDraw
S = 256
im = Image.new('RGBA', (S, S), (0, 0, 0, 0))
d = ImageDraw.Draw(im)
d.rounded_rectangle([8, 8, S - 8, S - 8], radius=56, fill=(91, 91, 214, 255))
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
