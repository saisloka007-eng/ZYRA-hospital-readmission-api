
import joblib
import numpy as np

# Replace with your actual model filename
MODEL_PATH = "readmission_model_improved.pkl"

# Load model
model_data = joblib.load(MODEL_PATH)

print("\n========== MODEL INSPECTION ==========\n")

# Check whether the file contains a dictionary
if isinstance(model_data, dict):

    print("Saved information:", model_data.keys())

    for key, value in model_data.items():
        if key == "model":
            model = value
        else:
            print(f"\n{key}:")
            print(value)

else:
    model = model_data

# Model details
print("\n========== MODEL DETAILS ==========")

print("Algorithm:", type(model).__name__)

if hasattr(model, "get_params"):
    print("\nHyperparameters:")
    print(model.get_params())

if hasattr(model, "n_features_in_"):
    print("\nNumber of features:", model.n_features_in_)

if hasattr(model, "feature_names_in_"):
    print("\nFeature names:")
    print(model.feature_names_in_)

if hasattr(model, "classes_"):
    print("\nPrediction classes:")
    print(model.classes_)

if hasattr(model, "feature_importances_"):
    print("\nFeature importance:")

    for name, importance in zip(
        getattr(model, "feature_names_in_",
                range(len(model.feature_importances_))),
        model.feature_importances_
    ):
        print(name, ":", importance)

print("\n========== INSPECTION COMPLETE ==========")
