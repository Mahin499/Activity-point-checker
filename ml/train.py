"""From repository root run python ml/train.py. No student documents are used."""
import csv
import json
from pathlib import Path
import sklearn
import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import f1_score

def rows(name):
    with Path("ml/" + name + ".psv").open(encoding="utf8") as stream:
        return list(csv.reader(stream, delimiter="|"))[1:]

train = [(code, text) for code, *examples in rows("train") + rows("context") for text in examples]
test = rows("test")
assert len({code for code, _ in train}) == 63
assert {code for code, _ in train} == {code for code, _ in test}
assert not {s.lower() for _, s in train}.intersection(s.lower() for _, s in test)
# Tokenizer shared with lib/classifier.ts. Fit vocabulary and IDF on training data only.
vec = TfidfVectorizer(token_pattern=r"[a-z0-9]+", ngram_range=(1, 2))
features = vec.fit_transform([s for _, s in train])
model = LogisticRegression(C=24, max_iter=500, tol=1e-7, random_state=17)
model.fit(features, [code for code, _ in train])
assert max(model.n_iter_) < model.max_iter
classes = model.classes_
scores = model.predict_proba(vec.transform([s for _, s in test]))
ranked = classes[np.argsort(-scores, axis=1)]
actual = np.array([code for code, _ in test])
summary = dict(source="Synthetic certificate excerpts, at least one holdout per category",
               sklearn=sklearn.__version__, train=len(train), test=len(test),
               top1=int((actual == ranked[:, 0]).sum()),
               top3=sum(int(y in row[:3]) for y, row in zip(actual, ranked)),
               macroF1=round(f1_score(actual, ranked[:, 0], average="macro"), 5),
               errors=[dict(expected=y, top3=row[:3].tolist()) for y, row in zip(actual, ranked) if y != row[0]])
print(summary)
# Compact float32 class-major weights work in Node without a Python runtime.
import base64
packed = base64.b64encode(model.coef_.astype("<f4").tobytes()).decode("ascii")
params = dict(classes=classes.tolist(), terms=vec.get_feature_names_out().tolist(),
              idf=vec.idf_.tolist(), bias=model.intercept_.tolist(), weights=packed)
Path("lib/ktu-model.json").write_text(json.dumps(params, separators=(",",":"))+"\n")
Path("ml/evaluation.json").write_text(json.dumps(summary, indent=2)+"\n")
