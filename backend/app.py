"""Local classroom monitoring API. Camera ownership belongs to one worker."""
import atexit
import csv
import io
import json
import os
import threading
import time

import cv2
from flask import Flask, Response, jsonify, request
from flask_cors import CORS
from detection.face_detector import StudentTracker, process_frame

app = Flask(__name__)
DEFAULT_ORIGINS = 'http://localhost:5173,http://127.0.0.1:5173,http://localhost:5174,http://127.0.0.1:5174,http://localhost:4173,http://127.0.0.1:4173'
allowed_origins = [o.strip() for o in os.getenv('ALLOWED_ORIGINS', DEFAULT_ORIGINS).split(',') if o.strip()]
if not os.getenv('ALLOWED_ORIGINS'):
    allowed_origins.extend([r'^https?://localhost(:\d+)?$', r'^https?://127\.0\.0\.1(:\d+)?$'])
CORS(app, origins=allowed_origins)


def format_duration(seconds):
    seconds = max(0, int(seconds))
    return f'{seconds // 3600:02}:{seconds % 3600 // 60:02}:{seconds % 60:02}'


class Monitor:
    def __init__(self):
        self.lock = threading.RLock()
        self.stop = threading.Event()
        self.thread = None
        self.enabled = False
        self.camera_available = False
        self.error = None
        self.jpeg = None
        self.sequence = 0
        self.fps = 0
        self.attention_threshold = 70
        self.drowsiness_seconds = 2.0
        self.camera_index = int(os.getenv('CAMERA_INDEX', '0'))
        self._active_camera_index = self.camera_index
        self.reset()

    def reset(self):
        with self.lock:
            self.tracker = StudentTracker()
            self.students = []
            self.history = []
            self.event_log = []
            self.previous_statuses = {}
            self.event_total = 0
            self.peak_engagement = 0
            self.low_engagement = None
            self.started = time.monotonic()
            self.active_seconds = 0
            self.last_tick = time.monotonic()
            self.last_history = 0
            self.jpeg = None
            self.fps = 0

    def ensure_worker(self):
        with self.lock:
            if self.thread is None:
                self.thread = threading.Thread(target=self.run, daemon=True)
                self.thread.start()

    def _record_status_transitions(self, visible):
        now_str = time.strftime('%H:%M:%S')
        for t in visible:
            sid = f'Student {t.student_id:02}'
            prev = self.previous_statuses.get(t.student_id)
            if prev is not None and prev != t.status:
                if t.status in ('Distracted', 'Drowsy'):
                    self.event_log.append({
                        'id': f'{int(time.time() * 1000)}-{t.student_id}-{len(self.event_log)}',
                        'timestamp': now_str,
                        'student_id': sid,
                        'type': t.status,
                        'score': round(t.score),
                        'detail': f'{t.eye_state} · {t.head_direction}',
                    })
                elif prev in ('Distracted', 'Drowsy') and t.status == 'Focused':
                    self.event_log.append({
                        'id': f'{int(time.time() * 1000)}-{t.student_id}-{len(self.event_log)}',
                        'timestamp': now_str,
                        'student_id': sid,
                        'type': 'Recovered',
                        'score': round(t.score),
                        'detail': 'Returned to forward focus',
                    })
                del self.event_log[:-120]
            self.previous_statuses[t.student_id] = t.status

    def run(self):
        camera = None
        last_retry = 0
        try:
            while not self.stop.wait(0.02):
                with self.lock:
                    enabled = self.enabled
                    desired_index = self.camera_index
                    drowsiness_seconds = self.drowsiness_seconds
                if not enabled or (camera is not None and desired_index != self._active_camera_index):
                    if camera is not None:
                        camera.release()
                        camera = None
                    if not enabled:
                        with self.lock:
                            self.camera_available = False
                            self.last_tick = time.monotonic()
                        continue
                if camera is None:
                    if time.monotonic() - last_retry < 2:
                        continue
                    last_retry = time.monotonic()
                    self._active_camera_index = desired_index
                    camera = cv2.VideoCapture(desired_index)
                    camera.set(cv2.CAP_PROP_FRAME_WIDTH, 960)
                    camera.set(cv2.CAP_PROP_FRAME_HEIGHT, 540)
                success, frame = camera.read()
                if not success:
                    camera.release()
                    camera = None
                    with self.lock:
                        self.camera_available = False
                        self.error = 'Camera unavailable. Check connection and camera permissions.'
                        self.students = []
                        self.jpeg = None
                        self.fps = 0
                        self.last_tick = time.monotonic()
                    continue
                begin = time.monotonic()
                with self.lock:
                    if not self.enabled:
                        continue
                    self.camera_available = True
                    self.error = None
                    before = {sid: t.events for sid, t in self.tracker.tracks.items()}
                    frame, visible = process_frame(
                        cv2.flip(frame, 1),
                        self.tracker,
                        drowsiness_seconds=drowsiness_seconds,
                    )
                    self.event_total += sum(max(0, t.events - before.get(sid, 0)) for sid, t in self.tracker.tracks.items())
                    self._record_status_transitions(visible)
                    self.students = [{
                        'student_id': f'Student {t.student_id:02}',
                        'score': round(t.score), 'status': t.status,
                        'eye_state': t.eye_state, 'head_direction': t.head_direction,
                        'events': t.events,
                    } for t in sorted(visible, key=lambda t: t.student_id)]
                    now = time.monotonic()
                    self.active_seconds += min(now - self.last_tick, 1)
                    self.last_tick = now
                    if now - self.last_history >= 1:
                        average = round(sum(s['score'] for s in self.students) / len(self.students)) if self.students else 0
                        focused_c = sum(s['status'] == 'Focused' for s in self.students)
                        distracted_c = sum(s['status'] == 'Distracted' for s in self.students)
                        drowsy_c = sum(s['status'] == 'Drowsy' for s in self.students)
                        if self.students:
                            self.peak_engagement = max(self.peak_engagement, average)
                            self.low_engagement = average if self.low_engagement is None else min(self.low_engagement, average)
                        self.history.append({
                            'timestamp': time.strftime('%H:%M:%S'),
                            'engagement': average,
                            'students': len(self.students),
                            'focused': focused_c,
                            'distracted': distracted_c,
                            'drowsy': drowsy_c,
                        })
                        del self.history[:-1800]
                        self.last_history = now
                    ok, buffer = cv2.imencode('.jpg', frame, [cv2.IMWRITE_JPEG_QUALITY, 82])
                    if ok:
                        self.jpeg = buffer.tobytes()
                        self.sequence += 1
                    self.fps = round(1 / max(time.monotonic() - begin, .001), 1)
        finally:
            if camera is not None:
                camera.release()

    def settings_dict(self):
        with self.lock:
            return {
                'attention_threshold': self.attention_threshold,
                'drowsiness_seconds': self.drowsiness_seconds,
                'camera_index': self.camera_index,
            }

    def snapshot(self):
        with self.lock:
            students = list(self.students) if self.enabled and self.camera_available else []
            total = len(students)
            average = round(sum(s['score'] for s in students) / total) if total else 0
            status = ('Paused' if not self.enabled else 'Camera unavailable' if not self.camera_available else
                      'No students detected' if not total else 'Focused' if average >= self.attention_threshold else 'Needs Attention')
            session_avg = (
                round(sum(h['engagement'] for h in self.history if h.get('students', 0) > 0) /
                      max(1, sum(1 for h in self.history if h.get('students', 0) > 0)))
                if any(h.get('students', 0) > 0 for h in self.history) else average
            )
            return dict(
                total_students=total,
                focused=sum(s['status'] == 'Focused' for s in students),
                distracted=sum(s['status'] == 'Distracted' for s in students),
                drowsy=sum(s['status'] == 'Drowsy' for s in students),
                engagement=average,
                average_attention=session_avg if self.history else average,
                peak_engagement=self.peak_engagement,
                low_engagement=self.low_engagement if self.low_engagement is not None else 0,
                distraction_events=self.event_total,
                students=students,
                history=list(self.history),
                event_log=list(reversed(self.event_log[-40:])),
                study_duration=format_duration(self.active_seconds),
                status=status,
                monitoring=self.enabled,
                camera_available=self.camera_available,
                error=self.error,
                fps=self.fps if self.camera_available else 0,
                settings=self.settings_dict(),
            )


monitor = Monitor()
atexit.register(monitor.stop.set)


@app.get('/')
def home():
    return jsonify(message='Classroom Monitor API', version='3.1')


@app.errorhandler(404)
def not_found(_error):
    return jsonify(
        error='Endpoint not found on the Flask API (port 5000).',
        hint='Open the FocusRoom frontend at http://localhost:5173 (or http://localhost:5174).',
    ), 404


@app.get('/stats')
@app.get('/focus')
def stats():
    return jsonify(monitor.snapshot())


@app.get('/health')
def health():
    return jsonify(backend='ok', camera_available=monitor.camera_available, monitoring=monitor.enabled)


@app.get('/students')
def students():
    return jsonify(students=monitor.snapshot()['students'])


@app.get('/events')
def events():
    return jsonify(events=monitor.snapshot()['event_log'])


@app.route('/settings', methods=['GET', 'POST'])
def settings():
    if request.method == 'GET':
        return jsonify(monitor.settings_dict())
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        return jsonify(error='invalid settings payload'), 400
    with monitor.lock:
        if 'attention_threshold' in payload:
            try:
                val = int(payload['attention_threshold'])
            except (TypeError, ValueError):
                return jsonify(error='attention_threshold must be an integer'), 400
            if not 40 <= val <= 95:
                return jsonify(error='attention_threshold must be between 40 and 95'), 400
            monitor.attention_threshold = val
        if 'drowsiness_seconds' in payload:
            try:
                val = float(payload['drowsiness_seconds'])
            except (TypeError, ValueError):
                return jsonify(error='drowsiness_seconds must be a number'), 400
            if not 1.0 <= val <= 5.0:
                return jsonify(error='drowsiness_seconds must be between 1.0 and 5.0'), 400
            monitor.drowsiness_seconds = round(val, 1)
        if 'camera_index' in payload:
            try:
                val = int(payload['camera_index'])
            except (TypeError, ValueError):
                return jsonify(error='camera_index must be an integer'), 400
            if not 0 <= val <= 10:
                return jsonify(error='camera_index must be between 0 and 10'), 400
            monitor.camera_index = val
    return jsonify(monitor.settings_dict())


@app.post('/session')
def session():
    action = (request.get_json(silent=True) or {}).get('action')
    if action not in ('start', 'pause', 'reset'):
        return jsonify(error='action must be start, pause, or reset'), 400
    with monitor.lock:
        if action == 'reset':
            monitor.reset()
        else:
            monitor.enabled = action == 'start'
            monitor.last_tick = time.monotonic()
            if action == 'pause':
                monitor.students = []
                monitor.jpeg = None
                monitor.camera_available = False
                monitor.error = None
    if action == 'start':
        monitor.ensure_worker()
    return jsonify(monitor.snapshot())


@app.get('/export')
def export():
    data = monitor.snapshot()
    output = io.StringIO(newline='')
    writer = csv.DictWriter(
        output,
        fieldnames=['timestamp', 'engagement', 'students', 'focused', 'distracted', 'drowsy'],
        restval=0,
        extrasaction='ignore',
    )
    writer.writeheader()
    writer.writerows(data['history'])
    return Response(output.getvalue(), mimetype='text/csv', headers={'Content-Disposition': 'attachment; filename=classroom-session.csv'})


@app.get('/export/json')
def export_json():
    data = monitor.snapshot()
    report = {
        'generated_at': time.strftime('%Y-%m-%dT%H:%M:%S'),
        'summary': {
            'study_duration': data['study_duration'],
            'average_attention': data['average_attention'],
            'peak_engagement': data['peak_engagement'],
            'low_engagement': data['low_engagement'],
            'distraction_events': data['distraction_events'],
            'status': data['status'],
        },
        'settings': data['settings'],
        'students': data['students'],
        'history': data['history'],
        'event_log': data['event_log'],
    }
    return Response(
        json.dumps(report, indent=2),
        mimetype='application/json',
        headers={'Content-Disposition': 'attachment; filename=classroom-session-report.json'},
    )


@app.get('/video_feed')
def video_feed():
    def frames():
        previous = -1
        while not monitor.stop.wait(.04):
            with monitor.lock:
                jpeg, sequence, enabled = monitor.jpeg, monitor.sequence, monitor.enabled
            if not enabled:
                return
            if jpeg and sequence != previous:
                previous = sequence
                yield b'--frame\r\nContent-Type: image/jpeg\r\n\r\n' + jpeg + b'\r\n'
    return Response(frames(), mimetype='multipart/x-mixed-replace; boundary=frame', headers={'Cache-Control': 'no-store'})


if __name__ == '__main__':
    app.run(host='127.0.0.1', port=int(os.getenv('PORT', '5000')), threaded=True, debug=False)
