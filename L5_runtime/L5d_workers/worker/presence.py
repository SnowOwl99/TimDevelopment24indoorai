"""
Redis-backed worker presence heartbeat.

Used for live worker counts and busy/available signals without DB persistence.
"""

from __future__ import annotations

import json
import logging
import threading
import time
from dataclasses import dataclass, field
from datetime import datetime, timezone

import redis

from worker.config import WorkerConfig

logger = logging.getLogger(__name__)


@dataclass
class _PresenceState:
    lock: threading.Lock = field(default_factory=threading.Lock)
    running_count: int = 0
    running_task_types: set[str] = field(default_factory=set)
    queue_names: set[str] = field(default_factory=set)


_state = _PresenceState()
_stop_event: threading.Event | None = None
_thread: threading.Thread | None = None
_redis_client: redis.Redis | None = None
_worker_id: str | None = None
_key_prefix: str | None = None
_ttl_seconds: int = 90


def _heartbeat_key() -> str:
    assert _worker_id is not None
    assert _key_prefix is not None
    return f"{_key_prefix}{_worker_id}"


def _heartbeat_payload() -> str:
    with _state.lock:
        payload = {
            "worker_instance_id": _worker_id,
            "status": "busy" if _state.running_count > 0 else "idle",
            "current_running_jobs": _state.running_count,
            "running_task_types": sorted(_state.running_task_types),
            "queue_names": sorted(_state.queue_names),
            "last_seen_at": datetime.now(timezone.utc).isoformat(),
        }
    return json.dumps(payload)


def _heartbeat_loop(interval_seconds: int) -> None:
    assert _redis_client is not None
    while _stop_event is not None and not _stop_event.wait(timeout=interval_seconds):
        try:
            _redis_client.set(_heartbeat_key(), _heartbeat_payload(), ex=max(5, _ttl_seconds))
        except Exception as exc:
            logger.warning("Worker presence heartbeat write failed: %s", str(exc))


def start_presence_heartbeat(config: WorkerConfig) -> None:
    """Start periodic Redis heartbeat. No-op if REDIS_URL is not configured."""
    global _stop_event, _thread, _redis_client, _worker_id, _key_prefix, _ttl_seconds
    if not config.redis_url:
        logger.info("Worker presence heartbeat disabled (REDIS_URL not configured)")
        return
    if _thread is not None:
        return

    _worker_id = config.worker_instance_id
    _key_prefix = config.worker_presence_prefix
    _ttl_seconds = max(10, int(config.worker_presence_ttl_seconds))
    with _state.lock:
        _state.queue_names.add(config.default_queue_name)

    try:
        _redis_client = redis.from_url(config.redis_url, decode_responses=True)
        _redis_client.set(_heartbeat_key(), _heartbeat_payload(), ex=max(5, _ttl_seconds))
    except Exception as exc:
        logger.warning("Worker presence heartbeat unavailable: %s", str(exc))
        _redis_client = None
        return

    _stop_event = threading.Event()
    interval_seconds = max(3, int(config.worker_presence_heartbeat_seconds))
    _thread = threading.Thread(
        target=_heartbeat_loop,
        args=(interval_seconds,),
        name="worker-presence-heartbeat",
        daemon=True,
    )
    _thread.start()
    logger.info("Worker presence heartbeat started for %s", _worker_id)


def stop_presence_heartbeat() -> None:
    """Stop heartbeat and remove worker key."""
    global _stop_event, _thread, _redis_client
    if _stop_event is not None:
        _stop_event.set()
    if _thread is not None:
        _thread.join(timeout=2.0)
    if _redis_client is not None:
        try:
            _redis_client.delete(_heartbeat_key())
        except Exception:
            pass
    _stop_event = None
    _thread = None
    _redis_client = None


def mark_job_started(job_type: str) -> None:
    with _state.lock:
        _state.running_count += 1
        if job_type:
            _state.running_task_types.add(job_type)


def mark_job_finished(job_type: str) -> None:
    with _state.lock:
        _state.running_count = max(0, _state.running_count - 1)
        if _state.running_count == 0:
            _state.running_task_types.clear()
        elif job_type and job_type in _state.running_task_types:
            # Keep type if multiple jobs with same type may still run.
            pass
