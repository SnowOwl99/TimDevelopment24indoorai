"""
Main scheduler loop orchestrator.
Polls schedules, processes due jobs, and enqueues to Azure Service Bus.
"""

import time
import signal
import sys
import os
import logging
from datetime import datetime
from typing import Optional
from pathlib import Path

# Add parent directory to path ALWAYS (needed for both module and script execution)
# This allows imports to work when running: python scheduler/main.py
_scheduler_dir = Path(__file__).parent.parent
if str(_scheduler_dir) not in sys.path:
    sys.path.insert(0, str(_scheduler_dir))

from scheduler.config import load_config
from scheduler.store import (
    init_database,
    get_db_session,
    get_due_schedules,
    get_job_definition,
    create_job_run,
    update_schedule_timestamps,
)
from scheduler.cron import calculate_next_run
from scheduler.enqueue import enqueue_job_run
from scheduler.audit import init_audit_logger, log_job_triggered

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s',
)
logger = logging.getLogger(__name__)

# Global flag for graceful shutdown
_shutdown_requested = False


def signal_handler(signum, frame):
    """Handle shutdown signals."""
    global _shutdown_requested
    logger.info(f"Received signal {signum}, initiating graceful shutdown...")
    _shutdown_requested = True


def process_due_schedule(
    schedule,
    config,
    db,
) -> bool:
    """
    Process a single due schedule: create job run, enqueue, update timestamps.
    
    Args:
        schedule: JobSchedule object
        config: SchedulerConfig
        db: Database session
        
    Returns:
        True if successful, False otherwise
    """
    try:
        # Get job definition
        job_def = get_job_definition(db, schedule.job_definition_id)
        if job_def is None:
            logger.error(f"Job definition {schedule.job_definition_id} not found for schedule {schedule.job_schedule_id}")
            return False
        
        if not job_def.is_enabled:
            logger.warning(f"Job definition {job_def.job_type} is disabled, skipping schedule {schedule.job_schedule_id}")
            return False
        
        # Calculate next run time
        scheduled_for_utc = schedule.next_run_at_utc or datetime.utcnow()
        next_run_utc = calculate_next_run(
            cron_expression=schedule.cron_expression,
            timezone=schedule.timezone,
            from_time=scheduled_for_utc,
        )
        
        if next_run_utc is None:
            logger.error(f"Failed to calculate next run for schedule {schedule.job_schedule_id}")
            return False
        
        # Create job run
        job_run = create_job_run(
            db=db,
            job_definition_id=schedule.job_definition_id,
            job_schedule_id=schedule.job_schedule_id,
            scheduled_for_utc=scheduled_for_utc,
            payload_json=schedule.schedule_payload_json,
            priority=job_def.default_priority,
        )
        
        # Enqueue to Azure Service Bus
        enqueue_success = enqueue_job_run(
            connection_string=config.service_bus_connection_string,
            queue_name=job_def.default_queue_name or config.default_queue_name,
            job_run_id=job_run.job_run_id,
            job_definition_id=job_def.job_definition_id,
            job_type=job_def.job_type,
            payload_json=schedule.schedule_payload_json,
            priority=job_def.default_priority,
            scheduled_for_utc=scheduled_for_utc,
            job_schedule_id=schedule.job_schedule_id,
        )
        
        if not enqueue_success:
            logger.error(f"Failed to enqueue job run {job_run.job_run_id}")
            # Note: Job run is already created, worker will pick it up later or it will be retried
            return False
        
        # Update schedule timestamps
        update_schedule_timestamps(
            db=db,
            schedule_id=schedule.job_schedule_id,
            last_run_utc=datetime.utcnow(),
            next_run_utc=next_run_utc,
        )
        
        # Log audit event
        log_job_triggered(
            schedule_id=schedule.job_schedule_id,
            job_run_id=job_run.job_run_id,
            job_definition_id=job_def.job_definition_id,
            job_type=job_def.job_type,
            scheduled_for_utc=scheduled_for_utc,
        )
        
        logger.info(
            f"Successfully triggered job {job_def.job_type} "
            f"(run {job_run.job_run_id}) from schedule {schedule.job_schedule_id}. "
            f"Next run: {next_run_utc}"
        )
        
        return True
        
    except Exception as e:
        logger.error(f"Error processing schedule {schedule.job_schedule_id}: {e}", exc_info=True)
        return False


def poll_schedules(config) -> None:
    """Single polling iteration: get due schedules and process them."""
    db = get_db_session()
    
    try:
        due_schedules = get_due_schedules(db, max_batch_size=config.max_batch_size)
        
        if not due_schedules:
            logger.debug("No due schedules found")
            return
        
        logger.info(f"Processing {len(due_schedules)} due schedule(s)")
        
        for schedule in due_schedules:
            if _shutdown_requested:
                logger.info("Shutdown requested, stopping schedule processing")
                break
            
            process_due_schedule(schedule, config, db)
        
    except Exception as e:
        logger.error(f"Error in polling iteration: {e}", exc_info=True)
    finally:
        db.close()


def main() -> None:
    """Main entry point for the scheduler."""
    global _shutdown_requested
    
    print("L5e Scheduler starting...", flush=True)
    
    # Register signal handlers
    signal.signal(signal.SIGTERM, signal_handler)
    signal.signal(signal.SIGINT, signal_handler)
    
    # Load configuration
    try:
        config = load_config()
        print(f"Configuration loaded - Enabled: {config.enabled}, Poll interval: {config.poll_interval_seconds}s", flush=True)
        logger.info("Configuration loaded")
    except Exception as e:
        print(f"ERROR: Failed to load configuration: {e}", flush=True)
        logger.error(f"Failed to load configuration: {e}")
        import traceback
        traceback.print_exc()
        sys.exit(1)
    
    # Set log level
    logging.getLogger().setLevel(getattr(logging, config.log_level.upper()))
    
    # Check if enabled
    if not config.enabled:
        print("Scheduler is disabled in config, exiting", flush=True)
        logger.info("Scheduler is disabled, exiting")
        sys.exit(0)
    
    # Initialize database
    try:
        init_database(config.database_url)
        print("Database initialized", flush=True)
        logger.info("Database initialized")
    except Exception as e:
        print(f"ERROR: Failed to initialize database: {e}", flush=True)
        logger.error(f"Failed to initialize database: {e}")
        import traceback
        traceback.print_exc()
        sys.exit(1)
    
    # Initialize audit logger (optional)
    if config.audit_database_url:
        try:
            init_audit_logger(config.audit_database_url)
            logger.info("Audit logger initialized")
        except Exception as e:
            logger.warning(f"Failed to initialize audit logger: {e} (continuing without audit)")
    else:
        logger.info("Audit database URL not configured - audit logging disabled")
    
    # Main polling loop
    logger.info(f"Starting scheduler (poll interval: {config.poll_interval_seconds}s)")
    
    try:
        while not _shutdown_requested:
            poll_schedules(config)
            
            if not _shutdown_requested:
                time.sleep(config.poll_interval_seconds)
    
    except KeyboardInterrupt:
        logger.info("Received keyboard interrupt")
    except Exception as e:
        logger.error(f"Fatal error in main loop: {e}", exc_info=True)
        sys.exit(1)
    finally:
        logger.info("Scheduler shutting down gracefully")
        # Cleanup can be added here if needed


if __name__ == "__main__":
    try:
        print("=" * 60, flush=True)
        print("L5e Scheduler - Starting", flush=True)
        print("=" * 60, flush=True)
        main()
    except KeyboardInterrupt:
        print("\nScheduler stopped by user", flush=True)
    except Exception as e:
        print(f"\nFATAL ERROR: {e}", flush=True)
        import traceback
        traceback.print_exc()
        sys.exit(1)
