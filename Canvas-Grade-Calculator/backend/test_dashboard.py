"""Dashboard integration tests using in-memory Canvas responses."""
import unittest
from datetime import datetime, timedelta, timezone
from unittest.mock import Mock, patch

import requests

from app import app


def page(data, next_url=None):
    return Mock(json=lambda: data, links={'next': {'url': next_url}} if next_url else {})


def assignment(days, **fields):
    due_at = (datetime.now(timezone.utc) + timedelta(days=days)).isoformat()
    return {'assignment': {'name': str(days), 'due_at': due_at}, **fields}


class DashboardTests(unittest.TestCase):
    def setUp(self):
        self.client = app.test_client()
        self.payload = {'token': 'fixture', 'canvasUrl': 'school.example'}
        self.course = {'id': 3, 'name': 'Art'}
        session = patch('app.requests.Session.get')
        self.get = session.start()
        self.addCleanup(session.stop)

    def agenda(self, courses):
        return self.client.post('/api/agenda', json={**self.payload, 'courses': courses})

    def test_both_sections_share_one_request_per_distinct_course(self):
        self.get.return_value = page([assignment(1), assignment(-2)])
        data = self.agenda([self.course, self.course, {'id': 4}]).get_json()
        self.assertEqual(self.get.call_count, 2)
        for call in self.get.call_args_list:
            self.assertIn('include[]=assignment', call.args[0])
            self.assertIn('timeout', call.kwargs)
        self.assertEqual(len(data['upcoming']), 2)
        self.assertEqual(len(data['overdue']), 2)

    def test_cursor_pagination_order_and_completion(self):
        locked = assignment(-5)
        locked['assignment']['lock_at'] = locked['assignment']['due_at']
        self.get.side_effect = [
            page([assignment(6), locked, assignment(1, score=0),
                  assignment(2, workflow_state='submitted'), assignment(-92),
                  assignment(62), {'assignment': None}], '?cursor=next'),
            page([assignment(3), assignment(-1)]),
        ]
        data = self.agenda([self.course]).get_json()
        self.assertEqual(self.get.call_count, 2)
        self.assertIn('?cursor=next', self.get.call_args.args[0])
        self.assertEqual([item['assignment_name'] for item in data['upcoming']], ['3', '6'])
        self.assertEqual([item['days_overdue'] for item in data['overdue']], [1, 5])
        self.assertTrue(data['overdue'][1]['is_locked'])

    def test_old_routes_still_return_lists(self):
        work = [assignment(i) for i in range(-20, 0)] + [assignment(i) for i in range(1, 20)]
        for name, limit in [('upcoming', 10), ('overdue', 15)]:
            self.get.side_effect = [page([self.course]), page(work)]
            data = self.client.post(f'/api/{name}-assignments', json=self.payload).get_json()
            self.assertIsInstance(data, list)
            self.assertEqual(len(data), limit)

    def test_bad_input_and_empty_course_list(self):
        self.assertEqual(self.client.post('/api/agenda', json={}).status_code, 400)
        self.assertEqual(self.agenda([{}]).status_code, 400)
        self.assertEqual(self.agenda([]).get_json(), {'upcoming': [], 'overdue': []})
        self.get.assert_not_called()

    def test_course_failure_is_reported(self):
        self.get.side_effect = [requests.Timeout(), page([assignment(5)]), requests.Timeout()]
        data = self.agenda([self.course, {'id': 5}]).get_json()
        self.assertTrue(data['partial'])
        self.assertEqual(len(data['upcoming']), 1)
        self.assertEqual(self.agenda([self.course]).status_code, 502)

    @patch('app.requests.get', side_effect=requests.Timeout())
    def test_only_missing_scores_trigger_fallback(self, profile):
        def reply(url, **kwargs):
            if '/users/self/courses' in url:
                return page([self.course, {'id': 4, 'enrollments': [{'computed_current_score': 0}]}])
            self.assertIn('/courses/3/', url)
            if 'assignment_groups' in url:
                return page([{'id': 9, 'group_weight': 100}])
            return page([{'score': 8, 'assignment': {'assignment_group_id': 9, 'points_possible': 10}}])

        self.get.side_effect = reply
        data = self.client.post('/api/courses', json=self.payload).get_json()
        self.assertEqual([c['current_score'] for c in data['courses']], [80, 0])
        self.assertEqual(self.get.call_count, 3)
        profile.assert_called_once()

    @patch('app.requests.get')
    def test_course_pages_are_merged_in_order_or_fail_together(self, get):
        first = page([1])
        first.links = {'last': {'url': '?page=3'}}
        self.get.return_value = first
        get.side_effect = lambda url, **kwargs: page([int(url.split('=')[-1])])
        path = '/api/course/3/assignments'
        self.assertEqual(self.client.post(path, json=self.payload).get_json(), [1, 2, 3])
        get.side_effect = requests.Timeout()
        self.assertEqual(self.client.post(path, json=self.payload).status_code, 502)
