import joblib

artifacts = joblib.load("C:/Users/Dell/practice_regression/model.pkl")

cat_imp = artifacts["c"]
num_imp = artifacts["n"]
ohe = artifacts["onehot_encoder"]
le = artifacts["label_encoder"]
scaler = artifacts["scaler"]
model = artifacts["model"]

print("All preprocessing objects and model loaded!")