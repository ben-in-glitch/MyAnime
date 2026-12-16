from pathlib import Path

import uvicorn

if __name__ == "__main__":
    uvicorn.run("project.main:app",
                reload=True,
                reload_dirs=[str(Path(__file__).resolve().parent)],
                port = 8001)
