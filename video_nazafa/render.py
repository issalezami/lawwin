#!/usr/bin/env python3
"""يرسم فيديو كرتوني لطفل خليجي في الحديقة يتكلم عن النظافة.

- الخلفية: صورة الحديقة (assets/garden.png)
- الطفل: مرسوم بالكود، فمه يتحرك حسب شدة الصوت، يرمش ويتحرك بإشارات مرتبطة بالكلام
- الترجمة: عبارات عربية متزامنة مع توقيت الكلمات
الإخراج: frames تُمرَّر مباشرة إلى ffmpeg ثم تُدمج مع الصوت والموسيقى.
"""
import math
import subprocess
import sys
import wave

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

W, H, FPS = 1280, 720, 25
PRE = 0.6                    # ثواني قبل بداية الكلام
VOICE_LEN = 29.76
OUTRO = 3.2
TOTAL = PRE + VOICE_LEN + OUTRO
NFRAMES = int(TOTAL * FPS)

FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"

# ---------- ألوان ----------
SKIN = (205, 150, 105)
SKIN_D = (170, 115, 78)
HAIR = (43, 27, 18)
ROBE = (250, 250, 246)
LINE = (120, 128, 140)
MOUTH = (110, 30, 35)
TONGUE = (235, 120, 125)

# ---------- العبارات (بتوقيت الصوت) ----------
PHRASES = [
    (0.10, 3.52, "هلا والله! أنا سالم، وهذي حديقتنا الحلوة!"),
    (3.80, 7.52, "تشوفون شكثر هي نظيفة؟ لأن كلنا نحافظ عليها."),
    (7.60, 11.60, "النظافة وايد مهمة، تحمينا من الجراثيم والأمراض،"),
    (11.65, 13.84, "وتخلّي المكان حلو ويونّس."),
    (13.92, 16.80, "عشان جذي، لا تذبّون الأوساخ على الأرض،"),
    (16.84, 18.96, "حطّوها في سلّة المهملات."),
    (19.00, 23.92, "وتذكّرون، اغسلوا يدينكم بالماي والصابون قبل الأكل وبعده."),
    (24.10, 25.70, "النظافة من الإيمان!"),
    (25.90, 29.80, "يالله، خلّونا نخلّي ديرتنا دوم نظيفة وحلوة!"),
]

# ---------- مكان الطفل على الشاشة ----------
BOY_X, BOY_FEET_Y = 360, 615     # منتصف القدمين
SCALE = 0.86                      # حجم الطفل
SS = 2                            # supersampling للنعومة
BOX_W, BOX_H, OX, OY = 520, 600, 80, 40   # صندوق الرسم المحلي (وحدات 1x)


def load_envelope(path):
    with wave.open(path) as w:
        sr, n, ch = w.getframerate(), w.getnframes(), w.getnchannels()
        data = np.frombuffer(w.readframes(n), dtype=np.int16).astype(np.float32)
    if ch > 1:
        data = data.reshape(-1, ch).mean(axis=1)
    hop = sr / FPS
    nf = int(len(data) / hop) + 1
    env = np.zeros(nf)
    win = int(sr * 0.04)
    for i in range(nf):
        c = int(i * hop)
        seg = data[max(0, c - win // 2): c + win // 2]
        env[i] = np.sqrt(np.mean(seg ** 2)) if len(seg) else 0
    env /= np.percentile(env, 95) + 1e-6
    env = np.clip(env, 0, 1.2) ** 0.8
    # تنعيم بسيط
    k = np.array([0.25, 0.5, 0.25])
    env = np.convolve(env, k, mode="same")
    return env


def smoothstep(a, b, t):
    x = min(1, max(0, (t - a) / (b - a)))
    return x * x * (3 - 2 * x)


def arm_targets(t):
    """زوايا الذراعين (يسار الشاشة، يمين الشاشة) بالدرجات.
    0 = متدلية للأسفل، موجب = للخارج/للأعلى، سالب = للداخل نحو الجسم."""
    v = t - PRE
    idle = (14, 14)
    if -0.6 <= v < 2.2:                       # تلويح "هلا والله"
        return (150 + 22 * math.sin(t * 9), 14)
    if 3.8 <= v < 5.8:                        # "تشوفون" يفتح يديه
        return (70, 70)
    if 7.6 <= v < 9.4:                        # "النظافة وايد مهمة" يرفع يده
        return (14, 135 + 6 * math.sin(t * 6))
    if 14.8 <= v < 19.0:                      # يأشر على سلة المهملات
        return (14, 92 + 4 * math.sin(t * 5))
    if 19.9 <= v < 23.9:                      # غسل اليدين
        return (-38 + 7 * math.sin(t * 14), -38 - 7 * math.sin(t * 14))
    if 24.1 <= v < 25.8:                      # يد على الصدر
        return (-55, 14)
    if 25.9 <= v < 29.9:                      # "يالله" فرحان
        return (140 + 10 * math.sin(t * 8), 140 + 10 * math.sin(t * 8 + 1))
    if v >= 30.2:                             # تلويح الختام
        return (14, 150 + 22 * math.sin(t * 9))
    return idle


def draw_arm(d, shoulder, ang, side, k):
    """side = -1 يسار الشاشة، +1 يمين الشاشة"""
    a = math.radians(ang)
    L = 118
    sx, sy = shoulder
    hx = sx + side * math.sin(a) * L
    hy = sy + math.cos(a) * L
    P = lambda x, y: ((x + OX) * k, (y + OY) * k)
    d.line([P(sx, sy), P(hx, hy)], fill=LINE, width=int(40 * k))
    d.line([P(sx, sy), P(hx, hy)], fill=ROBE, width=int(33 * k))
    for (x, y, r, c) in [(sx, sy, 20, LINE), (sx, sy, 16.5, ROBE),
                         (hx, hy, 20, SKIN_D), (hx, hy, 17, SKIN)]:
        cx, cy = P(x, y)
        d.ellipse([cx - r * k, cy - r * k, cx + r * k, cy + r * k], fill=c)
    return hx, hy


def draw_boy(t, mouth_open, blink):
    k = SS
    img = Image.new("RGBA", (BOX_W * k, BOX_H * k), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    P = lambda x, y: ((x + OX) * k, (y + OY) * k)

    def ell(cx, cy, rx, ry, **kw):
        x0, y0 = P(cx - rx, cy - ry)
        x1, y1 = P(cx + rx, cy + ry)
        d.ellipse([x0, y0, x1, y1], **kw)

    # القدمين (نعال)
    ell(145, 503, 30, 11, fill=(90, 60, 40))
    ell(215, 503, 30, 11, fill=(90, 60, 40))

    # الدشداشة
    robe = [P(118, 255), P(242, 255), P(268, 498), P(92, 498)]
    d.polygon(robe, fill=ROBE, outline=LINE, width=int(3 * k))
    # ظل خفيف على جانب الدشداشة
    d.polygon([P(225, 262), P(242, 255), P(268, 498), P(240, 498)], fill=(232, 234, 236))
    # فتحة الرقبة والأزارير
    d.line([P(180, 258), P(180, 330)], fill=LINE, width=int(2 * k))
    for y in (275, 298, 321):
        ell(186, y, 3.2, 3.2, fill=(200, 200, 205))
    # ياقة
    ell(180, 255, 34, 11, fill=ROBE, outline=LINE, width=int(3 * k))

    # الرقبة
    d.rectangle([P(165, 232), P(195, 252)], fill=SKIN_D)

    # الذراعين
    la, ra = draw_boy.arms
    draw_arm(d, (122, 272), la, -1, k)
    draw_arm(d, (238, 272), ra, +1, k)
    draw_boy.hands = None

    # الرأس
    ell(92, 168, 17, 21, fill=SKIN_D)
    ell(268, 168, 17, 21, fill=SKIN_D)
    ell(180, 160, 88, 86, fill=SKIN)
    # الشعر
    x0, y0 = P(90, 68)
    x1, y1 = P(270, 230)
    d.chord([x0, y0, x1, y1], 180, 360, fill=HAIR)
    for i, bx in enumerate(range(102, 262, 26)):
        d.polygon([P(bx, 145), P(bx + 26, 145), P(bx + 13, 168 - (i % 2) * 8)], fill=HAIR)
    ell(180, 92, 70, 28, fill=HAIR)

    # الحواجب
    for ex in (148, 212):
        x0, y0 = P(ex - 18, 128)
        x1, y1 = P(ex + 18, 148)
        d.arc([x0, y0, x1, y1], 200, 340, fill=HAIR, width=int(5 * k))

    # العيون
    for ex in (148, 212):
        ry = 2.5 if blink else 19
        ell(ex, 172, 16, ry, fill=(255, 255, 255), outline=(60, 40, 30), width=int(2 * k))
        if not blink:
            ell(ex + 1, 175, 10, 11, fill=(45, 30, 22))
            ell(ex + 4, 170, 3.8, 3.8, fill=(255, 255, 255))

    # الخدود
    cheek = Image.new("RGBA", img.size, (0, 0, 0, 0))
    cd = ImageDraw.Draw(cheek)
    for cx in (122, 238):
        x0, y0 = P(cx - 16, 196)
        x1, y1 = P(cx + 16, 214)
        cd.ellipse([x0, y0, x1, y1], fill=(240, 110, 110, 90))
    img.alpha_composite(cheek)
    d = ImageDraw.Draw(img)

    # الأنف
    x0, y0 = P(172, 184)
    x1, y1 = P(188, 200)
    d.arc([x0, y0, x1, y1], 20, 160, fill=SKIN_D, width=int(3 * k))

    # الفم
    m = float(np.clip(mouth_open, 0, 1))
    if m < 0.08:
        x0, y0 = P(158, 205)
        x1, y1 = P(202, 232)
        d.arc([x0, y0, x1, y1], 20, 160, fill=MOUTH, width=int(4 * k))
    else:
        mw, mh = 19 + 6 * m, 4 + 16 * m
        ell(180, 222, mw, mh, fill=MOUTH)
        ell(180, 222 + mh * 0.5, mw * 0.6, mh * 0.45, fill=TONGUE)
        d.rectangle([P(180 - mw * 0.6, 222 - mh), P(180 + mw * 0.6, 222 - mh + 4)], fill=(255, 255, 255))
    return img


def draw_star(d, cx, cy, r, color):
    pts = []
    for i in range(8):
        a = i * math.pi / 4
        rr = r if i % 2 == 0 else r * 0.28
        pts.append((cx + rr * math.cos(a), cy + rr * math.sin(a)))
    d.polygon(pts, fill=color)


def text_box(frame, text, cx, cy, size, fg=(255, 255, 255), bg=(20, 60, 40, 170), pad=(28, 14)):
    font = ImageFont.truetype(FONT, size)
    ov = Image.new("RGBA", frame.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(ov)
    bbox = d.textbbox((0, 0), text, font=font, direction="rtl", language="ar")
    while bbox[2] - bbox[0] > W - 220 and size > 18:
        size -= 2
        font = ImageFont.truetype(FONT, size)
        bbox = d.textbbox((0, 0), text, font=font, direction="rtl", language="ar")
    tw, th = bbox[2] - bbox[0], bbox[3] - bbox[1]
    half = tw / 2 + pad[0]
    cx = min(max(cx, half + 20), W - half - 20)
    x0, y0 = cx - tw / 2 - pad[0], cy - th / 2 - pad[1]
    x1, y1 = cx + tw / 2 + pad[0], cy + th / 2 + pad[1] + 6
    d.rounded_rectangle([x0, y0, x1, y1], radius=22, fill=bg)
    d.text((cx - tw / 2 - bbox[0], cy - th / 2 - bbox[1]), text, font=font, fill=fg,
           direction="rtl", language="ar", stroke_width=2, stroke_fill=(0, 0, 0))
    frame.alpha_composite(ov)


def main():
    bg = Image.open("assets/garden.png").convert("RGBA").resize((W, H))
    env = load_envelope("assets/voice_child.wav")
    rng = np.random.default_rng(7)
    sparkles = [(rng.uniform(560, 1250), rng.uniform(200, 560), rng.uniform(0, 1)) for _ in range(10)]
    bubbles = [(rng.uniform(-60, 60), rng.uniform(0, 4), rng.uniform(6, 15)) for _ in range(26)]

    ff = subprocess.Popen(
        ["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgba",
         "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-", "-c:v", "libx264", "-preset", "medium",
         "-crf", "18", "-pix_fmt", "yuv420p", "build/video_only.mp4"],
        stdin=subprocess.PIPE)

    arms = np.array([14.0, 14.0])
    blink_times = set()
    tb = 1.2
    while tb < TOTAL:
        blink_times.add(int(tb * FPS)); blink_times.add(int(tb * FPS) + 1)
        tb += rng.uniform(2.4, 4.2)

    for f in range(NFRAMES):
        t = f / FPS
        v = t - PRE
        # خلفية مع زوم بطيء متمركز عند قدمي الطفل
        z = 1.0 + 0.045 * (t / TOTAL)
        zw, zh = int(W * z), int(H * z)
        big = bg.resize((zw, zh), Image.BILINEAR)
        ax, ay = BOY_X / W, BOY_FEET_Y / H
        left = int((zw - W) * ax)
        top = int((zh - H) * ay)
        frame = big.crop((left, top, left + W, top + H))

        # سلة المهملات: هالة وسهم أثناء "حطوها في سلة المهملات"
        if 16.6 <= v < 19.4:
            a = smoothstep(16.6, 17.0, v) * (1 - smoothstep(19.0, 19.4, v))
            ov = Image.new("RGBA", frame.size, (0, 0, 0, 0))
            d = ImageDraw.Draw(ov)
            pulse = 8 * math.sin(t * 8)
            cx = BOY_X + (1212 - BOY_X) * z
            cy = BOY_FEET_Y + (478 - BOY_FEET_Y) * z
            for r, al in ((112 + pulse, 70), (98 + pulse, 110)):
                d.ellipse([cx - r * 0.75, cy - r, cx + r * 0.75, cy + r],
                          outline=(255, 220, 60, int(al * a * 2)), width=7)
            ay_ = 330 + 12 * math.sin(t * 7)
            d.polygon([(cx - 26, ay_), (cx + 26, ay_), (cx, ay_ + 34)], fill=(255, 200, 40, int(255 * a)))
            d.rectangle([cx - 10, ay_ - 34, cx + 10, ay_], fill=(255, 200, 40, int(255 * a)))
            frame.alpha_composite(ov)

        # ظل الطفل
        sh = Image.new("RGBA", frame.size, (0, 0, 0, 0))
        ImageDraw.Draw(sh).ellipse([BOY_X - 105, BOY_FEET_Y - 16, BOY_X + 105, BOY_FEET_Y + 14],
                                   fill=(0, 60, 0, 70))
        frame.alpha_composite(sh.filter(ImageFilter.GaussianBlur(6)))

        # الطفل
        target = np.array(arm_targets(t), dtype=float)
        arms += (target - arms) * 0.35
        draw_boy.arms = tuple(arms)
        ei = int((v) * FPS)
        mouth = env[ei] if 0 <= ei < len(env) else 0.0
        talking = 0 <= v <= VOICE_LEN
        boy = draw_boy(t, mouth, f in blink_times)
        bw, bh = int(BOX_W * SCALE), int(BOX_H * SCALE)
        boy = boy.resize((bw, bh), Image.LANCZOS)
        bob = (3.5 * math.sin(t * 2 * math.pi * 1.6) if talking else 1.5 * math.sin(t * 3))
        # موضع: قدمي الطفل (180, 510 محليًا) على BOY_X/BOY_FEET_Y
        px = int(BOY_X - (180 + OX) * SCALE)
        py = int(BOY_FEET_Y - (510 + OY) * SCALE + bob)
        frame.alpha_composite(boy, (px, py))

        ov = Image.new("RGBA", frame.size, (0, 0, 0, 0))
        d = ImageDraw.Draw(ov)
        # فقاعات صابون أثناء غسل اليدين
        if 19.6 <= v < 25.0:
            a = smoothstep(19.6, 20.2, v) * (1 - smoothstep(24.2, 25.0, v))
            hx, hy = BOY_X, BOY_FEET_Y - 120
            for dx, ph, r in bubbles:
                life = ((v - 19.6) * 0.6 + ph / 4) % 1.0
                side = 1 if dx >= 0 else -1
                bx = hx + dx + side * (40 + life * 110) + 12 * math.sin(life * 9 + ph)
                by = hy - life * 230
                al = int(200 * a * (1 - life))
                d.ellipse([bx - r, by - r, bx + r, by + r], outline=(120, 190, 255, al), width=3,
                          fill=(200, 235, 255, al // 3))
                d.ellipse([bx - r * 0.45, by - r * 0.55, bx - r * 0.1, by - r * 0.2], fill=(255, 255, 255, al))
        # لمعان النظافة
        for (w0, w1) in ((4.6, 7.4), (28.2, TOTAL)):
            if w0 <= v < w1:
                for sx, sy, ph in sparkles:
                    s = max(0.0, math.sin((v - w0) * 4 + ph * 6.28))
                    if s > 0.05:
                        draw_star(d, sx, sy, 20 * s, (255, 255, 210, int(230 * s)))
        frame.alpha_composite(ov)

        # عنوان البداية
        if t < 3.6:
            a = 1 - smoothstep(3.0, 3.6, t)
            if a > 0:
                tmp = Image.new("RGBA", frame.size, (0, 0, 0, 0))
                text_box(tmp, "النظافة وأهميتها", 820, 70, 46, bg=(30, 140, 90, 210))
                tmp.putalpha(tmp.getchannel("A").point(lambda p: int(p * a)))
                frame.alpha_composite(tmp)

        # الترجمة
        for s, e, txt in PHRASES:
            if s - 0.05 <= v < e + 0.25:
                text_box(frame, txt, 640, 668, 32)
                break

        # بطاقة الختام
        if v > VOICE_LEN + 0.4:
            a = smoothstep(VOICE_LEN + 0.4, VOICE_LEN + 1.1, v)
            tmp = Image.new("RGBA", frame.size, (0, 0, 0, 0))
            text_box(tmp, "النظافة من الإيمان", 820, 300, 64, bg=(30, 140, 90, 225), pad=(40, 22))
            text_box(tmp, "خلّونا نحافظ على نظافة حدائقنا", 820, 410, 36, bg=(20, 60, 40, 190))
            tmp.putalpha(tmp.getchannel("A").point(lambda p: int(p * a)))
            frame.alpha_composite(tmp)

        ff.stdin.write(frame.tobytes())
        if f % 100 == 0:
            print(f"frame {f}/{NFRAMES}", file=sys.stderr)

    ff.stdin.close()
    ff.wait()


if __name__ == "__main__":
    main()
