"""
Main entry point for L5d Workers.

Consumes messages from Azure Service Bus and executes jobs.
"""

import sys
import signal
import logging
from pathlib import Path

# Add parent directory to path
_worker_dir = Path(__file__).parent.parent.resolve()
_worker_dir_str = str(_worker_dir)

# Ensure parent directory is in path
if _worker_dir_str not in sys.path:
    sys.path.insert(0, _worker_dir_str)

# Configure logging first
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s',
)
logger = logging.getLogger(__name__)

_shutdown_requested = False


def signal_handler(signum, frame):
    """Handle shutdown signals."""
    global _shutdown_requested
    logger.info(f"Received signal {signum}, initiating graceful shutdown...")
    _shutdown_requested = True


def main() -> None:
    """Main worker loop."""
    global _shutdown_requested
    
    # Import worker modules here (inside main) to avoid module-level import issues
    try:
        from worker.config import load_config
        from worker.store import init_database
        from worker.audit import init_audit_logger
        from worker.consumer import consume_messages, handle_job_message
        from worker.consumer.email_consumer import consume_email_messages
        from worker.presence import start_presence_heartbeat, stop_presence_heartbeat
        from worker.jobs.workforce import register_workforce_jobs
        from worker.jobs.facilities import register_facilities_jobs
        from worker.jobs.invoices import register_invoice_jobs
        from worker.jobs.spendcloud import register_spendcloud_jobs
        from worker.jobs.exact import register_exact_jobs
        from worker.jobs.email import register_email_jobs
        from worker.jobs.hr import register_hr_jobs
        from worker.jobs.venues import register_venue_jobs
    except ImportError as e:
        print(f"ERROR: Failed to import worker modules: {e}", file=sys.stderr)
        print(f"Python path: {sys.path[:3]}...", file=sys.stderr)
        print(f"Worker dir: {_worker_dir_str}", file=sys.stderr)
        import traceback
        traceback.print_exc()
        sys.exit(1)
    
    print("L5d Workers starting...", flush=True)
    
    # Setup signal handlers
    signal.signal(signal.SIGTERM, signal_handler)
    signal.signal(signal.SIGINT, signal_handler)
    
    try:
        # Load configuration
        config = load_config()
        print(f"Configuration loaded - Queue: {config.default_queue_name}, Max concurrent: {config.max_concurrent_jobs}", flush=True)
        logger.info("Configuration loaded")
    except Exception as e:
        print(f"ERROR: Failed to load configuration: {e}", flush=True)
        logger.error(f"Failed to load configuration: {e}")
        import traceback
        traceback.print_exc()
        sys.exit(1)
    
    # Set log level
    logging.getLogger().setLevel(getattr(logging, config.log_level.upper()))
    
    try:
        # Initialize database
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
    
    # Register job handlers
    try:
        register_workforce_jobs(config.l4b_data_access_url)
        register_facilities_jobs(
            l4b_data_access_url=config.l4b_data_access_url,
            bureau_de_wit_base_url=config.bureau_de_wit_base_url,
            bureau_de_wit_access_key=config.bureau_de_wit_access_key,
            bureau_de_wit_maxnumberofaudits=config.bureau_de_wit_maxnumberofaudits,
            bureau_de_wit_maxnumberoflabreports=config.bureau_de_wit_maxnumberoflabreports,
        )
        # Register invoice router job handlers
        register_invoice_jobs(
            l4b_data_access_url=config.l4b_data_access_url,
            l4a_app_services_url=config.l4a_app_services_url,
        )
        # Register SpendCloud sync job handlers
        register_spendcloud_jobs(config.l4b_data_access_url)
        # Register Exact Online sync job handlers
        register_exact_jobs(config.l4b_data_access_url)
        # Register LucaNet sync job handlers
        from worker.jobs.lucanet import register_lucanet_jobs
        register_lucanet_jobs(config.l4b_data_access_url)
        # Register email job handlers
        register_email_jobs(config.l4a_app_services_url)
        # Register HR job handlers (Loket signature polling)
        register_hr_jobs(config.l4b_data_access_url)
        # Register venue job handlers (geocoding)
        register_venue_jobs(config.l4b_data_access_url)
        # Register media job handlers
        from worker.jobs.media import MediaProcessScanJob
        from worker.jobs.registry import register_job_handler
        register_job_handler("media.process.scan", MediaProcessScanJob(config.l4b_data_access_url))
        from worker.jobs.registry import get_registered_job_types
        job_types = get_registered_job_types()
        logger.info("Job handlers registered: %s", job_types)
        print(f"Registered job types ({len(job_types)}): {', '.join(job_types)}", flush=True)
    except Exception as e:
        logger.error(f"Failed to register job handlers: {e}", exc_info=True)
        sys.exit(1)
    
    # Start message consumption
    logger.info(f"Starting message consumption from queue: {config.default_queue_name}")
    print(f"Starting message consumption from queue: {config.default_queue_name}", flush=True)
    start_presence_heartbeat(config)

    # Start email consumer in a separate thread (uses email-send queue, calls L4b for send)
    import threading

    email_thread = threading.Thread(
        target=consume_email_messages,
        kwargs={
            "connection_string": config.service_bus_connection_string,
            "queue_name": config.email_queue_name,
            "l4b_url": config.l4b_data_access_url,
            "db_url": config.database_url,
            "shutdown_flag": lambda: _shutdown_requested,
            "max_lock_duration": config.email_queue_max_lock_duration,
        },
        daemon=True,
    )
    email_thread.start()
    logger.info("Email consumer thread started for queue: %s", config.email_queue_name)

    try:
        consume_messages(
            connection_string=config.service_bus_connection_string,
            queue_name=config.default_queue_name,
            message_handler=handle_job_message,
            max_concurrent=config.max_concurrent_jobs,
            receive_timeout=config.message_receive_timeout,
            max_message_lock_duration=config.max_message_lock_duration,
            shutdown_flag=lambda: _shutdown_requested,
            lock_renewal_duration=config.lock_renewal_duration,
        )
    except KeyboardInterrupt:
        logger.info("Received keyboard interrupt")
    except Exception as e:
        logger.error(f"Fatal error in main loop: {e}", exc_info=True)
        sys.exit(1)
    finally:
        stop_presence_heartbeat()
        logger.info("Worker shutting down gracefully")


if __name__ == "__main__":
    # Force output immediately
    sys.stdout.flush()
    sys.stderr.flush()
    
    try:
        print("=" * 60, flush=True)
        print("L5d Workers - Starting", flush=True)
        print("=" * 60, flush=True)
        sys.stdout.flush()
        main()
    except KeyboardInterrupt:
        print("\nWorker stopped by user", flush=True)
        sys.exit(0)
    except Exception as e:
        print(f"\nFATAL ERROR: {e}", flush=True, file=sys.stderr)
        import traceback
        traceback.print_exc()
        sys.exit(1)
