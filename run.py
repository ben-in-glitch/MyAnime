import os
from pathlib import Path

import uvicorn
from dotenv import load_dotenv

if __name__ == "__main__":
    root = Path(__file__).resolve().parent
    load_dotenv(root / ".env")
    uvicorn.run(
        "project.main:app",
        reload=True,
        reload_dirs=[str(root)],
        port=int(os.getenv("MYANIME_PORT", "8000")),
    )
