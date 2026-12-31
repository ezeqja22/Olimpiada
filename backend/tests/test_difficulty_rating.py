import unittest

from difficulty_rating import calculate_difficulty


class DifficultyRatingTests(unittest.TestCase):
    def test_provisional_does_not_publish_percentages(self):
        for count in (0, 1, 14):
            self.assertEqual(calculate_difficulty("international", count, count, count),
                             {"score": None, "success_rate": None, "provisional": True})

    def test_weighted_and_smoothed_rate(self):
        # 15 attempts, 4 view-only learners, 6 solves, 10 prior observations at 50%.
        actual = calculate_difficulty("national", 19, 15, 6)
        self.assertEqual(actual, {"score": 58, "success_rate": 42, "provisional": False})
        self.assertGreater(calculate_difficulty("national", 39, 15, 6)["score"], actual["score"])
        self.assertLess(calculate_difficulty("national", 19, 15, 9)["score"], actual["score"])

    def test_bounded_and_inverse_at_extremes(self):
        for solved in (0, 15):
            estimate = calculate_difficulty(None, 15, 15, solved)
            self.assertTrue(0 <= estimate["success_rate"] <= 100)
            self.assertEqual(estimate["score"], 100 - estimate["success_rate"])
        with self.assertRaises(ValueError):
            calculate_difficulty("school", 10, 15, 10)
