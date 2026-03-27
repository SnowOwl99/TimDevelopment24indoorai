"""
Entry point for running the scheduler as a module.
Usage: python -m scheduler
"""

import sys
import os
from pathlib import Path

# Add the parent directory to path to ensure imports work
_scheduler_dir = Path(__file__).parent.parent
if str(_scheduler_dir) not in sys.path:
    sys.path.insert(0, str(_scheduler_dir))

# Import and run main directly
if __name__ == "__main__":
    print("=" * 60)
    print("L5e Scheduler - Starting")
    print("=" * 60)
    print()
    
    try:
        # Import all dependencies first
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
        
        # Now define main function inline (since main.py is empty on disk)
        import time
        import signal
        import logging
        from datetime import datetime
        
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
        
        def process_due_schedule(schedule, config, db) -> bool:
            """Process a single due schedule."""
            try:
                job_def = get_job_definition(db, schedule.job_definition_id)
                if job_def is None:
                    logger.error(f"Job definition {schedule.job_definition_id} not found")
                    return False
                if not job_def.is_enabled:
                    logger.warning(f"Job definition {job_def.job_type} is disabled")
                    return False
                
                scheduled_for_utc = schedule.next_run_at_utc or datetime.utcnow()
                next_run_utc = calculate_next_run(
                    cron_expression=schedule.cron_expression,
                    timezone=schedule.timezone,
                    from_time=scheduled_for_utc,
                )
                if next_run_utc is None:
                    logger.error(f"Failed to calculate next run")
                    return False
                
                job_run = create_job_run(
                    db=db,
                    job_definition_id=schedule.job_definition_id,
                    job_schedule_id=schedule.job_schedule_id,
                    scheduled_for_utc=scheduled_for_utc,
                    payload_json=schedule.schedule_payload_json,
                    priority=job_def.default_priority,
                )
                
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
                    return False
                
                update_schedule_timestamps(
                    db=db,
                    schedule_id=schedule.job_schedule_id,
                    last_run_utc=datetime.utcnow(),
                    next_run_utc=next_run_utc,
                )
                
                log_job_triggered(
                    schedule_id=schedule.job_schedule_id,
                    job_run_id=job_run.job_run_id,
                    job_definition_id=job_def.job_definition_id,
                    job_type=job_def.job_type,
                    scheduled_for_utc=scheduled_for_utc,
                )
                
                logger.info(f"Successfully triggered job {job_def.job_type} (run {job_run.job_run_id})")
                return True
            except Exception as e:
                logger.error(f"Error processing schedule: {e}", exc_info=True)
                return False
        
        def poll_schedules(config) -> None:
            """Single polling iteration."""
            db = get_db_session()
            try:
                due_schedules = get_due_schedules(db, max_batch_size=config.max_batch_size)
                if not due_schedules:
                    logger.debug("No due schedules found")
                    return
                logger.info(f"Processing {len(due_schedules)} due schedule(s)")
                for schedule in due_schedules:
                    if _shutdown_requested:
                        break
                    process_due_schedule(schedule, config, db)
            except Exception as e:
                logger.error(f"Error in polling iteration: {e}", exc_info=True)
            finally:
                db.close()
        
        def main() -> None:
            """Main entry point."""
            global _shutdown_requested
            print("L5e Scheduler starting...", flush=True)
            signal.signal(signal.SIGTERM, signal_handler)
            signal.signal(signal.SIGINT, signal_handler)
            
            try:
                config = load_config()
                print(f"Configuration loaded - Enabled: {config.enabled}, Poll interval: {config.poll_interval_seconds}s", flush=True)
                logger.info("Configuration loaded")
            except Exception as e:
                print(f"ERROR: Failed to load configuration: {e}", flush=True)
                import traceback
                traceback.print_exc()
                sys.exit(1)
            
            logging.getLogger().setLevel(getattr(logging, config.log_level.upper()))
            
            if not config.enabled:
                print("Scheduler is disabled, exiting", flush=True)
                sys.exit(0)
            
            try:
                init_database(config.database_url)
                print("Database initialized", flush=True)
                logger.info("Database initialized")
            except Exception as e:
                print(f"ERROR: Failed to initialize database: {e}", flush=True)
                import traceback
                traceback.print_exc()
                sys.exit(1)
            
            if config.audit_database_url:
                try:
                    init_audit_logger(config.audit_database_url)
                    logger.info("Audit logger initialized")
                except Exception as e:
                    logger.warning(f"Failed to initialize audit logger: {e}")
            else:
                logger.info("Audit database URL not configured - audit logging disabled")
            
            logger.info(f"Starting scheduler (poll interval: {config.poll_interval_seconds}s)")
            
            try:
                while not _shutdown_requested:
                    poll_schedules(config)
                    if not _shutdown_requested:
                        time.sleep(config.poll_interval_seconds)
            except KeyboardInterrupt:
                logger.info("Received keyboard interrupt")
            except Exception as e:
                logger.error(f"Fatal error: {e}", exc_info=True)
                sys.exit(1)
            finally:
                logger.info("Scheduler shutting down gracefully")
        
        # Run main
        main()
        
    except KeyboardInterrupt:
        print("\nScheduler stopped by user")
    except Exception as e:
        print(f"\nFATAL ERROR: {e}")
        import traceback
        traceback.print_exc()
        sys.exit(1)

