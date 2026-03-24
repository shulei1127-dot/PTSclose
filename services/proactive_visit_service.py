from __future__ import annotations

from pathlib import Path

from services.pts_service import PTSService


class ProactiveVisitService(PTSService):
    def __init__(self, base_dir: Path):
        super().__init__(base_dir)
        self.runner_path = self.base_dir / "services" / "proactive_visit_runner.js"
