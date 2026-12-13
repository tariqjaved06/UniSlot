"""Run the local Windows backend with a per-process graceful stop signal."""

import asyncio
import os
from pathlib import Path
import sys

import uvicorn


async def serve(port: int, state: Path) -> None:
    pid = str(os.getpid())
    stop = state.with_suffix(f".{pid}.stop")
    server = uvicorn.Server(uvicorn.Config("app.main:app", host="127.0.0.1", port=port))

    async def watch_stop() -> None:
        while not stop.exists():
            await asyncio.sleep(0.25)
        server.should_exit = True

    with state.open("x", encoding="ascii") as marker:
        marker.write(pid)
    watcher = asyncio.create_task(watch_stop())
    try:
        await server.serve()
    finally:
        watcher.cancel()
        await asyncio.gather(watcher, return_exceptions=True)
        state.unlink(missing_ok=True)
        stop.unlink(missing_ok=True)


if __name__ == "__main__":
    asyncio.run(serve(int(sys.argv[1]), Path(sys.argv[2])))
