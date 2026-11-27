import pathlib
import sys

ROOT_DIR = pathlib.Path(__file__).resolve().parent.parent
PYTHON_APP_DIR = ROOT_DIR / "python_app"
if str(PYTHON_APP_DIR) not in sys.path:
    sys.path.insert(0, str(PYTHON_APP_DIR))

from main import app  # noqa: E402, F401
