import unittest
from unittest.mock import patch
import numpy as np
from app import app, monitor, format_duration
from detection.face_detector import StudentTracker, process_frame


class CoreTests(unittest.TestCase):
    def setUp(self):
        monitor.enabled = False
        monitor.camera_available = False
        monitor.reset()
        self.client = app.test_client()

    def test_tracking_retains_identity_but_marks_absence(self):
        tracker = StudentTracker()
        tracker.update([(10, 20, 80, 100), (300, 40, 80, 100)])
        tracker.update([(20, 25, 80, 100)])
        self.assertEqual(tracker.visible_ids, {1})
        self.assertEqual(set(tracker.tracks), {1, 2})
        tracker.update([(310, 45, 80, 100)])
        self.assertEqual(tracker.visible_ids, {2})

    def test_blank_frame_removes_visible_students(self):
        tracker = StudentTracker()
        tracker.update([(10, 20, 80, 100)])
        frame = np.zeros((480, 640, 3), dtype=np.uint8)
        output, visible = process_frame(frame, tracker)
        self.assertEqual(output.shape, frame.shape)
        self.assertEqual(visible, [])

    def test_session_controls_and_validation(self):
        with patch.object(monitor, 'ensure_worker') as worker:
            self.assertEqual(self.client.get('/stats').json['status'], 'Paused')
            data = self.client.post('/session', json={'action': 'start'}).json
            worker.assert_called_once()
            self.assertTrue(data['monitoring'])
            self.assertEqual(data['status'], 'Camera unavailable')
            data = self.client.post('/session', json={'action': 'pause'}).json
            self.assertFalse(data['monitoring'])
        self.assertEqual(self.client.post('/session', json={'action': 'delete'}).status_code, 400)
        self.assertEqual(self.client.post('/session', data='broken', content_type='application/json').status_code, 400)

    def test_reset_and_export(self):
        monitor.event_total = 8
        monitor.history = [{'timestamp': '12:00:00', 'engagement': 70, 'students': 2}]
        response = self.client.get('/export')
        self.assertIn('12:00:00,70,2', response.text)
        self.assertIn('attachment', response.headers['Content-Disposition'])
        data = self.client.post('/session', json={'action': 'reset'}).json
        self.assertEqual(data['distraction_events'], 0)
        self.assertEqual(data['history'], [])

    def test_no_camera_access_on_read_routes(self):
        with patch('app.cv2.VideoCapture') as capture:
            for route in ['/', '/health', '/stats', '/focus', '/students', '/export', '/video_feed']:
                self.assertEqual(self.client.get(route).status_code, 200)
            capture.assert_not_called()
        self.assertEqual(format_duration(3661), '01:01:01')
        self.assertEqual(format_duration(-1), '00:00:00')

    def test_cors_allows_localhost_5173_and_5174(self):
        for origin in ['http://localhost:5173', 'http://localhost:5174', 'http://127.0.0.1:5173', 'http://127.0.0.1:5174']:
            response = self.client.get('/stats', headers={'Origin': origin})
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.headers.get('Access-Control-Allow-Origin'), origin)

    def test_settings_and_json_export(self):
        res = self.client.post('/settings', json={'attention_threshold': 75, 'drowsiness_seconds': 2.5, 'camera_index': 1})
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.json['attention_threshold'], 75)
        self.assertEqual(res.json['drowsiness_seconds'], 2.5)
        self.assertEqual(res.json['camera_index'], 1)
        self.assertEqual(self.client.post('/settings', json={'attention_threshold': 10}).status_code, 400)
        self.assertEqual(self.client.post('/settings', json={'drowsiness_seconds': 99}).status_code, 400)
        # Restore defaults for subsequent tests
        self.client.post('/settings', json={'attention_threshold': 70, 'drowsiness_seconds': 2.0, 'camera_index': 0})

        report_res = self.client.get('/export/json')
        self.assertEqual(report_res.status_code, 200)
        self.assertIn('attachment', report_res.headers['Content-Disposition'])
        self.assertIn('summary', report_res.json)


if __name__ == '__main__':
    unittest.main()
