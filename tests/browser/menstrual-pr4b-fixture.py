"""Serve a production Penumbra build and real menstrual routes on a disposable database.

Run with AionHome's test Python after building Penumbra. The backend modules
come from a tracked checkout snapshot and never open the supplied repo's data.
"""

import argparse
import asyncio
import importlib.util
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory

import pytest
import uvicorn


def serve(backend: Path, dist: Path, port: int) -> None:
    if not (dist / "index.html").is_file():
        raise RuntimeError("Build Penumbra before starting the fixture")

    with TemporaryDirectory(prefix="menstrual-pr4b-") as directory:
        work = Path(directory)
        source = work / "backend"
        source.mkdir()
        snapshot = work / "backend.tar"
        subprocess.run(["git", "-C", str(backend), "archive", "-o", str(snapshot), "HEAD"], check=True)
        subprocess.run(["tar", "-xf", str(snapshot), "-C", str(source)], check=True)
        spec = importlib.util.spec_from_file_location(
            "static_contract", source / "aion-chat/tests/contract/test_penumbra_static.py",
        )
        static_contract = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(static_contract)

        import database
        from menstrual import repository
        from routes.menstrual import router

        database.DB_PATH = work / "synthetic.sqlite"

        async def seed():
            await database.init_db()
            await repository.create_period(
                "2025-12-22", actual_end_date="2025-12-25", actual_end_date_source="user",
            )
            period = await repository.create_period("2025-12-29")
            await repository.upsert_daily_record(
                period["id"], "2026-01-02", flow="medium", symptom_status="recorded", symptoms=["headache"],
            )

        asyncio.run(seed())
        with pytest.MonkeyPatch.context() as monkeypatch:
            app = static_contract.make_app(monkeypatch, work, dist)
            app.include_router(router)

            @app.get("/test/menstrual-fixture")
            async def fixture_marker():
                return {"disposable": True}

            uvicorn.run(app, host="127.0.0.1", port=port, lifespan="off", access_log=False)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("backend", type=Path, help="AionHome repository")
    parser.add_argument("dist", type=Path, help="Built Penumbra dist directory")
    parser.add_argument("--port", type=int, default=41889)
    args = parser.parse_args()
    serve(args.backend.resolve(), args.dist.resolve(), args.port)
