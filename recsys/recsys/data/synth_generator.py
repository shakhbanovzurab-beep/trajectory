"""Stage 2 — generate a medium-scale synthetic construction dataset as parquet.

Run:  ``python -m recsys.data.synth_generator``

Produces students / companies / vacancies / interactions / outcomes parquet in
``settings.data_dir``, in the schema shared with the Stage-4 DB ETL.
"""

from __future__ import annotations

import logging

import numpy as np
import pandas as pd

from recsys import scoring
from recsys.config import settings
from recsys.data import archetypes
from recsys.data import funnel
from recsys.data import latent
from recsys.serde import to_storage

logger = logging.getLogger(__name__)
_TEXT_DIM = settings.text_dim


def _gen_companies(rng: np.random.Generator, n: int) -> pd.DataFrame:
    rows = []
    for i in range(n):
        rows.append(to_storage({
            "company_id": f"c{i}",
            "company_size": str(rng.choice(["micro", "small", "medium", "large"])),
            "cities": archetypes.sample_vacancy(rng, archetypes.pick_family(rng))["city"],
            "company_type": str(rng.choice(["ООО", "АО", "ИП"])),
            "industry": "construction",
        }))
    return pd.DataFrame(rows)


def _gen_students(rng: np.random.Generator, n: int, proj: np.ndarray) -> tuple[pd.DataFrame, list[dict]]:
    rows, records = [], []
    cold_cut = int(n * 0.12)  # ~12% cold-start users with sparse onboarding
    for i in range(n):
        family = archetypes.pick_family(rng)
        prof = archetypes.sample_student(rng, family, sparse=i < cold_cut)
        prof["student_id"] = f"s{i}"
        prof["about_me"] = f"Студент, направление {family}."
        records.append({**prof, "_family": family})
        vec = latent.text_vec(proj, prof, rng, is_student=True)
        rows.append(to_storage({**prof, "text_vec": vec}))
    return pd.DataFrame(rows), records


def _gen_vacancies(
    rng: np.random.Generator, n: int, company_ids: list[str], proj: np.ndarray,
) -> tuple[pd.DataFrame, list[dict]]:
    rows, records = [], []
    for i in range(n):
        family = archetypes.pick_family(rng)
        vac = archetypes.sample_vacancy(rng, family)
        vac["vacancy_id"] = f"v{i}"
        vac["company_id"] = str(rng.choice(company_ids))
        vac["title"] = f"Стажёр — {vac['direction']}"
        records.append({**vac, "_family": family})
        vec = latent.text_vec(proj, vac, rng, is_student=False)
        rows.append(to_storage({**vac, "text_vec": vec}))
    return pd.DataFrame(rows), records


def _by_family(records: list[dict]) -> dict[str, list[dict]]:
    out: dict[str, list[dict]] = {}
    for r in records:
        out.setdefault(r["_family"], []).append(r)
    return out


def _candidates(rng, student: dict, vac_by_family: dict, all_vacs: list[dict]) -> list[dict]:
    """Mostly same-family vacancies (high affinity) + a random exploration tail."""
    same = vac_by_family.get(student["_family"], [])
    n_same = min(len(same), int(rng.integers(15, 45)))
    n_rand = int(rng.integers(5, 20))
    picks = list(rng.choice(same, size=n_same, replace=False)) if same else []
    picks += list(rng.choice(all_vacs, size=min(n_rand, len(all_vacs)), replace=False))
    return picks


def _gen_interactions(
    rng: np.random.Generator, students: list[dict], vacancies: list[dict],
) -> tuple[pd.DataFrame, pd.DataFrame]:
    vac_by_family = _by_family(vacancies)
    inter_rows: list[dict] = []
    out_rows: list[dict] = []
    for student in students:
        for vac in _candidates(rng, student, vac_by_family, vacancies):
            aff = scoring.affinity(student, vac)
            ts = int(rng.integers(0, 90))
            inter, outs = funnel.simulate(rng, student["student_id"], vac["vacancy_id"], aff, ts)
            inter_rows.extend(inter)
            out_rows.extend(outs)
    return pd.DataFrame(inter_rows), pd.DataFrame(out_rows)


def generate() -> dict[str, int]:
    """Generate the full dataset and write parquet. Returns row counts."""
    rng = np.random.default_rng(settings.seed)
    settings.data_dir.mkdir(parents=True, exist_ok=True)
    proj = latent.make_projection(rng, _TEXT_DIM)

    companies = _gen_companies(rng, settings.synth_companies)
    students_df, student_recs = _gen_students(rng, settings.synth_students, proj)
    vac_df, vac_recs = _gen_vacancies(rng, settings.synth_vacancies, list(companies["company_id"]), proj)
    inter_df, out_df = _gen_interactions(rng, student_recs, vac_recs)

    frames = {
        "companies": companies, "students": students_df, "vacancies": vac_df,
        "interactions": inter_df, "outcomes": out_df,
    }
    for name, df in frames.items():
        df.to_parquet(settings.data_dir / f"{name}.parquet", index=False)
    counts = {name: len(df) for name, df in frames.items()}
    logger.info("Synthetic dataset written to %s: %s", settings.data_dir, counts)
    return counts


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s")
    counts = generate()
    print("Generated:", counts)


if __name__ == "__main__":
    main()
