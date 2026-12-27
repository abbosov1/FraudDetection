import unittest
import contextlib
import io
import json
import runpy
import sys
from types import SimpleNamespace
from unittest.mock import patch
import numpy as np
from budget_eval import budget_metrics, compare_budget, temporal_budget_metrics, compare_temporal_budget

class BudgetEvaluation(unittest.TestCase):
    def test_comparable_review_budget(self):
        labels=[1, 0, 1, 0]
        result=compare_budget({"A":[.8,.9,.7,.1],"B":[.9,.1,.8,.2]}, labels, 2)
        self.assertEqual([result[k]["reviewed"] for k in ("A","B")],[2,2])
        self.assertEqual([result[k]["found"] for k in ("A","B")],[1,2])
        self.assertEqual(result["A"]["missed"],1)
        self.assertEqual(result["A"]["false_alarms"],1)
        self.assertEqual(result["B"]["precision"],1.0)

    def test_ties_preserve_order_not_labels(self):
        scores=[.9,.8,.8,.8]
        a=budget_metrics(scores,[0,0,1,1],2)
        b=budget_metrics(scores,[0,1,0,1],2)
        self.assertEqual(a["found"],0)
        self.assertEqual(b["found"],1)
        self.assertEqual(a["tied_at_boundary"],3)
        self.assertEqual(a["reviewed_at_boundary"],1)

    def test_zero_positives_and_short_queue(self):
        r=budget_metrics([.3,.4],[0,0],80)
        self.assertIsNone(r["recall"])
        self.assertEqual(r["reviewed"],2)
        self.assertEqual(r["false_alarms"],2)

    def test_invalid_inputs(self):
        for args in [([],[],1),([.1],[0,1],1),([float("nan")],[0],1),
                     ([.1],[2],1),([.1],[0],0),([.1],[0],1.5),([.1],[0],True)]:
            with self.subTest(args=args):
                with self.assertRaises(ValueError):
                    budget_metrics(*args)
    def test_actual_cli_serializes_numpy_scores_without_row_export(self):
        def train():
            return {"metrics": {"records": 4}, "equal_budget": compare_budget(
                {"graph": np.array([.9,.8,.8,.8])}, np.array([0,0,1,1]), 2),
                "temporal_budget": compare_temporal_budget({"graph": np.array([.9,.8,.8,.8])},
                    np.array([0,0,1,1]), np.array([1,1,4,4]), 2, 2),
                "queue": [{"synthetic": "must not be exported"}]}
        experiment = SimpleNamespace(ASSETS={"synthetic": {}},
                                     materialize=lambda key, check=False: print("progress"))
        stdout, stderr = io.StringIO(), io.StringIO()
        with patch.dict(sys.modules, {"experiment": experiment,
                                       "fraud": SimpleNamespace(train=train)}), \
             contextlib.redirect_stdout(stdout), contextlib.redirect_stderr(stderr):
            runpy.run_module("aggregate_eval", run_name="__main__")
        report = json.loads(stdout.getvalue())
        self.assertEqual(set(report), {"metrics", "equal_budget", "temporal_budget"})
        self.assertEqual(report["equal_budget"]["graph"]["tied_at_boundary"], 3)
        self.assertEqual(report["equal_budget"]["graph"]["reviewed_at_boundary"], 1)
        self.assertEqual(report["temporal_budget"]["graph"]["windows"], 2)
        self.assertIn("progress", stderr.getvalue())


    def test_global_oracle_is_not_same_as_batch_budget(self):
        scores=[.9,.8,.2,.1]
        labels=[1,1,0,0]
        self.assertEqual(budget_metrics(scores,labels,2)["found"],2)
        report=temporal_budget_metrics(scores,labels,[0,1,9,10],2,2)
        self.assertEqual((report["found"],report["false_alarms"],report["missed"]),(1,1,1))
        self.assertEqual(report["reviewed"],2)

    def test_empty_buckets_do_not_borrow_and_ties_are_stable(self):
        report=temporal_budget_metrics([.9,.9,.1,.2],[0,1,1,1],[0,0,0,9],4,4)
        self.assertEqual(report["empty_windows"],2)
        self.assertEqual(report["unused_capacity"],2)
        self.assertEqual(report["found"],1)
        self.assertEqual(report["no_positive_windows"],2)
        self.assertEqual(report["reviewed"],2)
        self.assertNotIn("times",report)

    def test_zero_span_and_no_positives(self):
        report=temporal_budget_metrics([.9,.8],[0,0],[7,7],4,2)
        self.assertEqual(report["reviewed"],2)
        self.assertEqual(report["unused_capacity"],2)
        self.assertEqual(report["empty_windows"],1)
        self.assertIsNone(report["recall"])

    def test_bad_window_input(self):
        for args in [([.1],[1],[float("nan")],2,2),([.1,.2],[0,1],[2,1],2,2),
                     ([.1],[0],[1],2,3),([.1],[0],[1],True,1),
                     ([.1],[2],[1],2,2),([.1],[0],[1,2],2,2)]:
            with self.subTest(args=args),self.assertRaises(ValueError):
                temporal_budget_metrics(*args)

if __name__=="__main__":unittest.main()
