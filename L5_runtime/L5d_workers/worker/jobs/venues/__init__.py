"""Venue-related worker jobs."""

from worker.jobs.registry import register_job_handler
from worker.jobs.venues.geocode import VenueGeocodeJob


def register_venue_jobs(l4b_data_access_url: str, **_: object) -> None:
    register_job_handler(
        "venues.geocode",
        VenueGeocodeJob(l4b_data_access_url),
    )
