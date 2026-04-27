from sqlalchemy import Column, Integer, String, DateTime, Text, Float
from sqlalchemy.sql import func

from app.database import Base


class PageView(Base):
    __tablename__ = "page_views"

    id = Column(Integer, primary_key=True, autoincrement=True)
    # Session / user
    session_id = Column(String(64), nullable=False, index=True)
    user_id = Column(String, nullable=True, index=True)
    # Page
    path = Column(String(512), nullable=False, index=True)
    referrer = Column(Text, nullable=True)
    # Timing
    timestamp = Column(DateTime, server_default=func.now(), index=True)
    duration = Column(Float, nullable=True)  # seconds on page
    # Device / browser
    user_agent = Column(Text, nullable=True)
    browser = Column(String(100), nullable=True)
    browser_version = Column(String(50), nullable=True)
    os = Column(String(100), nullable=True)
    os_version = Column(String(50), nullable=True)
    device_type = Column(String(20), nullable=True)  # desktop, mobile, tablet
    # Screen
    screen_width = Column(Integer, nullable=True)
    screen_height = Column(Integer, nullable=True)
    viewport_width = Column(Integer, nullable=True)
    viewport_height = Column(Integer, nullable=True)
    pixel_ratio = Column(Float, nullable=True)
    # Locale
    language = Column(String(20), nullable=True)
    timezone = Column(String(100), nullable=True)
    # Network / connection
    connection_type = Column(String(50), nullable=True)  # 4g, 3g, wifi
    ip_address = Column(String(45), nullable=True)
    # Geo (derived from IP)
    country = Column(String(100), nullable=True)
    city = Column(String(100), nullable=True)
    # Context
    is_pwa = Column(String(10), nullable=True)  # standalone, browser
    theme = Column(String(10), nullable=True)  # dark, light
    touch_support = Column(String(5), nullable=True)  # true/false
    cookies_enabled = Column(String(5), nullable=True)
    do_not_track = Column(String(5), nullable=True)
    # UTM
    utm_source = Column(String(200), nullable=True)
    utm_medium = Column(String(200), nullable=True)
    utm_campaign = Column(String(200), nullable=True)
