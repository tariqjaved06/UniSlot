"""Filesystem locations shared by the API, CLI tools and scripts."""

from pathlib import Path

# backend/app/core/config.py -> project root is three levels above this package.
PROJECT_ROOT = Path(__file__).resolve().parents[3]
BACKEND_ROOT = PROJECT_ROOT / "backend"
FRONTEND_DIST = PROJECT_ROOT / "frontend" / "dist"
DATABASE_DIR = PROJECT_ROOT / "database"
