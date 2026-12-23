"""Generate real binary test image fixtures for PlantPal Phase 3 AI Image Scanning QA."""
import os
import math
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

OUT_DIR = os.path.join(os.path.dirname(os.path.dirname(__file__)), "test", "fixtures", "images")
os.makedirs(OUT_DIR, exist_ok=True)


def make_healthy_leaf(filename, base_rgb=(46, 125, 50), vein_rgb=(102, 187, 106), bg_rgb=(238, 240, 232), size=(320, 320), spots=None, powdery=False, dry_tips=False, tilt=0):
    img = Image.new("RGB", size, bg_rgb)
    draw = ImageDraw.Draw(img)
    w, h = size
    cx, cy = w // 2, h // 2
    # Add natural background texture
    rng = np.random.default_rng(abs(hash(filename)) % (2**32))
    arr = np.array(img, dtype=np.int16)
    noise = rng.integers(-8, 9, size=arr.shape)
    arr = np.clip(arr + noise, 0, 255).astype(np.uint8)
    img = Image.fromarray(arr)
    draw = ImageDraw.Draw(img)

    # Stem
    draw.line([(cx, int(h * 0.88)), (cx, int(h * 0.55))], fill=(62, 105, 42), width=7)

    # Leaf body (pointed oval polygon)
    pts = []
    for i in range(60):
        t = (i / 60.0) * 2 * math.pi
        rx = w * 0.28 * (1 - 0.18 * math.cos(t))
        ry = h * 0.36
        x = cx + rx * math.sin(t)
        y = cy - ry * math.cos(t) + (0.04 * h if math.cos(t) > 0.7 else 0)
        pts.append((x, y))
    draw.polygon(pts, fill=base_rgb, outline=(32, 90, 36))

    # Central & lateral veins
    draw.line([(cx, int(h * 0.80)), (cx, int(h * 0.18))], fill=vein_rgb, width=4)
    for frac in [0.30, 0.42, 0.54, 0.66]:
        vy = int(h * frac)
        span = int(w * 0.20 * (1 - abs(frac - 0.50)))
        draw.line([(cx, vy + 8), (cx - span, vy - 18)], fill=vein_rgb, width=2)
        draw.line([(cx, vy + 8), (cx + span, vy - 18)], fill=vein_rgb, width=2)

    if spots:
        for (sx, sy, sr, scol) in spots:
            draw.ellipse([cx + sx - sr, cy + sy - sr, cx + sx + sr, cy + sy + sr], fill=scol)

    if powdery:
        for _ in range(38):
            px = cx + int(rng.integers(-65, 65))
            py = cy + int(rng.integers(-80, 80))
            pr = int(rng.integers(5, 16))
            draw.ellipse([px - pr, py - pr, px + pr, py + pr], fill=(232, 236, 228))

    if dry_tips:
        draw.polygon([(cx - 18, int(h * 0.16)), (cx + 18, int(h * 0.16)), (cx, int(h * 0.32))], fill=(140, 92, 48))

    # Subtle natural leaf shading
    arr = np.array(img, dtype=np.int16)
    micro = rng.integers(-6, 7, size=arr.shape)
    arr = np.clip(arr + micro, 0, 255).astype(np.uint8)
    img = Image.fromarray(arr)
    if tilt:
        img = img.rotate(tilt, fillcolor=bg_rgb)
    return img


def make_multiple_plants():
    img = Image.new("RGB", (360, 280), (226, 222, 212))
    draw = ImageDraw.Draw(img)
    for ox, col in [(-95, (42, 128, 52)), (0, (56, 148, 60)), (95, (38, 110, 44))]:
        cx, cy = 180 + ox, 150
        draw.rectangle([cx - 28, 195, cx + 28, 255], fill=(176, 98, 62), outline=(120, 62, 36))
        for angle in [-35, 0, 35]:
            rad = math.radians(angle)
            ex = cx + int(42 * math.sin(rad))
            ey = cy - int(55 * math.cos(rad))
            draw.line([(cx, 195), (ex, ey)], fill=(45, 92, 36), width=5)
            draw.ellipse([ex - 26, ey - 32, ex + 26, ey + 32], fill=col)
    rng = np.random.default_rng(101)
    arr = np.clip(np.array(img, dtype=np.int16) + rng.integers(-7, 8, size=(280, 360, 3)), 0, 255).astype(np.uint8)
    return Image.fromarray(arr)


def make_flower_image():
    img = Image.new("RGB", (320, 320), (198, 216, 190))
    draw = ImageDraw.Draw(img)
    cx, cy = 160, 145
    # Green foliage base & stem
    draw.rectangle([cx - 6, cy + 20, cx + 6, 300], fill=(42, 118, 44))
    draw.ellipse([cx - 95, 195, cx - 10, 255], fill=(48, 136, 52))
    draw.ellipse([cx + 10, 200, cx + 95, 260], fill=(44, 128, 48))
    # Petals
    for i in range(8):
        ang = (i / 8.0) * 2 * math.pi
        px = cx + int(46 * math.cos(ang))
        py = cy + int(46 * math.sin(ang))
        draw.ellipse([px - 26, py - 26, px + 26, py + 26], fill=(224, 72, 112))
    draw.ellipse([cx - 24, cy - 24, cx + 24, cy + 24], fill=(242, 202, 54))
    rng = np.random.default_rng(202)
    arr = np.clip(np.array(img, dtype=np.int16) + rng.integers(-6, 7, size=(320, 320, 3)), 0, 255).astype(np.uint8)
    return Image.fromarray(arr)


def make_tomato_fruit():
    img = Image.new("RGB", (320, 320), (54, 108, 46))
    draw = ImageDraw.Draw(img)
    # Green vine leaves behind
    for x, y, r in [(60, 70, 55), (255, 90, 50), (90, 250, 60), (245, 240, 55)]:
        draw.ellipse([x - r, y - r, x + r, y + r], fill=(44, 128, 48))
    # Red tomato cluster
    for x, y, r in [(140, 155, 48), (205, 175, 42), (165, 210, 38)]:
        draw.ellipse([x - r, y - r, x + r, y + r], fill=(214, 48, 36))
        draw.ellipse([x - r // 2, y - r // 2, x, y], fill=(238, 92, 72))
        draw.polygon([(x, y - r + 4), (x - 10, y - r - 8), (x + 10, y - r - 8)], fill=(42, 120, 38))
    rng = np.random.default_rng(303)
    arr = np.clip(np.array(img, dtype=np.int16) + rng.integers(-6, 7, size=(320, 320, 3)), 0, 255).astype(np.uint8)
    return Image.fromarray(arr)


def make_person_portrait():
    img = Image.new("RGB", (320, 320), (195, 198, 206))
    draw = ImageDraw.Draw(img)
    # Hair & shoulders
    draw.ellipse([95, 45, 225, 185], fill=(54, 38, 28))
    draw.rectangle([70, 215, 250, 320], fill=(48, 66, 98))
    # Neck & face (skin tone)
    draw.rectangle([140, 175, 180, 220], fill=(224, 176, 144))
    draw.ellipse([108, 68, 212, 192], fill=(228, 182, 148))
    # Eyes & mouth
    draw.ellipse([132, 118, 146, 130], fill=(40, 34, 32))
    draw.ellipse([174, 118, 188, 130], fill=(40, 34, 32))
    draw.arc([142, 148, 178, 168], start=0, end=180, fill=(168, 86, 78), width=3)
    rng = np.random.default_rng(404)
    arr = np.clip(np.array(img, dtype=np.int16) + rng.integers(-5, 6, size=(320, 320, 3)), 0, 255).astype(np.uint8)
    return Image.fromarray(arr)


def make_animal_image():
    img = Image.new("RGB", (320, 320), (186, 172, 152))
    draw = ImageDraw.Draw(img)
    # Brown dog/cat silhouette indoors
    draw.ellipse([85, 160, 235, 275], fill=(138, 96, 58))
    draw.ellipse([110, 75, 210, 175], fill=(154, 108, 66))
    # Ears
    draw.polygon([(115, 100), (102, 42), (146, 82)], fill=(116, 78, 44))
    draw.polygon([(205, 100), (218, 42), (174, 82)], fill=(116, 78, 44))
    # Eyes & nose
    draw.ellipse([134, 112, 148, 126], fill=(28, 22, 18))
    draw.ellipse([172, 112, 186, 126], fill=(28, 22, 18))
    draw.ellipse([150, 134, 170, 150], fill=(46, 30, 24))
    rng = np.random.default_rng(505)
    arr = np.clip(np.array(img, dtype=np.int16) + rng.integers(-8, 9, size=(320, 320, 3)), 0, 255).astype(np.uint8)
    return Image.fromarray(arr)


def make_car_image():
    img = Image.new("RGB", (360, 240), (140, 182, 228))
    draw = ImageDraw.Draw(img)
    # Asphalt road
    draw.rectangle([0, 155, 360, 240], fill=(64, 68, 74))
    draw.rectangle([10, 198, 70, 206], fill=(224, 214, 150))
    draw.rectangle([130, 198, 190, 206], fill=(224, 214, 150))
    draw.rectangle([250, 198, 310, 206], fill=(224, 214, 150))
    # Blue sedan body
    draw.rectangle([58, 125, 302, 174], fill=(38, 86, 178))
    draw.polygon([(105, 125), (138, 86), (235, 86), (268, 125)], fill=(48, 102, 198))
    draw.polygon([(122, 122), (145, 93), (228, 93), (252, 122)], fill=(195, 220, 242))
    # Wheels
    for wx in [105, 255]:
        draw.ellipse([wx - 26, 148, wx + 26, 200], fill=(28, 30, 34))
        draw.ellipse([wx - 12, 162, wx + 12, 186], fill=(176, 182, 190))
    rng = np.random.default_rng(606)
    arr = np.clip(np.array(img, dtype=np.int16) + rng.integers(-4, 5, size=(240, 360, 3)), 0, 255).astype(np.uint8)
    return Image.fromarray(arr)


def make_building_image():
    img = Image.new("RGB", (320, 320), (168, 192, 218))
    draw = ImageDraw.Draw(img)
    # Gray skyscraper / brick building
    draw.rectangle([60, 40, 260, 310], fill=(132, 134, 142), outline=(88, 90, 96))
    for row in range(6):
        for col in range(4):
            x0 = 80 + col * 42
            y0 = 60 + row * 38
            draw.rectangle([x0, y0, x0 + 28, y0 + 24], fill=(194, 214, 232), outline=(72, 76, 84))
    draw.rectangle([0, 290, 320, 320], fill=(96, 98, 104))
    return img


def make_food_pizza():
    img = Image.new("RGB", (320, 320), (138, 96, 62))
    draw = ImageDraw.Draw(img)
    # Plate
    draw.ellipse([30, 30, 290, 290], fill=(242, 240, 235), outline=(210, 206, 198))
    # Pizza crust & cheese
    draw.ellipse([58, 58, 262, 262], fill=(210, 144, 62))
    draw.ellipse([76, 76, 244, 244], fill=(238, 196, 84))
    # Pepperoni
    for px, py in [(125, 120), (195, 128), (155, 165), (118, 195), (192, 196)]:
        draw.ellipse([px - 18, py - 18, px + 18, py + 18], fill=(182, 46, 36))
    rng = np.random.default_rng(707)
    arr = np.clip(np.array(img, dtype=np.int16) + rng.integers(-6, 7, size=(320, 320, 3)), 0, 255).astype(np.uint8)
    return Image.fromarray(arr)


def make_random_object():
    img = Image.new("RGB", (320, 320), (212, 206, 198))
    draw = ImageDraw.Draw(img)
    # Laptop & mug on desk
    draw.rectangle([45, 70, 275, 205], fill=(44, 48, 56), outline=(140, 144, 152), width=4)
    draw.rectangle([60, 86, 260, 190], fill=(92, 118, 168))
    draw.polygon([(25, 210), (295, 210), (310, 255), (10, 255)], fill=(184, 186, 192))
    draw.rectangle([235, 160, 285, 212], fill=(228, 88, 62))
    return img


def make_screenshot():
    img = Image.new("RGB", (400, 280), (248, 249, 251))
    draw = ImageDraw.Draw(img)
    # Browser chrome / toolbar
    draw.rectangle([0, 0, 400, 36], fill=(38, 42, 48))
    draw.rectangle([14, 12, 24, 22], fill=(239, 68, 68))
    draw.rectangle([30, 12, 40, 22], fill=(245, 158, 11))
    draw.rectangle([46, 12, 56, 22], fill=(16, 185, 129))
    draw.rectangle([80, 10, 350, 26], fill=(255, 255, 255))
    # Sidebar + content UI cards
    draw.rectangle([0, 36, 95, 280], fill=(241, 243, 246))
    for y in [56, 80, 104, 128, 152]:
        draw.rectangle([12, y, 82, y + 12], fill=(188, 194, 204))
    draw.rectangle([115, 56, 380, 120], fill=(255, 255, 255), outline=(222, 226, 230))
    draw.rectangle([115, 138, 380, 248], fill=(255, 255, 255), outline=(222, 226, 230))
    for y in [156, 174, 192, 210, 228]:
        draw.rectangle([130, y, 360, y + 6], fill=(148, 154, 166))
    return img


def main():
    # Healthy plants
    make_healthy_leaf("healthy_monstera.jpg", (38, 118, 46), (92, 176, 98)).save(os.path.join(OUT_DIR, "healthy_monstera.jpg"), "JPEG", quality=92)
    make_healthy_leaf("healthy_basil.png", (52, 148, 56), (118, 202, 106), size=(300, 300)).save(os.path.join(OUT_DIR, "healthy_basil.png"), "PNG")
    make_healthy_leaf("healthy_succulent.webp", (82, 142, 102), (132, 186, 142), tilt=15).save(os.path.join(OUT_DIR, "healthy_succulent.webp"), "WEBP", quality=90)
    make_healthy_leaf("healthy_fern.jpg", (44, 136, 48), (94, 186, 82), bg_rgb=(218, 226, 212)).save(os.path.join(OUT_DIR, "healthy_fern.jpg"), "JPEG", quality=90)
    make_healthy_leaf("healthy_leaf_stem.png", (36, 112, 42), (76, 162, 74)).save(os.path.join(OUT_DIR, "healthy_leaf_stem.png"), "PNG")

    # Diseased plants
    make_healthy_leaf("diseased_chlorosis_yellow.jpg", (188, 182, 54), (150, 156, 46)).save(os.path.join(OUT_DIR, "diseased_chlorosis_yellow.jpg"), "JPEG", quality=90)
    make_healthy_leaf(
        "diseased_leaf_spots.jpg",
        (58, 132, 52),
        (108, 176, 96),
        spots=[(-25, -35, 14, (78, 46, 26)), (28, -10, 16, (92, 54, 28)), (-10, 30, 12, (68, 40, 22)), (15, 52, 10, (86, 52, 26))],
    ).save(os.path.join(OUT_DIR, "diseased_leaf_spots.jpg"), "JPEG", quality=90)
    make_healthy_leaf("diseased_powdery_mildew.png", (48, 122, 50), (96, 162, 88), powdery=True).save(os.path.join(OUT_DIR, "diseased_powdery_mildew.png"), "PNG")
    make_healthy_leaf("diseased_brown_tips.jpg", (62, 134, 54), (110, 176, 94), dry_tips=True).save(os.path.join(OUT_DIR, "diseased_brown_tips.jpg"), "JPEG", quality=90)

    # Flowers, fruits, multiple plants
    make_flower_image().save(os.path.join(OUT_DIR, "plant_flower.jpg"), "JPEG", quality=90)
    make_tomato_fruit().save(os.path.join(OUT_DIR, "plant_fruit_tomato.jpg"), "JPEG", quality=90)
    make_multiple_plants().save(os.path.join(OUT_DIR, "multiple_plants.jpg"), "JPEG", quality=90)

    # Low quality / blurry / dark
    small = make_healthy_leaf("low_res_plant.jpg").resize((40, 40))
    small.save(os.path.join(OUT_DIR, "low_res_plant.jpg"), "JPEG", quality=20)
    blurry = make_healthy_leaf("blurry_plant.jpg").filter(ImageFilter.GaussianBlur(radius=14))
    blurry.save(os.path.join(OUT_DIR, "blurry_plant.jpg"), "JPEG", quality=75)
    dark = Image.fromarray((np.array(make_healthy_leaf("dark_plant.jpg")) * 0.06).astype(np.uint8))
    dark.save(os.path.join(OUT_DIR, "dark_plant.jpg"), "JPEG", quality=85)
    overexposed = Image.fromarray(np.clip(np.array(make_healthy_leaf("overexposed_plant.jpg"), dtype=np.int16) + 215, 0, 255).astype(np.uint8))
    overexposed.save(os.path.join(OUT_DIR, "overexposed_plant.jpg"), "JPEG", quality=85)

    # Non-plant images
    make_person_portrait().save(os.path.join(OUT_DIR, "nonplant_person.jpg"), "JPEG", quality=92)
    make_animal_image().save(os.path.join(OUT_DIR, "nonplant_animal.jpg"), "JPEG", quality=92)
    make_car_image().save(os.path.join(OUT_DIR, "nonplant_car.jpg"), "JPEG", quality=92)
    make_building_image().save(os.path.join(OUT_DIR, "nonplant_building.jpg"), "JPEG", quality=92)
    make_food_pizza().save(os.path.join(OUT_DIR, "nonplant_food_pizza.jpg"), "JPEG", quality=92)
    make_random_object().save(os.path.join(OUT_DIR, "nonplant_object_laptop.jpg"), "JPEG", quality=92)
    make_screenshot().save(os.path.join(OUT_DIR, "nonplant_screenshot.png"), "PNG")
    Image.new("RGB", (300, 300), (255, 255, 255)).save(os.path.join(OUT_DIR, "nonplant_blank_white.png"), "PNG")
    Image.new("RGB", (300, 300), (0, 0, 0)).save(os.path.join(OUT_DIR, "nonplant_solid_black.png"), "PNG")
    Image.new("RGB", (300, 300), (30, 100, 220)).save(os.path.join(OUT_DIR, "nonplant_solid_blue.png"), "PNG")

    # Corrupted & empty files
    with open(os.path.join(OUT_DIR, "corrupt_empty.jpg"), "wb") as f:
        pass
    with open(os.path.join(OUT_DIR, "corrupt_truncated.jpg"), "wb") as f:
        f.write(b"\xff\xd8\xff\xe0\x00\x10JFIF\x00\x01\x01\x00\x00\x01\x00\x01\x00\x00CORRUPT_GARBAGE")
    with open(os.path.join(OUT_DIR, "corrupt_truncated.png"), "wb") as f:
        f.write(b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x10")
    with open(os.path.join(OUT_DIR, "fake_ext_script.jpg"), "wb") as f:
        f.write(b"<script>alert('xss')</script>")

    # Unsupported formats
    make_healthy_leaf("unsupported.gif").save(os.path.join(OUT_DIR, "unsupported.gif"), "GIF")
    make_healthy_leaf("unsupported.bmp").save(os.path.join(OUT_DIR, "unsupported.bmp"), "BMP")
    with open(os.path.join(OUT_DIR, "unsupported.svg"), "w", encoding="utf-8") as f:
        f.write('<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><circle cx="50" cy="50" r="40" fill="green"/></svg>')
    with open(os.path.join(OUT_DIR, "unsupported.pdf"), "wb") as f:
        f.write(b"%PDF-1.4 fake document content")
    with open(os.path.join(OUT_DIR, "unsupported.txt"), "w", encoding="utf-8") as f:
        f.write("just a plain text file")

    # Oversized file (>10MB raw binary padded PNG header? Better: real large random JPEG > 10MB isn't small; use uncompressed PNG or noisy high-res JPEG)
    rng = np.random.default_rng(999)
    big_arr = rng.integers(0, 256, size=(1900, 1900, 3), dtype=np.uint8)
    Image.fromarray(big_arr).save(os.path.join(OUT_DIR, "oversized_image.png"), "PNG")

    files = sorted(os.listdir(OUT_DIR))
    print(f"Generated {len(files)} test image fixtures in {OUT_DIR}")
    for fn in files:
        print(f"  - {fn}: {os.path.getsize(os.path.join(OUT_DIR, fn)):,} bytes")


if __name__ == "__main__":
    main()
