import json
import joblib
from .config import DATA_PATH, MODEL_DIR, CLASSIFIER_PATH, REGRESSOR_PATH, ANOMALY_PATH, ARIMA_PATH, METRICS_PATH
from .data_engineering import load_data
from .modeling import train_all
from .synthetic_data import generate_dataset

def main():
    DATA_PATH.parent.mkdir(parents=True, exist_ok=True)
    if not DATA_PATH.exists():
        generate_dataset(DATA_PATH)
    df = load_data()
    xgb, reg, anomaly, arima_models, metrics = train_all(df)
    MODEL_DIR.mkdir(parents=True, exist_ok=True)
    joblib.dump(xgb, CLASSIFIER_PATH)
    joblib.dump(reg, REGRESSOR_PATH)
    joblib.dump(anomaly, ANOMALY_PATH)
    joblib.dump(arima_models, ARIMA_PATH)
    METRICS_PATH.write_text(json.dumps(metrics, indent=2), encoding="utf-8")
    print(f"Trained on {len(df):,} records across {df.machine_id.nunique()} machines.")
    print(json.dumps(metrics, indent=2))
if __name__ == "__main__":
    main()
