"""Reproduce pinned public dataset offline, printing aggregate metrics only."""
import json
import os
from experiment import ASSETS, materialize

if __name__ == "__main__":
    os.environ.setdefault("OMP_NUM_THREADS", "2")
    os.environ.setdefault("OPENBLAS_NUM_THREADS", "2")
    for key in ASSETS:
        materialize(key, check=True)
    from fraud import train
    result=train()
    print(json.dumps({"metrics":result["metrics"],"equal_budget":result["equal_budget"]},
                     indent=2, allow_nan=False))
