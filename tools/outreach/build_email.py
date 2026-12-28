#!/usr/bin/env python3
"""Builds one OC Plants outreach email (plain-text or graphic version) for the scheduled outreach task.

Run from the repo root:
  pip install pillow fonttools brotli
  python3 tools/outreach/build_email.py --audience designers --variant graphic --out /path/outdir \
      --address "PO Box 000, City, CA 00000" [--first-name Dana] [--business "Studio Name"] [--line "the Lido Isle remodel you finished this fall"] \
      [--sold slug1,slug2] [--available slug3]

It writes into --out:
  plain.txt     the plain-text body (always)
  plain.html    the same words with the logo signature and footer (plain version only)
  subject.txt   the subject line
  mail.html     the HTML body with cid:attN pictures (graphic version only)
  att.json      the inline attachments in cid order (plain version: only the small logo)
  *.jpg         the pictures themselves

The dark panel is made of pictures on purpose: some mail apps recolour dark backgrounds in dark mode,
and pictures are the only thing they leave alone. The footer needs a postal address (--address); it is passed in
and never stored here.
"""
import argparse, hashlib, io, json, os, re, sys
from PIL import Image, ImageDraw, ImageFont, ImageOps

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
PHOTOS = os.path.join(ROOT, 'public', 'photos')
FONTS = os.path.join(ROOT, 'public', 'fonts')
NIGHT, GREEN, IVORY, SOFT, MUTED, BRASS = (8, 21, 15), (14, 36, 25), (241, 235, 220), (211, 214, 198), (174, 184, 172), (201, 170, 108)
PHONE = '(714) 905-9812'
SITE = 'https://ocplants.com'

# slug: (photo file, card title, height text, status today, centring of the crop)
PIECES = {
    'yucca-elephantipes-multi-trunk-stone-planter': ('4.jpg', 'Multi-Trunk Yucca', '7 ft 3 in tall', 'available', 0.5),
    'queensland-bottle-tree-concrete-planter': ('2.jpg', 'Queensland Bottle Tree', '6 ft 1 in tall', 'sold', 0.5),
    'ficus-audrey-cream-ceramic-pot': ('1.jpg', 'Ficus Audrey Tree', '7 ft 6 in tall', 'sold', 0.5),
    'money-tree-trio-16-inch-wood-vessel': ('e1.jpg', 'Money Tree Trio in Wood Vessel', '16 in tall', 'sold', 0.5),
    'money-tree-multi-trunk-lava-glaze-pot': ('1.jpg', 'Multi-Trunk Money Tree', '28 in tall', 'available', 0.5),
    'queensland-bottle-tree-caudex-charcoal-bowl': ('1.jpg', 'Bottle Tree with Sculptural Base', '17 in tall', 'available', 0.6),
    'ficus-audrey-single-trunk-speckled-pot': ('1.jpg', 'Single-Trunk Ficus Audrey', '6 ft 2 in tall', 'available', 0.5),
    'ponytail-palm-23-inch-five-head': ('e1.jpg', 'Five-Headed Ponytail Palm', '23 in tall', 'available', 0.7),
}
PICKUP_ONLY = {'yucca-elephantipes-multi-trunk-stone-planter'}
TOP = ['yucca-elephantipes-multi-trunk-stone-planter', 'queensland-bottle-tree-concrete-planter', 'ficus-audrey-cream-ceramic-pot']

AUDIENCES = {
    'designers': {
        'subject': 'Statement trees for your OC installs',
        'preview': 'One-of-a-kind pieces in handmade vessels, photographed as they are.',
        'p1': "I'm Arash. I run OC Plants, a small plant studio in North Tustin. I pair one-of-a-kind indoor trees with handmade vessels, and I thought they could suit {line}.",
        'p1_plain': "I'm Arash. I run OC Plants, a small plant studio in North Tustin. I pair one-of-a-kind indoor trees with handmade vessels, and I thought they could suit your projects.",
        'p2': 'Every piece is photographed as it is, with its height, vessel and light needs listed, so you can spec one from your desk. I deliver by hand across Orange County and set it in place. Two pieces are 10% off, three are 15% off.',
        'row2': ['money-tree-trio-16-inch-wood-vessel', 'money-tree-multi-trunk-lava-glaze-pot', 'queensland-bottle-tree-caudex-charcoal-bowl'],
    },
    'stagers': {
        'subject': 'Sculptural trees for your next listing',
        'preview': 'One-of-a-kind pieces that give listing photos a focal point.',
        'p1': "I'm Arash. I run OC Plants, a small plant studio in North Tustin. I pair one-of-a-kind indoor trees with handmade vessels, the kind of piece that gives an entry or an empty corner a focal point in listing photos. I thought of you after seeing {line}.",
        'p1_plain': "I'm Arash. I run OC Plants, a small plant studio in North Tustin. I pair one-of-a-kind indoor trees with handmade vessels, the kind of piece that gives an entry or an empty corner a focal point in listing photos.",
        'p2': 'They are for purchase, not rental, so a tree can move with you from one home to the next. Each listing shows height and light needs. I deliver by hand across Orange County and set it in place. Two pieces are 10% off, three are 15% off.',
        'row2': ['money-tree-trio-16-inch-wood-vessel', 'ficus-audrey-single-trunk-speckled-pot', 'money-tree-multi-trunk-lava-glaze-pot'],
    },
    'offices': {
        'subject': 'A statement tree for your lobby',
        'preview': 'Easy-care indoor trees, delivered and set in place in Orange County.',
        'p1': "I'm Arash. I run OC Plants, a small plant studio in North Tustin. I pair one-of-a-kind indoor trees with handmade vessels for lobbies, reception areas and conference rooms that want one strong piece in place of the usual office plants. I thought of you after seeing {line}.",
        'p1_plain': "I'm Arash. I run OC Plants, a small plant studio in North Tustin. I pair one-of-a-kind indoor trees with handmade vessels for lobbies, reception areas and conference rooms that want one strong piece in place of the usual office plants.",
        'p2': 'Each listing shows the height, the light it needs and how much care it takes, and most are easy-care. I deliver by hand across Orange County and set it in place. Two pieces are 10% off, three are 15% off.',
        'row2': ['money-tree-multi-trunk-lava-glaze-pot', 'queensland-bottle-tree-caudex-charcoal-bowl', 'ponytail-palm-23-inch-five-head'],
    },
    'storefronts': {
        'subject': 'A statement plant for {business}',
        'subject_plain': 'Something sculptural for your entrance',
        'preview': 'One-of-a-kind pieces, delivered and set in place in Orange County.',
        'p1': "I'm Arash. I run OC Plants, a small plant studio in North Tustin. I pair one-of-a-kind trees and statement plants with handmade vessels. One by the entrance or the front desk gives a space something people notice and remember. I thought of you after seeing {line}.",
        'p1_plain': "I'm Arash. I run OC Plants, a small plant studio in North Tustin. I pair one-of-a-kind trees and statement plants with handmade vessels. One by the entrance or the front desk gives a space something people notice and remember.",
        'p2': 'Each listing shows height, light needs and care. I deliver by hand across Orange County and set it in place. Two pieces are 10% off, three are 15% off.',
        'row2': ['money-tree-trio-16-inch-wood-vessel', 'queensland-bottle-tree-caudex-charcoal-bowl', 'ponytail-palm-23-inch-five-head'],
    },
}
FOOTER = ['OC Plants, {address}', 'This is an advertisement from OC Plants. I\'m writing once because {who} lists this email address publicly. Reply "no thanks" and I won\'t email again.']


def esc(s):
    return str(s).replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;').replace('"', '&quot;')


def signature_html(footer, U, logo='', size=12):
    """Signature and legal footer, shared by both versions. Live text, so it reads the same in light and dark mode.
    size is the legal text size: the graphic version is 600 px wide and shrinks on phones, so it passes a larger one."""
    F, INK, SOFTINK = 'font-family:Arial,Helvetica,sans-serif;', '#0E2419', '#5C6A5D'
    a = lambda href, text: f'<a href="{href}" style="color:{INK};text-decoration:underline;">{text}</a>'
    contact = f'<a href="tel:+17149059812" style="color:{INK};text-decoration:none;">{PHONE}</a><br>{a(f"{SITE}/{U}", "ocplants.com")} &nbsp;&middot;&nbsp; {a("https://www.instagram.com/oc_plants/", "@oc_plants")}'
    return ('<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">'
            '<tr><td style="padding:0 0 20px 0;"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>' + logo +
            f'<td valign="middle" style="{F}font-size:{size + 2}px;line-height:{size + 10}px;color:{INK};">'
            f'<span style="font-family:Georgia,serif;font-size:{size + 8}px;line-height:{size + 16}px;">Arash Maghbouleh</span><br>OC Plants, North Tustin<br>{contact}</td></tr></table></td></tr>'
            f'<tr><td style="border-top:1px solid #C9AA6C;padding:16px 0 0 0;{F}font-size:{size}px;line-height:{size + 7}px;color:{SOFTINK};">{esc(footer[0])}<br>{esc(footer[1])}</td></tr></table>')


def font(name, size):
    """Loads a site font. The repo ships woff2, which Pillow cannot read, so it is unpacked once in memory."""
    from fontTools.ttLib import TTFont
    f = TTFont(os.path.join(FONTS, name)); f.flavor = None
    buf = io.BytesIO(); f.save(buf); buf.seek(0)
    return ImageFont.truetype(buf, size)


def wrap(draw, text, fnt, width):
    lines, cur = [], ''
    for w in text.split():
        t = (cur + ' ' + w).strip()
        if draw.textlength(t, font=fnt) <= width or not cur: cur = t
        else: lines.append(cur); cur = w
    if cur: lines.append(cur)
    return lines


def save_logo(out):
    Image.open(os.path.join(ROOT, 'public', 'logo.png')).convert('RGB').resize((128, 128), Image.LANCZOS).save(os.path.join(out, 'siglogo.jpg'), quality=90)


def logo_cell(i, U):
    """The small logo beside the name; i is its place in the list of attached pictures."""
    return (f'<td valign="middle" style="padding:0 20px 0 0;font-size:0;line-height:0;"><a href="{SITE}/{U}"><img src="cid:att{i}" width="64" height="64" alt="OC Plants" '
            'style="display:block;border:0;width:64px;height:64px;"></a></td>')


def attachments(out, names):
    return [{'filename': n, 'mimeType': 'image/jpeg', 'inline': True,
             'content': 'sha256:' + hashlib.sha256(open(os.path.join(out, n), 'rb').read()).hexdigest() + ':' + os.path.abspath(os.path.join(out, n))} for n in names]


def build_pictures(aud, status, out):
    S = 2  # drawn at twice the size so it stays sharp on phones
    serif_h, serif_n = font('bodoni-moda-latin-var.woff2', 28 * S), font('bodoni-moda-latin-var.woff2', 17 * S)
    sans, sans_s, sans_b = font('manrope-latin-400-normal.woff2', 14 * S), font('manrope-latin-400-normal.woff2', 13 * S), font('manrope-latin-600-normal.woff2', 15 * S)
    parts = []

    def save(im, name, w, h):
        im.save(os.path.join(out, name), quality=88, subsampling=0); parts.append((name, w, h))

    # logo band
    band = Image.new('RGB', (600 * S, 80 * S), NIGHT)
    logo = Image.open(os.path.join(ROOT, 'public', 'logo.png')).convert('RGB').resize((72 * S, 72 * S), Image.LANCZOS)
    band.paste(logo, (36 * S, 4 * S)); save(band, 'band.jpg', 600, 80)
    # heading
    head = Image.new('RGB', (600 * S, 114 * S), GREEN); d = ImageDraw.Draw(head)
    d.text((32 * S, 32 * S), 'Recent pieces', font=serif_h, fill=IVORY)
    d.text((32 * S, 73 * S), 'Each one is one of a kind. Some shown here have already found their homes.', font=sans, fill=SOFT)
    save(head, 'head.jpg', 600, 114)
    # two rows of three cards, cut so the three pictures in a row sit edge to edge
    cuts = [(0, 208), (208, 184), (392, 208)]
    for r, slugs in enumerate([TOP, aud['row2']]):
        row = Image.new('RGB', (600 * S, 342 * S), GREEN); d = ImageDraw.Draw(row)
        for j, slug in enumerate(slugs):
            f, title, size, default, cy = PIECES[slug]
            x = (32 + j * 184) * S
            ph = ImageOps.exif_transpose(Image.open(os.path.join(PHOTOS, slug, f))).convert('RGB')
            row.paste(ImageOps.fit(ph, (168 * S, 224 * S), Image.LANCZOS, centering=(0.5, cy)), (x, 0))
            y = 234 * S
            for ln in wrap(d, title, serif_n, 168 * S)[:2]:
                d.text((x, y), ln, font=serif_n, fill=IVORY); y += 22 * S
            d.text((x, y + 1 * S), size, font=sans_s, fill=SOFT); y += 20 * S
            st = status.get(slug, default)
            label = 'Collected' if st != 'available' else ('Available, pickup only' if slug in PICKUP_ONLY else 'Available')
            d.text((x, y + 1 * S), label, font=sans_s, fill=BRASS if st == 'available' else MUTED)
        for j, (x0, w) in enumerate(cuts):
            save(row.crop((x0 * S, 0, (x0 + w) * S, 342 * S)), f'r{r + 1}c{j + 1}.jpg', w, 342)
    # button
    btn = Image.new('RGB', (600 * S, 84 * S), GREEN); d = ImageDraw.Draw(btn)
    text = "See what's available"; tw = d.textlength(text, font=sans_b)
    bw, bh = int(tw) + 56 * S, 48 * S
    d.rounded_rectangle((32 * S, 4 * S, 32 * S + bw, 4 * S + bh), radius=bh // 2, fill=BRASS)
    d.text((32 * S + 28 * S, 4 * S + bh // 2), text, font=sans_b, fill=NIGHT, anchor='lm')
    save(btn, 'btn.jpg', 600, 84)
    # small logo for the signature
    save_logo(out)
    parts.append(('siglogo.jpg', 64, 64))
    return parts


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--audience', required=True, choices=sorted(AUDIENCES))
    ap.add_argument('--variant', required=True, choices=['plain', 'graphic'])
    ap.add_argument('--out', required=True)
    ap.add_argument('--first-name', default='')
    ap.add_argument('--business', default='')
    ap.add_argument('--address', required=True, help='full postal address for the footer: street or PO box, city, state, ZIP')
    ap.add_argument('--line', default='', help='a short, true phrase about their work that completes the sentence; leave empty when unsure')
    ap.add_argument('--sold', default='', help='comma-separated slugs that are sold today')
    ap.add_argument('--available', default='', help='comma-separated slugs that are available today')
    a = ap.parse_args()
    if not re.search(r'\bCA \d{5}\b', a.address): ap.error('--address needs street or PO box, city, CA and ZIP')
    os.makedirs(a.out, exist_ok=True)
    aud = AUDIENCES[a.audience]
    status = {s: 'sold' for s in a.sold.split(',') if s}
    status.update({s: 'available' for s in a.available.split(',') if s})
    first, business, line = a.first_name.strip(), a.business.strip(), a.line.strip().rstrip('.')
    greeting = f'Hi {first},' if first else 'Hello,'
    p1 = aud['p1'].format(line=line) if line else aud['p1_plain']
    p2 = aud['p2']
    subject = aud['subject'].format(business=business) if (business or '{business}' not in aud['subject']) else aud['subject_plain']
    footer = [FOOTER[0].format(address=a.address.strip()), FOOTER[1].format(who=business or 'your business')]
    campaign = f'{a.audience}-{a.variant}'
    U = f'?utm_source=outreach&utm_medium=email&utm_campaign={campaign}'

    plain = '\n\n'.join([greeting, p1, p2, f"You can see what's available here: {SITE}/shop",
                         '\n'.join(['Arash Maghbouleh', 'OC Plants, North Tustin', PHONE, 'ocplants.com']), '\n'.join(footer)]) + '\n'
    open(os.path.join(a.out, 'plain.txt'), 'w').write(plain)
    open(os.path.join(a.out, 'subject.txt'), 'w').write(subject + '\n')
    if a.variant == 'plain':
        # The same words as plain.txt with a tidy signature: only the small logo, so it still reads as a personal note.
        T = 'font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:25px;color:#0E2419;margin:0 0 16px 0;'
        body = ''.join(f'<p style="{T}">{esc(x)}</p>' for x in (greeting, p1, p2))
        body += f'<p style="{T}margin-bottom:28px;">You can see what\'s available at <a href="{SITE}/shop{U}" style="color:#0E2419;">ocplants.com/shop</a>.</p>'
        open(os.path.join(a.out, 'plain.html'), 'w').write(f'<div style="max-width:600px;">{body}{signature_html(footer, U, logo_cell(0, U))}</div>')
        save_logo(a.out)
        json.dump(attachments(a.out, ['siglogo.jpg']), open(os.path.join(a.out, 'att.json'), 'w'))
    result = {'subject': subject, 'variant': a.variant, 'campaign': campaign, 'plain': os.path.join(a.out, 'plain.txt')}

    if a.variant == 'graphic':
        parts = build_pictures(aud, status, a.out)
        Z = 'font-size:0;line-height:0;'
        P = 'font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:26px;color:#0E2419;margin:0 0 16px 0;'
        img = lambda i, alt: f'<img src="cid:att{i}" width="{parts[i][1]}" height="{parts[i][2]}" alt="{esc(alt)}" style="display:block;border:0;width:{parts[i][1]}px;height:{parts[i][2]}px;">'

        def alt(slug):
            f, title, size, default, cy = PIECES[slug]
            return f"{title}, {size}, {'available' if status.get(slug, default) == 'available' else 'collected'}"

        def row(start, slugs):
            return f'<tr><td style="{Z}"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>' + ''.join(
                f'<td style="{Z}"><a href="{SITE}/plants/{s}{U}">{img(start + j, alt(s))}</a></td>' for j, s in enumerate(slugs)) + '</tr></table></td></tr>'

        html = (f'<div style="display:none;max-height:0;overflow:hidden;opacity:0;">{esc(aud["preview"])}</div>'
                '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td align="center">'
                '<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:600px;max-width:600px;">'
                f'<tr><td style="{Z}"><a href="{SITE}/{U}">{img(0, "OC Plants")}</a></td></tr>'
                '<tr><td style="padding:36px 40px 20px 40px;">'
                f'<p style="{P}">{esc(greeting)}</p><p style="{P}">{esc(p1)}</p><p style="{P}">{esc(p2)}</p></td></tr>'
                f'<tr><td style="{Z}"><a href="{SITE}/shop{U}">{img(1, "Recent pieces. Each one is one of a kind. Some shown here have already found their homes.")}</a></td></tr>'
                + row(2, TOP) + row(5, aud['row2']) +
                f'<tr><td style="{Z}"><a href="{SITE}/shop{U}">{img(8, "See what is available")}</a></td></tr>'
                '<tr><td style="padding:32px 40px 28px 40px;">'
                + signature_html(footer, U, logo_cell(9, U), 15) + '</td></tr>'
                '</table></td></tr></table>')
        open(os.path.join(a.out, 'mail.html'), 'w').write(html)
        att = attachments(a.out, [n for n, _, _ in parts])
        json.dump(att, open(os.path.join(a.out, 'att.json'), 'w'))
        result.update({'html': os.path.join(a.out, 'mail.html'), 'attachments': os.path.join(a.out, 'att.json'), 'pictures': len(att),
                       'bytes': sum(os.path.getsize(os.path.join(a.out, n)) for n, _, _ in parts)})
    print(json.dumps(result))


if __name__ == '__main__':
    sys.exit(main())
