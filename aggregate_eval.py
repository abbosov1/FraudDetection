"""Reproduce pinned public dataset, printing aggregate JSON only to stdout."""
import contextlib
import json
import os
import sys
from experiment import ASSETS, materialize

def main():
    os.environ.setdefault("OMP_NUM_THREADS", "2")
    os.environ.setdefault("OPENBLAS_NUM_THREADS", "2")
    # Keep materialization/training progress separate from the machine-readable output.
    with contextlib.redirect_stdout(sys.stderr):
        for key in ASSETS:
            materialize(key, check=True)
        from fraud import train
        result = train()
    print(json.dumps({"metrics": result["metrics"], "equal_budget": result["equal_budget"],
                      "temporal_budget": result["temporal_budget"]},
                     indent=2, allow_nan=False))

if __name__ == "__main__":
    main()
