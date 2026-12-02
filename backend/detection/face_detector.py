import math
import time
from dataclasses import dataclass, field
from typing import Dict, List, Tuple

import cv2


# OpenCV's bundled Haar cascades keep the project self-contained and easy to run
# on a college lab machine. The eye detector is used as a lightweight facial
# feature/landmark signal; no identity recognition is performed.
FACE_CASCADE = cv2.CascadeClassifier(
    cv2.data.haarcascades + "haarcascade_frontalface_default.xml"
)
EYE_CASCADE = cv2.CascadeClassifier(
    cv2.data.haarcascades + "haarcascade_eye_tree_eyeglasses.xml"
)


@dataclass
class StudentTrack:
    student_id: int
    bbox: Tuple[int, int, int, int]
    score: float = 100.0
    status: str = "Focused"
    eye_state: str = "Eyes detected"
    head_direction: str = "Forward"
    last_seen: float = field(default_factory=time.time)
    closed_frames: int = 0
    distraction_frames: int = 0
    focused_frames: int = 0
    events: int = 0
    eyes_missing_since: float = 0.0


class StudentTracker:
    """Simple centroid tracker suitable for a real-time academic prototype."""

    def __init__(self, max_distance: int = 120, max_missing: int = 20):
        self.max_distance = max_distance
        self.max_missing = max_missing
        self.next_id = 1
        self.tracks: Dict[int, StudentTrack] = {}
        self.visible_ids = set()

    @staticmethod
    def center(bbox):
        x, y, w, h = bbox
        return x + w // 2, y + h // 2

    def update(self, detections: List[Tuple[int, int, int, int]]) -> Dict[int, StudentTrack]:
        now = time.time()
        unmatched = set(range(len(detections)))
        previous = list(self.tracks.values())

        # Greedy nearest-centroid assignment. For a classroom prototype this is
        # fast, deterministic and avoids adding another tracking dependency.
        pairs = []
        for track in previous:
            tx, ty = self.center(track.bbox)
            for index, bbox in enumerate(detections):
                if index not in unmatched:
                    continue
                dx, dy = self.center(bbox)
                distance = math.hypot(tx - dx, ty - dy)
                pairs.append((distance, track.student_id, index))

        used_tracks = set()
        self.visible_ids = set()
        for distance, student_id, index in sorted(pairs):
            if distance > self.max_distance or student_id in used_tracks or index not in unmatched:
                continue
            track = self.tracks[student_id]
            track.bbox = detections[index]
            track.last_seen = now
            used_tracks.add(student_id)
            self.visible_ids.add(student_id)
            unmatched.remove(index)

        # New detections get new anonymous IDs.
        for index in unmatched:
            bbox = detections[index]
            self.tracks[self.next_id] = StudentTrack(
                student_id=self.next_id,
                bbox=bbox,
            )
            self.visible_ids.add(self.next_id)
            self.next_id += 1

        # Remove tracks that have disappeared for too long.
        stale = [
            student_id
            for student_id, track in self.tracks.items()
            if now - track.last_seen > self.max_missing / 10.0
        ]
        for student_id in stale:
            del self.tracks[student_id]

        return self.tracks


def _detect_eyes(gray_face, face_w, face_h):
    """Return eye centers relative to the face crop."""
    upper = gray_face[: max(1, int(face_h * 0.62)), :]
    eyes = EYE_CASCADE.detectMultiScale(
        upper,
        scaleFactor=1.1,
        minNeighbors=5,
        minSize=(max(8, face_w // 10), max(8, face_h // 12)),
    )

    candidates = []
    for ex, ey, ew, eh in eyes:
        # Reject very low or unusually large detections.
        if ey < face_h * 0.55 and ew < face_w * 0.55:
            candidates.append((ex + ew // 2, ey + eh // 2, ew, eh))

    candidates.sort(key=lambda item: item[0])
    return candidates[:2]


def _analyse_student(frame, track: StudentTrack, drowsiness_seconds: float = 2.0):
    x, y, w, h = track.bbox
    frame_h, frame_w = frame.shape[:2]

    x = max(0, x)
    y = max(0, y)
    w = min(w, frame_w - x)
    h = min(h, frame_h - y)

    if w <= 0 or h <= 0:
        return track

    gray = cv2.cvtColor(frame[y:y + h, x:x + w], cv2.COLOR_BGR2GRAY)
    eyes = _detect_eyes(gray, w, h)

    # Eye signal: two eyes = strong evidence of alert/facing-camera state.
    # One eye = possible turn/occlusion. No eyes for several frames = possible
    # eye closure/drowsiness. This is a heuristic, not a medical classifier.
    if len(eyes) >= 2:
        track.eyes_missing_since = 0.0
        track.closed_frames = max(0, track.closed_frames - 2)
        track.eye_state = "Eyes open"
        eye_score = 100
    elif len(eyes) == 1:
        track.eyes_missing_since = 0.0
        track.closed_frames = 0
        track.eye_state = "One eye / turned"
        eye_score = 65
    else:
        if not track.eyes_missing_since:
            track.eyes_missing_since = time.monotonic()
        track.closed_frames += 1
        track.eye_state = "Eyes not detected"
        eye_score = 35 if track.closed_frames < 8 else 15

    # Lightweight head-direction proxy from eye symmetry + face geometry.
    # It deliberately avoids identifying the person.
    face_center_x = w / 2
    if len(eyes) >= 2:
        eye_mid_x = (eyes[0][0] + eyes[1][0]) / 2
        symmetry_offset = (eye_mid_x - face_center_x) / max(1, w)
    elif len(eyes) == 1:
        symmetry_offset = (eyes[0][0] - face_center_x) / max(1, w)
    else:
        symmetry_offset = 0.0

    possible_drowsiness = bool(track.eyes_missing_since and time.monotonic() - track.eyes_missing_since >= drowsiness_seconds)
    if len(eyes) == 1:
        head_direction = "Looking sideways"
    elif possible_drowsiness:
        head_direction = "Head down / eyes closed"
    elif abs(symmetry_offset) > 0.12:
        head_direction = "Looking sideways"
    else:
        head_direction = "Forward"

    track.head_direction = head_direction

    if possible_drowsiness:
        status = "Drowsy"
        head_score = 35
    elif head_direction != "Forward" or not eyes:
        status = "Distracted"
        head_score = 45
    elif len(eyes) == 1:
        status = "Distracted"
        head_score = 55
    else:
        status = "Focused"
        head_score = 100

    # Weighted attention score required by the project specification.
    score = (eye_score * 0.55) + (head_score * 0.45)
    track.score = max(0.0, min(100.0, (track.score * 0.75) + (score * 0.25)))

    previous_status = track.status
    track.status = status
    if status == "Focused":
        track.focused_frames += 1
    else:
        track.distraction_frames += 1
        if previous_status == "Focused":
            track.events += 1

    # Draw facial feature points. These are feature landmarks derived from the
    # detected eye regions, not biometric identity landmarks.
    for ex, ey, ew, eh in eyes:
        cx = x + ex
        cy = y + ey
        cv2.circle(frame, (cx, cy), 4, (255, 220, 70), -1)

    color = {
        "Focused": (50, 205, 50),
        "Distracted": (0, 165, 255),
        "Drowsy": (80, 80, 255),
    }.get(status, (255, 255, 255))

    cv2.rectangle(frame, (x, y), (x + w, y + h), color, 2)
    cv2.rectangle(frame, (x, max(0, y - 72)), (x + w, y), color, -1)
    label = f"Student {track.student_id:02d} | {round(track.score)}% | {status}"
    cv2.putText(
        frame,
        label,
        (x + 6, max(18, y - 48)),
        cv2.FONT_HERSHEY_SIMPLEX,
        0.48,
        (255, 255, 255),
        1,
        cv2.LINE_AA,
    )
    cv2.putText(
        frame,
        f"Eyes: {track.eye_state} | Head: {track.head_direction}",
        (x + 6, max(34, y - 28)),
        cv2.FONT_HERSHEY_SIMPLEX,
        0.38,
        (255, 255, 255),
        1,
        cv2.LINE_AA,
    )

    return track


def process_frame(frame, tracker: StudentTracker, drowsiness_seconds: float = 2.0):
    """Detect, track and analyse every visible student in a frame."""
    gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
    gray = cv2.equalizeHist(gray)
    frame_h, frame_w = frame.shape[:2]

    faces = FACE_CASCADE.detectMultiScale(
        gray,
        scaleFactor=1.08,
        minNeighbors=5,
        minSize=(60, 60),
    )

    detections = [tuple(map(int, face)) for face in faces]
    tracks = tracker.update(detections)

    visible = [track for sid, track in tracks.items() if sid in tracker.visible_ids]
    for track in visible:
        _analyse_student(frame, track, drowsiness_seconds=drowsiness_seconds)

    # Header / aggregate metrics.
    focused = sum(t.status == "Focused" for t in visible)
    distracted = sum(t.status == "Distracted" for t in visible)
    drowsy = sum(t.status == "Drowsy" for t in visible)
    engagement = round(sum(t.score for t in visible) / len(visible)) if visible else 0

    cv2.rectangle(frame, (0, 0), (frame_w, 48), (7, 17, 31), -1)
    cv2.putText(
        frame,
        f"Students: {len(visible)} | Engagement: {engagement}% | Focused: {focused} | Distracted: {distracted} | Drowsy: {drowsy}",
        (14, 31),
        cv2.FONT_HERSHEY_SIMPLEX,
        0.48,
        (240, 248, 255),
        1,
        cv2.LINE_AA,
    )

    return frame, visible
