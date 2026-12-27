import unittest
from budget_eval import budget_metrics, compare_budget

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
if __name__=="__main__":unittest.main()
