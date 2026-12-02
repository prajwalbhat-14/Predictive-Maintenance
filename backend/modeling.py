import numpy as np
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.impute import SimpleImputer
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, RobustScaler
from sklearn.ensemble import RandomForestRegressor, IsolationForest
from sklearn.metrics import (precision_score, recall_score, f1_score, roc_auc_score,
                             average_precision_score, mean_absolute_error, r2_score,
                             confusion_matrix)
from xgboost import XGBClassifier
from statsmodels.tsa.arima.model import ARIMA
from .data_engineering import NUMERIC, CATEGORICAL, feature_columns, add_features
from .config import TARGET

def build_preprocessor():
    numeric = NUMERIC + ["hour_of_day","day_of_week","temp_vibration_interaction",
                         "thermal_delta","power_per_rpm","load_stress"]
    num_pipe = Pipeline([("imputer", SimpleImputer(strategy="median", add_indicator=True)),
                         ("scaler", RobustScaler())])
    cat_pipe = Pipeline([("imputer", SimpleImputer(strategy="most_frequent")),
                         ("onehot", OneHotEncoder(handle_unknown="ignore"))])
    return ColumnTransformer([("num", num_pipe, numeric), ("cat", cat_pipe, CATEGORICAL)])

def train_arima_forecasters(train_df):
    """Fit ARIMA(2,1,2) on daily machine-type sensor averages; forecast 7 days."""
    frame = train_df.copy()
    frame["day"] = frame["timestamp"].dt.floor("D")
    forecasters = {}
    for machine_type, group in frame.groupby("machine_type"):
        daily = group.groupby("day")[["temperature_c", "vibration_mm_s"]].mean()
        for signal in ["temperature_c", "vibration_mm_s"]:
            series = daily[signal].dropna().astype(float)
            if len(series) < 12:
                continue
            try:
                fitted = ARIMA(series, order=(2,1,2)).fit()
                forecasters[(str(machine_type), signal)] = fitted
            except Exception:
                # Stable fallback order for short/noisy series.
                forecasters[(str(machine_type), signal)] = ARIMA(series, order=(1,1,0)).fit()
    return forecasters

def arima_forecast(forecasters, machine_type, steps=7):
    result = {}
    for signal in ["temperature_c", "vibration_mm_s"]:
        model = forecasters.get((str(machine_type), signal))
        if model is None:
            result[signal] = []
        else:
            values = np.asarray(model.forecast(steps=steps), dtype=float)
            result[signal] = [round(float(v), 3) for v in values]
    return result

def train_all(df):
    df = add_features(df)
    cut = max(1, int(len(df)*0.8))
    train, test = df.iloc[:cut], df.iloc[cut:]
    if train[TARGET].nunique() < 2:
        raise ValueError("Training data must contain both failure and non-failure examples.")

    prep = build_preprocessor()
    # XGBoost supports imbalance weighting via scale_pos_weight.
    positives = max(1, int(train[TARGET].sum()))
    negatives = max(1, int(len(train)-positives))
    xgb = Pipeline([("prep", prep), ("model", XGBClassifier(
        n_estimators=450, max_depth=5, learning_rate=0.045,
        subsample=0.85, colsample_bytree=0.85, min_child_weight=3,
        reg_lambda=2.0, scale_pos_weight=negatives/positives,
        objective="binary:logistic", eval_metric="logloss",
        random_state=42, n_jobs=4))])
    xgb.fit(train[feature_columns()], train[TARGET].astype(int))
    prob = xgb.predict_proba(test[feature_columns()])[:,1]
    pred = (prob >= 0.5).astype(int)
    y = test[TARGET].astype(int).to_numpy()
    metrics = {
        "primary_failure_model": "XGBoost Classifier",
        "sensor_forecasting_model": "ARIMA(2,1,2)",
        "anomaly_model": "Isolation Forest",
        "rul_model": "Random Forest Regressor",
        "holdout_rows": int(len(test)),
        "precision": float(precision_score(y,pred,zero_division=0)),
        "recall": float(recall_score(y,pred,zero_division=0)),
        "f1": float(f1_score(y,pred,zero_division=0)),
        "roc_auc": float(roc_auc_score(y,prob)) if len(np.unique(y)) > 1 else None,
        "pr_auc": float(average_precision_score(y,prob)) if len(np.unique(y)) > 1 else None,
        "confusion_matrix": confusion_matrix(y,pred).tolist(),
        "failure_rate_train_pct": float(train[TARGET].mean()*100)
    }

    reg = Pipeline([("prep", build_preprocessor()), ("model", RandomForestRegressor(
        n_estimators=250, max_depth=16, min_samples_leaf=2, random_state=42, n_jobs=-1))])
    reg.fit(train[feature_columns()], train["rul_hours"].clip(lower=0))
    rul_pred = reg.predict(test[feature_columns()])
    metrics["rul_mae_hours"] = float(mean_absolute_error(test["rul_hours"],rul_pred))
    metrics["rul_r2"] = float(r2_score(test["rul_hours"],rul_pred))

    normal = train[train[TARGET] == 0]
    anomaly = Pipeline([("prep", build_preprocessor()), ("model", IsolationForest(
        n_estimators=250, contamination=0.04, random_state=42, n_jobs=-1))])
    anomaly.fit(normal[feature_columns()])

    arima_models = train_arima_forecasters(train)
    metrics["arima_forecaster_count"] = len(arima_models)
    return xgb, reg, anomaly, arima_models, metrics
