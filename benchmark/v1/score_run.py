#!/usr/bin/env python3
"""Compares a run with the independent ground truth: per check TP/FP/TN/FN, precision, recall,
F1, plus row-level verdict agreement, score agreement, per-category agreement and dialect.

Usage: python3 benchmark/v1/score_run.py runs/baseline.json
"""
import json, os, sys
from collections import Counter, defaultdict

HERE = os.path.dirname(os.path.abspath(__file__))
CHECKS = ['script', 'language', 'repetition', 'shape', 'pii', 'profanity']


def check_of(code):
    return code.split('.')[0]


def ratio(n, d):
    return None if d == 0 else round(n / d, 3)


def main():
    run_path = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, 'runs', 'baseline.json')
    run = json.load(open(run_path, encoding='utf-8'))
    truth = json.load(open(os.path.join(HERE, 'ground-truth.json'), encoding='utf-8'))['rows']
    rows = run['rows']
    if len(rows) != len(truth):
        raise SystemExit('row count mismatch: run %d, truth %d' % (len(rows), len(truth)))

    pairs = [(truth[i], rows[i]) for i in range(len(truth))]

    # ---- per check
    matrix = {}
    for check in CHECKS:
        tp = fp = tn = fn = 0
        for t, r in pairs:
            if t['ambiguous']:
                continue
            expected = any(check_of(c) == check for c in t['expected_codes'])
            actual = any(check_of(c) == check for c in r['codes'])
            if expected and actual:
                tp += 1
            elif actual:
                fp += 1
            elif expected:
                fn += 1
            else:
                tn += 1
        precision, recall = ratio(tp, tp + fp), ratio(tp, tp + fn)
        f1 = None if not precision or not recall else round(2 * precision * recall / (precision + recall), 3)
        matrix[check] = {
            'tp': tp, 'fp': fp, 'tn': tn, 'fn': fn,
            'precision': precision, 'recall': recall, 'f1': f1,
            'accuracy': ratio(tp + tn, tp + fp + tn + fn),
        }

    # ---- row level
    scored = [(t, r) for t, r in pairs if not t['ambiguous']]
    verdict_agree = sum(1 for t, r in scored if t['expected_verdict'] == r['verdict'])
    score_agree = sum(1 for t, r in scored if t['expected_score'] == r['score'])
    code_agree = sum(1 for t, r in scored if sorted(t['expected_codes']) == sorted(r['codes']))

    by_cat = defaultdict(lambda: [0, 0])
    for t, r in scored:
        by_cat[t['category']][1] += 1
        if t['expected_verdict'] == r['verdict']:
            by_cat[t['category']][0] += 1

    # ---- dialect (classification, clear rows only)
    dialect_clear = [(t, r) for t, r in scored if t['expected_dialect']]
    dialect_hits = sum(1 for t, r in dialect_clear if r['dialect'] == t['expected_dialect'])
    dialect_amb = [(t, r) for t, r in pairs if t['ambiguous'] and t['expected_dialect']]
    dialect_confusion = Counter((t['expected_dialect'], r['dialect']) for t, r in dialect_clear)

    # ---- disagreements, one line each
    fp_rows, fn_rows, verdict_rows = [], [], []
    for t, r in scored:
        missing = [c for c in t['expected_codes'] if c not in r['codes']]
        extra = [c for c in r['codes'] if c not in t['expected_codes']]
        if extra:
            fp_rows.append({'id': t['id'], 'cat': t['category'], 'extra': extra,
                            'expected': t['expected_codes'], 'score': r['score'], 'verdict': r['verdict']})
        if missing:
            fn_rows.append({'id': t['id'], 'cat': t['category'], 'missing': missing,
                            'actual': r['codes'], 'score': r['score'], 'verdict': r['verdict']})
        if t['expected_verdict'] != r['verdict']:
            verdict_rows.append({'id': t['id'], 'cat': t['category'], 'expected': t['expected_verdict'],
                                 'actual': r['verdict'], 'score': r['score'],
                                 'expected_score': t['expected_score'], 'codes': r['codes']})

    result = {
        'run': run['label'], 'batch_id': run['batch_id'], 'ran_at': run['ran_at'],
        'rows': len(pairs), 'scored_rows': len(scored), 'ambiguous_rows': len(pairs) - len(scored),
        'site_counts': run['counts'], 'pass_rate': run['pass_rate'],
        'per_check': matrix,
        'row_level': {
            'verdict_agreement': ratio(verdict_agree, len(scored)),
            'verdict_agree_n': verdict_agree,
            'score_agreement': ratio(score_agree, len(scored)),
            'score_agree_n': score_agree,
            'exact_codes_agreement': ratio(code_agree, len(scored)),
            'exact_codes_agree_n': code_agree,
        },
        'per_category': {k: {'agree': v[0], 'rows': v[1], 'rate': ratio(v[0], v[1])} for k, v in sorted(by_cat.items())},
        'dialect': {
            'clear_rows': len(dialect_clear),
            'correct': dialect_hits,
            'accuracy': ratio(dialect_hits, len(dialect_clear)),
            'ambiguous_rows': len(dialect_amb),
            'confusion': {f'{a}->{b}': n for (a, b), n in sorted(dialect_confusion.items())},
        },
        'false_positives': fp_rows,
        'false_negatives': fn_rows,
        'verdict_disagreements': verdict_rows,
    }
    out = os.path.join(HERE, 'results', os.path.basename(run_path).replace('.json', '-result.json'))
    os.makedirs(os.path.dirname(out), exist_ok=True)
    with open(out, 'w', encoding='utf-8') as fh:
        json.dump(result, fh, ensure_ascii=False, indent=1)

    print('run %s · batch %s · rows %d (scored %d, ambiguous %d)' % (run['label'], run['batch_id'], result['rows'], result['scored_rows'], result['ambiguous_rows']))
    print('site counts pass/review/fail: %s · pass rate %s' % (run['counts'], run['pass_rate']))
    print()
    print('%-11s %4s %4s %4s %4s %9s %8s %6s %8s' % ('check', 'TP', 'FP', 'TN', 'FN', 'precision', 'recall', 'F1', 'accuracy'))
    for check in CHECKS:
        m = matrix[check]
        print('%-11s %4d %4d %4d %4d %9s %8s %6s %8s' % (
            check, m['tp'], m['fp'], m['tn'], m['fn'],
            m['precision'] if m['precision'] is not None else 'n/a',
            m['recall'] if m['recall'] is not None else 'n/a',
            m['f1'] if m['f1'] is not None else 'n/a',
            m['accuracy'] if m['accuracy'] is not None else 'n/a'))
    print()
    rl = result['row_level']
    print('verdict agreement %s (%d/%d) · score agreement %s · exact codes %s' % (
        rl['verdict_agreement'], rl['verdict_agree_n'], len(scored), rl['score_agreement'], rl['exact_codes_agreement']))
    print('per category:', {k: v['rate'] for k, v in result['per_category'].items()})
    d = result['dialect']
    print('dialect: %d clear rows, accuracy %s, %d ambiguous' % (d['clear_rows'], d['accuracy'], d['ambiguous_rows']))
    print('false positives %d · false negatives %d · verdict disagreements %d' % (
        len(fp_rows), len(fn_rows), len(verdict_rows)))
    print('saved', out)


if __name__ == '__main__':
    main()
