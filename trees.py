"""Export numeric HistGradientBoosting predictors for browser inference."""
def pack(m):
    def walk(t):
        return [[int(r['feature_idx']),float(r['num_threshold']),int(r['left']),int(r['right'])] if not r['is_leaf'] else [float(r['value'])] for r in t.nodes]
    return dict(base=float(m._baseline_prediction.ravel()[0]),trees=[walk(i[0]) for i in m._predictors])
