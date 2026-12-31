"""The statistical model for problem difficulty, independent of storage."""
from math import floor

MIN_ATTEMPTS = 15
VIEW_ONLY_WEIGHT = 0.25
PRIOR_STRENGTH = 10
# The competition level is an editorial PRIOR, never overwritten by the model.
PRIOR_SUCCESS = {
    "school": 0.80,
    "regional": 0.65,
    "national": 0.50,
    "balkan_european": 0.35,
    "international": 0.15,
}


def calculate_difficulty(competition_level, viewers, attempts, solved):
    """A smoothed, weighted rate among distinct eligible learners.

    A confirmed solver is an attempter and an attempter is also a viewer.
    Below 15 attempts the original editorial mountain remains visible.
    No individual activity or small-sample outcomes are returned.
    """
    if not 0 <= solved <= attempts <= viewers:
        raise ValueError("Expected solved <= attempts <= viewers")
    if attempts < MIN_ATTEMPTS:
        return {"score": None, "success_rate": None, "provisional": True}

    effective_viewers = attempts + VIEW_ONLY_WEIGHT * (viewers - attempts)
    prior = PRIOR_SUCCESS.get(competition_level, 0.50)
    raw = (solved + PRIOR_STRENGTH * prior) / (effective_viewers + PRIOR_STRENGTH)
    # Round once: the visible percentage and the inverse mountain always agree.
    success_rate = max(0, min(100, floor(raw * 100 + 0.5)))
    return {"score": 100 - success_rate, "success_rate": success_rate, "provisional": False}
