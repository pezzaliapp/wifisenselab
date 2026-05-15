"""
Generatore di icone PWA per WiFi Sense Lab.
Genera icon-192.png, icon-512.png e icon-maskable-512.png.
"""
from PIL import Image, ImageDraw
import math


def draw_wifi_sense_icon(size: int, maskable: bool = False) -> Image.Image:
    """Disegna l'icona: sfondo scuro, onde Wi-Fi concentriche e silhouette stilizzata."""
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)

    # Per maskable serve safe zone ~80% centrale, quindi il contenuto si riduce
    inner_pad = int(size * 0.10) if maskable else 0

    # Sfondo: cerchio (o quadrato arrotondato per maskable)
    if maskable:
        # Sfondo pieno quadrato (le piattaforme ritagliano)
        draw.rectangle([0, 0, size, size], fill=(8, 18, 32, 255))
    else:
        # Quadrato arrotondato come "app icon"
        radius = int(size * 0.22)
        draw.rounded_rectangle([0, 0, size - 1, size - 1], radius=radius,
                               fill=(8, 18, 32, 255))

    # Gradiente radiale fittizio: cerchi concentrici scuri verso il bordo
    cx, cy = size // 2, int(size * 0.58)
    for i in range(6):
        r = int(size * (0.50 - i * 0.05))
        alpha = 18 - i * 3
        if r <= 0 or alpha <= 0:
            continue
        draw.ellipse([cx - r, cy - r, cx + r, cy + r],
                     fill=(0, 200, 255, max(alpha, 0)))

    # Onde Wi-Fi: archi concentrici da un punto in alto (centro-alto)
    wave_cx = size // 2
    wave_cy = int(size * 0.30)
    arcs = [
        (0.16, (0, 220, 255, 255), max(2, size // 40)),
        (0.26, (0, 200, 240, 220), max(2, size // 50)),
        (0.36, (0, 180, 220, 180), max(2, size // 60)),
        (0.46, (0, 160, 200, 140), max(2, size // 70)),
    ]
    for frac, color, width in arcs:
        r = int(size * frac)
        bbox = [wave_cx - r, wave_cy - r, wave_cx + r, wave_cy + r]
        draw.arc(bbox, start=210, end=330, fill=color, width=width)

    # Punto sorgente (router/antenna)
    dot_r = max(3, size // 28)
    draw.ellipse(
        [wave_cx - dot_r, wave_cy - dot_r, wave_cx + dot_r, wave_cy + dot_r],
        fill=(0, 240, 255, 255),
    )

    # Silhouette stilizzata di una persona in basso
    person_h = int(size * 0.28)
    person_w = int(size * 0.16)
    px = size // 2
    py = int(size * 0.78)
    # Testa
    head_r = int(person_w * 0.32)
    draw.ellipse(
        [px - head_r, py - person_h, px + head_r, py - person_h + head_r * 2],
        fill=(220, 235, 245, 255),
    )
    # Corpo (capsula)
    body_top = py - person_h + head_r * 2 + max(2, size // 80)
    body_w = int(person_w * 0.85)
    body_h = int(person_h * 0.58)
    draw.rounded_rectangle(
        [px - body_w // 2, body_top, px + body_w // 2, body_top + body_h],
        radius=body_w // 2,
        fill=(220, 235, 245, 255),
    )

    if inner_pad > 0:
        # Per maskable: stessa immagine ma lasciamo sfondo pieno (già fatto)
        pass

    return img


def main() -> None:
    out_dir = "/Users/alessandropezzali/Progetti/wifisenselab/icons"
    sizes = [
        (192, "icon-192.png", False),
        (512, "icon-512.png", False),
        (512, "icon-maskable-512.png", True),
        (32, "favicon-32.png", False),
    ]
    for size, name, maskable in sizes:
        img = draw_wifi_sense_icon(size, maskable=maskable)
        path = f"{out_dir}/{name}"
        img.save(path, "PNG")
        print(f"Scritto {path}")


if __name__ == "__main__":
    main()
