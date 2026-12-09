#!/usr/bin/env python3
"""Uploads the benchmark dataset through the normal upload endpoint, processes it, and saves
every row's result. The batch is deleted at the end; the cookie jar is kept in one file so the
anonymous batch can always be deleted.

Usage: python3 benchmark/v1/run_baseline.py [label]
"""
import csv, io, json, os, sys, time, http.cookiejar, urllib.request, uuid

BASE = 'https://mizan-arabic-data-quality.vercel.app'
HERE = os.path.dirname(os.path.abspath(__file__))
JAR = '/tmp/qa_cj.txt'
RUNS = os.path.join(HERE, 'runs')

jar = http.cookiejar.MozillaCookieJar(JAR)
if os.path.exists(JAR):
    jar.load(ignore_discard=True, ignore_expires=True)
opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(jar))


def save_jar():
    jar.save(ignore_discard=True, ignore_expires=True)


def post(path, data=b'', headers=None):
    req = urllib.request.Request(BASE + path, data=data, method='POST')
    for k, v in (headers or {}).items():
        req.add_header(k, v)
    with opener.open(req) as res:
        return res.status, json.loads(res.read().decode() or '{}')


def get(path):
    with opener.open(BASE + path) as res:
        return json.loads(res.read().decode())


def delete(path):
    req = urllib.request.Request(BASE + path, method='DELETE')
    try:
        with opener.open(req) as res:
            return res.status
    except Exception as error:  # noqa: BLE001 - reported, never silent
        return f'failed: {error}'


def upload(path):
    boundary = '----mizan' + uuid.uuid4().hex
    body = open(path, 'rb').read()
    parts = b'--' + boundary.encode() + b'\r\nContent-Disposition: form-data; name="kind"\r\n\r\ntext\r\n'
    parts += (b'--' + boundary.encode() + b'\r\nContent-Disposition: form-data; name="file"; filename="dataset.csv"\r\n'
              b'Content-Type: text/csv\r\n\r\n' + body + b'\r\n--' + boundary.encode() + b'--\r\n')
    return post('/api/batches', parts, {'Content-Type': 'multipart/form-data; boundary=' + boundary})


def main():
    label = sys.argv[1] if len(sys.argv) > 1 else 'baseline'
    os.makedirs(RUNS, exist_ok=True)
    started = time.time()
    status, created = upload(os.path.join(HERE, 'dataset.csv'))
    batch_id = created['id']
    save_jar()
    print('uploaded: status=%s id=%s total=%s' % (status, batch_id, created['total']))
    upload_seconds = round(time.time() - started, 2)

    processed = None
    for _ in range(30):
        _, processed = post('/api/batches/%s/process' % batch_id, b'{}', {'Content-Type': 'application/json'})
        if processed.get('status') != 'processing':
            break
    elapsed = round(time.time() - started, 2)
    print('processed: %s in %.2fs' % (processed.get('status'), elapsed))

    meta = get('/api/batches/%s' % batch_id)
    run = {
        'label': label,
        'ran_at': time.strftime('%Y-%m-%dT%H:%M:%S%z'),
        'site': BASE,
        'batch_id': batch_id,
        'upload_seconds': upload_seconds,
        'process_seconds': elapsed,
        'status': meta.get('status'),
        'mode': meta.get('mode'),
        'counts': {'pass': meta.get('passCount'), 'review': meta.get('reviewCount'), 'fail': meta.get('failCount')},
        'pass_rate': meta.get('passRate'),
        'summary': meta.get('summary'),
        'rows': [
            {
                'index': row['index'],
                'text': row['text'],
                'score': row['score'],
                'verdict': row['verdict'],
                'codes': sorted(f['code'] for f in row['findings']),
                'findings': [
                    {'code': f['code'], 'severity': f['severity'], 'points': f['points'],
                     'span': (f.get('span') or {}).get('text')}
                    for f in row['findings']
                ],
                'dialect': row['metrics']['dialect']['lean'],
                'dialect_confidence': row['metrics']['dialect']['confidence'],
                'chars': row['metrics']['chars'],
            }
            for row in meta['rows']
        ],
    }
    out = os.path.join(RUNS, label + '.json')
    with open(out, 'w', encoding='utf-8') as fh:
        json.dump(run, fh, ensure_ascii=False, indent=1)
    print('saved', out)
    print('deleted batch:', delete('/api/batches/%s' % batch_id))
    save_jar()


if __name__ == '__main__':
    main()
