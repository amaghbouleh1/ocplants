# Builds seed/posts.sql from seed/posts/*.md   Usage: python3 seed/build_posts.py
import glob, os
out = []
for f in sorted(glob.glob(os.path.join(os.path.dirname(__file__), 'posts', '*.md'))):
    raw = open(f, encoding='utf-8').read()
    _, fm, body = raw.split('---', 2)
    meta = {}
    for line in fm.strip().splitlines():
        k, v = line.split(':', 1); meta[k.strip()] = v.strip().strip('"')
    q = lambda s: "'" + s.replace("'", "''") + "'"
    out.append("INSERT OR REPLACE INTO posts (slug,title,excerpt,body,meta_description,keywords,cover,status,publish_at) VALUES (%s,%s,%s,%s,%s,%s,%s,'scheduled',%s);" % (
        q(meta['slug']), q(meta['title']), q(meta['excerpt']), q(body.strip()), q(meta['meta_description']), q(meta['keywords']), q(meta.get('cover','')), q(meta['publish_at'])))
open(os.path.join(os.path.dirname(__file__), 'posts.sql'), 'w', encoding='utf-8').write('\n'.join(out) + '\n')
print(len(out), 'posts')

# Also write src/starter-posts.js (auto-loaded by the site when the posts table is empty)
import json
posts = []
for f in sorted(glob.glob(os.path.join(os.path.dirname(__file__), 'posts', '*.md'))):
    _, fm, body = open(f, encoding='utf-8').read().split('---', 2)
    m = {k.strip(): v.strip().strip('"') for k, v in (l.split(':', 1) for l in fm.strip().splitlines())}
    m['body'] = body.strip(); posts.append(m)
open(os.path.join(os.path.dirname(__file__), '..', 'src', 'starter-posts.js'), 'w', encoding='utf-8').write(
    '// Generated from seed/posts/*.md by seed/build_posts.py\nexport default ' + json.dumps(posts, ensure_ascii=False, indent=0) + ';\n')
