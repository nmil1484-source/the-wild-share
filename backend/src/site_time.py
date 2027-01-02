"""The site's calendar. Rental dates have no time zone, so every rule uses one shared 'today'."""
import os
from datetime import datetime
from zoneinfo import ZoneInfo

SITE_TIMEZONE = ZoneInfo(os.environ.get('SITE_TIMEZONE') or 'America/Los_Angeles')


def today():
    return datetime.now(SITE_TIMEZONE).date()


def is_daytime():
    """Whether it is late enough in the day to email people and pay owners"""
    return datetime.now(SITE_TIMEZONE).hour >= 7
