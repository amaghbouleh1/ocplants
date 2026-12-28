# Outreach email builder

`build_email.py` builds one outreach email for the scheduled "OC Plants outreach emails" task: a plain-text
version, or the graphic version whose dark panel is made of pictures so mail apps cannot recolour it in dark mode.
It uses only photos and fonts already in this repo. Copy changes are made here, in `AUDIENCES`.

    pip install pillow fonttools brotli
    python3 tools/outreach/build_email.py --audience designers --variant graphic --out ./out/1 --address "PO Box 000, City, CA 00000" --first-name Dana --line "the coastal remodels in your portfolio"

Nothing here sends email. Recipients live in the `outreach` table, not in this repo.
