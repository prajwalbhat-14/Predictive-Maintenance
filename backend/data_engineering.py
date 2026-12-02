import json
import numpy as np
import pandas as pd
from .config import DATA_PATH, TARGET

NUMERIC = ["operating_hours","temperature_c","vibration_mm_s","pressure_bar","rpm",
           "power_kw","load_pct","oil_quality_index","coolant_temp_c","acoustic_db"]
CATEGORICAL = ["site","machine_type","error_code","component_status"]

def load_data(path=DATA_PATH):
    with open(path, "r", encoding="utf-8") as f:
        df = pd.DataFrame(json.load(f))
    if df.empty:
        raise ValueError("Dataset is empty")
    required = {"record_id","machine_id","timestamp",TARGET,"rul_hours"}
    missing = required - set(df.columns)
    if missing:
        raise ValueError(f"Missing required columns: {sorted(missing)}")
    df["timestamp"] = pd.to_datetime(df["timestamp"], errors="coerce")
    df = df.dropna(subset=["timestamp"]).drop_duplicates("record_id")
    df = df.sort_values(["timestamp","machine_id"]).reset_index(drop=True)
    for col in NUMERIC:
        df[col] = pd.to_numeric(df[col], errors="coerce")
    for col in CATEGORICAL:
        df[col] = df[col].astype("string")
    return df

def add_features(df):
    out = df.copy()
    out["hour_of_day"] = out.timestamp.dt.hour
    out["day_of_week"] = out.timestamp.dt.dayofweek
    out["temp_vibration_interaction"] = out.temperature_c * out.vibration_mm_s
    out["thermal_delta"] = out.temperature_c - out.coolant_temp_c
    out["power_per_rpm"] = out.power_kw / out.rpm.replace(0, np.nan)
    out["load_stress"] = out.load_pct * out.vibration_mm_s
    return out

def feature_columns():
    return NUMERIC + CATEGORICAL + ["hour_of_day","day_of_week","temp_vibration_interaction",
            "thermal_delta","power_per_rpm","load_stress"]

def quality_report(df):
    missing = (df.isna().mean()*100).sort_values(ascending=False)
    return {
        "rows": int(len(df)), "machines": int(df.machine_id.nunique()),
        "duplicate_record_ids": int(df.record_id.duplicated().sum()),
        "missing_pct": {k: round(float(v),2) for k,v in missing.items() if v > 0},
        "completeness_pct": round(float(100-df.isna().to_numpy().mean()*100),2),
        "failure_rate_pct": round(float(df[TARGET].mean()*100),2),
        "date_min": str(df.timestamp.min()), "date_max": str(df.timestamp.max())
    }
