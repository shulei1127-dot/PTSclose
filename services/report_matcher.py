from __future__ import annotations

import re
from dataclasses import dataclass
from pathlib import Path


REPORT_ROOT = Path("/Users/shulei/Downloads/巡检报告集合-已审核")
UPLOADED_DIR_NAME = "已上传的文档"
ALLOWED_SUFFIXES = {".pdf", ".doc", ".docx"}
STOP_WORDS = (
    "股份有限公司",
    "有限责任公司",
    "有限公司",
    "集团有限公司",
    "集团股份有限公司",
    "集团",
    "公司",
    "股份",
)


@dataclass(frozen=True)
class ReportFile:
    path: Path
    name: str
    suffix: str
    size: int
    mtime: float
    normalized_name: str
    archived: bool


class ReportMatcher:
    def __init__(self, root: str | Path = REPORT_ROOT):
        self.root = Path(root)

    def match(self, company_name: str, limit: int | None = None) -> list[dict]:
        if not company_name.strip():
            return []

        candidates = self._candidate_keys(company_name)
        if not candidates:
            return []

        matched: list[tuple[int, ReportFile]] = []
        for file_info in self._index_files():
            score = self._score_file(file_info, candidates)
            if score <= 0:
                continue
            matched.append((score, file_info))

        if not matched:
            return []

        matched.sort(
            key=lambda item: (
                -item[0],
                0 if not item[1].archived else 1,
                0 if item[1].suffix == ".pdf" else 1,
                -item[1].mtime,
                -item[1].size,
            )
        )

        chosen: list[ReportFile] = []
        seen_paths: set[Path] = set()
        for _, file_info in matched:
            if file_info.path in seen_paths:
                continue
            seen_paths.add(file_info.path)
            chosen.append(file_info)
            if limit is not None and len(chosen) >= limit:
                break

        return [
            {
                "name": file_info.name,
                "path": str(file_info.path),
                "suffix": file_info.suffix,
                "size": file_info.size,
                "archived": file_info.archived,
            }
            for file_info in chosen
        ]

    def _index_files(self, include_uploaded: bool = False) -> list[ReportFile]:
        indexed: list[ReportFile] = []
        if not self.root.exists():
            return indexed

        for path in self.root.rglob("*"):
            if not path.is_file():
                continue
            archived = UPLOADED_DIR_NAME in path.parts
            if archived and not include_uploaded:
                continue
            if path.name.startswith(".~") or path.name.startswith(".DS_Store"):
                continue
            suffix = path.suffix.lower()
            if suffix not in ALLOWED_SUFFIXES:
                continue
            stat = path.stat()
            indexed.append(
                ReportFile(
                    path=path,
                    name=path.name,
                    suffix=suffix,
                    size=stat.st_size,
                    mtime=stat.st_mtime,
                    normalized_name=self._normalize(path.stem),
                    archived=archived,
                )
            )

        return indexed

    def _candidate_keys(self, company_name: str) -> list[str]:
        normalized = self._normalize(company_name)
        if not normalized:
            return []

        keys = [normalized]
        stripped = normalized
        for word in STOP_WORDS:
            stripped = stripped.replace(self._normalize(word), "")

        if stripped and stripped not in keys and len(stripped) >= 2:
            keys.append(stripped)

        deduped: list[str] = []
        for key in keys:
            if key and key not in deduped:
                deduped.append(key)
        return deduped

    def _score_file(self, file_info: ReportFile, candidates: list[str]) -> int:
        score = 0
        for candidate in candidates:
            if not candidate:
                continue
            if candidate == file_info.normalized_name:
                score = max(score, 140)
            elif len(candidate) >= 4 and candidate in file_info.normalized_name:
                score = max(score, 110)
            elif file_info.normalized_name in candidate:
                score = max(score, 60)
        if score <= 0:
            return 0
        if "巡检报告" in file_info.name:
            score += 12
        if "已审核" in str(file_info.path):
            score += 4
        return score

    @staticmethod
    def _normalize(value: str) -> str:
        return re.sub(r"[^0-9a-z\u4e00-\u9fff]+", "", (value or "").lower())
