"""Pipeline stage layer. Stages are dispatched via :mod:`scraper.pipeline.stages`."""

from scraper.pipeline.stages import StageRegistry, build_registry

__all__ = ["StageRegistry", "build_registry"]
