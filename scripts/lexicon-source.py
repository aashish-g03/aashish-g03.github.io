#!/usr/bin/env python3
"""
The router's common-English list (owner, Dec 10: the compact-lexicon closed-world rule), written to
scripts/lexicon-source.txt. Run by hand, never by the build: it needs `pip install wordfreq` (wordfreq 3.x) and the
macOS /usr/share/dict/web2 (Webster's Second, 1934). Commit the output; scripts/build-engine.mjs reduces and packs it
into src/lib/router/lexicon.json for the router chunk.

A word is in the list when it is
  - a lowercase entry of web2 (web2 spells proper nouns with a capital, and as a 1934 dictionary it has none of today's
    company names: no zomato, razorpay, sarvam, intercom), and
  - common: wordfreq's Zipf frequency in English is at least ZIPF (3.2 = about 1.6 per million words; this drops web2's
    archaic and technical entries, and keeps the router chunk under its size budget), and
  - not a company or product name that is also an English word (src/lib/router/lexicon-brands.json, read here and by the
    router: "notion", "slack", "stripe", "yellow").
Inflections are not needed: the router accepts -s/-es/-ies, -ed, -ing, -er/-est and British spellings of a listed word
(src/lib/router/english-morph.ts).
"""
import json
import os
import re

import wordfreq

ZIPF = 3.2
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
brands = set(json.load(open(os.path.join(root, 'src/lib/router/lexicon-brands.json'))))
with open('/usr/share/dict/web2') as f:
    web2 = {w for w in (line.strip() for line in f) if re.fullmatch(r'[a-z]{2,}', w)}
keep = sorted(w for w in web2 if w not in brands and wordfreq.zipf_frequency(w, 'en') >= ZIPF)
with open(os.path.join(root, 'scripts/lexicon-source.txt'), 'w') as f:
    f.write('\n'.join(keep) + '\n')
print(f'{len(keep)} words (web2 lowercase {len(web2)}, Zipf >= {ZIPF}, {len(brands)} brand words excluded)')
