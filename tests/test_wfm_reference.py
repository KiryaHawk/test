"""Small independent oracle for the WFM example, never used to generate UI results."""

import itertools
import json
import math
import unittest
from fractions import Fraction
from pathlib import Path

EXAMPLE = Path(__file__).resolve().parents[1] / 'examples/wfm/dec15.json'


def slot(clock):
    hour, minute = map(int, clock.split(':'))
    if not (0 <= hour < 24 and minute in (0, 30)):
        raise ValueError(clock)
    return 2 * hour + minute // 30


def demand(calls, seconds, occupancy):
    if calls < 0 or seconds <= 0 or not 0 < occupancy <= 1:
        raise ValueError('invalid workload')
    return math.ceil(Fraction(str(calls)) * seconds / (3600 * Fraction(str(occupancy))))


def variants(data, fixed=False):
    """Enumerate breaks only, assuming fixed shift bounds for this tiny fixture."""
    times = {}
    for hour in data['forecast']:
        start = slot(hour['hour'])
        needed = demand(hour['calls'], data['ahtSeconds'], data['occupancy'])
        for t in (start, start + 1):
            times[t] = needed
    rules = data['rules']
    duration = rules['breakDurationMinutes'] // data['slotMinutes']
    available = dict.fromkeys(times, 0)
    choices = []
    for row in data['baseline']:
        start, end = slot(row['start']), slot(row['end'])
        allowed = rules['allowedBreakStartsByShiftStart'][row['start']]
        if row['breakStart'] not in allowed or slot(row['breakEnd']) - slot(row['breakStart']) != duration:
            raise ValueError('invalid imported break')
        starts = [slot(v) for v in ([row['breakStart']] if fixed else allowed)]
        if any(b < start or b + duration > end for b in starts):
            raise ValueError('break outside shift')
        for t in range(start, end):
            available[t] += 1
        choices.append(starts)
    for starts in itertools.product(*choices):
        coverage = available.copy()
        for start in starts:
            for t in range(start, start + duration):
                coverage[t] -= 1
        gaps = [max(0, n - coverage[t]) for t, n in times.items()]
        yield sum(gaps) / 2, max(gaps)


class ReferenceTests(unittest.TestCase):
    def setUp(self):
        self.data = json.loads(EXAMPLE.read_text(encoding='utf-8'))

    def test_imported_breaks_and_best_distribution(self):
        self.assertEqual(list(variants(self.data, fixed=True)), [(4, 4)])
        scores = list(variants(self.data))
        self.assertEqual(len(scores), 729)
        self.assertEqual(scores.count((0, 0)), 90)

    def test_more_calls(self):
        hour = next(r for r in self.data['forecast'] if r['hour'] == '14:00')
        hour['calls'] = 110
        self.assertEqual(min(variants(self.data)), (3, 1))

    def test_late_operator_unavailable(self):
        rows = self.data['baseline']
        rows.remove(next(r for r in rows if r['start'] == '10:00'))
        self.assertEqual(min(variants(self.data)), (5, 1))

    def test_rounding_and_invalid_workload(self):
        self.assertEqual([demand(v, 288, 0.8) for v in (0, 80, 81, 110)], [0, 8, 9, 11])
        for args in [(-1, 288, 0.8), (1, 0, 0.8), (10, 288, 0), (1, 288, 1.1)]:
            with self.assertRaises(ValueError):
                demand(*args)

    def test_invalid_break(self):
        self.data['baseline'][0]['breakStart'] = '05:30'
        with self.assertRaises(ValueError):
            next(variants(self.data))
