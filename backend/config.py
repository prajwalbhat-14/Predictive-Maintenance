from pathlib import Path
ROOT = Path(__file__).resolve().parents[1]
DATA_PATH = ROOT / "data" / "machine_telemetry.json"
MODEL_DIR = ROOT / "models"
CLASSIFIER_PATH = MODEL_DIR / "xgboost_failure_classifier.joblib"
REGRESSOR_PATH = MODEL_DIR / "rul_regressor.joblib"
ANOMALY_PATH = MODEL_DIR / "isolation_forest.joblib"
ARIMA_PATH = MODEL_DIR / "arima_sensor_forecasters.joblib"
METRICS_PATH = MODEL_DIR / "metrics.json"
TARGET = "failure_within_24h"
