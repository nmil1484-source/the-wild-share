#!/usr/bin/env python3
"""
WSGI entry point for The Wild Share application
"""
import os
import sys

# The server lives in backend/, so make its 'src' package importable from here
backend_dir = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'backend')
sys.path.insert(0, backend_dir)

# Now import the app from src.main
from src.main import app

if __name__ == "__main__":
    app.run()

