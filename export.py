from pathlib import Path
import json,numpy as np,pandas as pd
from sklearn.ensemble import HistGradientBoostingClassifier
from sklearn.preprocessing import StandardScaler
from sklearn.metrics import average_precision_score
from trees import pack
root=Path(__file__).resolve().parent
d=pd.read_csv(root/'data/cards.csv').drop_duplicates().sort_values('Time',kind='stable')
cols=[f'V{i}' for i in range(1,29)]+['Amount']
x=d[cols].to_numpy(copy=True)
x[:,-1]=np.log1p(x[:,-1])
y=d.Class.values
a,b=np.searchsorted(d.Time,np.quantile(d.Time,[.60,.80]))
s=StandardScaler().fit(x[:a])
z=s.transform(x)
model=HistGradientBoostingClassifier(max_iter=85,max_leaf_nodes=12,l2_regularization=3,learning_rate=.09,early_stopping=False,random_state=72).fit(z[:a],y[:a],sample_weight=np.where(y[:a],30.,1.))
p=model.predict_proba(z[a:])[:,1]
cut=float(np.quantile(p[:b-a],.998))
test=p[b-a:]
hit=test>=cut
demo=np.zeros((2,len(cols)))
demo[0,-1]=53;demo[1,[0,2,3,9,11,13,16,27,28]]=[-3,-6,5,-8,-9,-10,-7,1,250]
refs=model.predict_proba(s.transform(np.c_[demo[:,:-1],np.log1p(demo[:,-1])]))[:,1]
data=dict(pack(model),cols=cols,mean=s.mean_.tolist(),sd=s.scale_.tolist(),threshold=cut,examples=demo.tolist(),expected=refs.tolist(),ap=round(float(average_precision_score(y[b:],test)),5),flagged=int(hit.sum()),hits=int(y[b:][hit].sum()),test=len(test),positives=int(y[b:].sum()))
print(cut,data['ap'],refs,data['flagged'],data['hits'])
(root/'webapp/model.json').write_text(json.dumps(data,separators=(',',':')))
