from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from typing import Literal, Optional
import pandas as pd, joblib, json
from .config import DATA_PATH, CLASSIFIER_PATH, REGRESSOR_PATH, ANOMALY_PATH, ARIMA_PATH, METRICS_PATH
from .data_engineering import load_data, add_features, quality_report, feature_columns
from .modeling import arima_forecast

app=FastAPI(title="AEGIS Industrial Predictive Maintenance API", version="3.0.0",
            description="Enterprise asset intelligence: XGBoost failure risk, ARIMA sensor forecasts, RUL and anomaly scoring.")
app.add_middleware(CORSMiddleware, allow_origins=["http://localhost:5173","http://127.0.0.1:5173"],
                   allow_credentials=True, allow_methods=["*"], allow_headers=["*"])
_models={}
def models():
    if not _models:
        paths={"clf":CLASSIFIER_PATH,"reg":REGRESSOR_PATH,"anom":ANOMALY_PATH,"arima":ARIMA_PATH}
        for key,path in paths.items():
            if not path.exists(): raise HTTPException(503,"Models not trained. Run python -m backend.train")
            _models[key]=joblib.load(path)
    return _models

class Telemetry(BaseModel):
    machine_id: str
    site: str="Plant A"; machine_type: str="CNC Mill"
    operating_hours: float=5000
    temperature_c: Optional[float]=75; vibration_mm_s: Optional[float]=3
    pressure_bar: Optional[float]=6; rpm: Optional[float]=1450
    power_kw: Optional[float]=30; load_pct: Optional[float]=70
    oil_quality_index: Optional[float]=80; coolant_temp_c: Optional[float]=60
    acoustic_db: Optional[float]=70; error_code: str="none"
    component_status: str="healthy"; timestamp: Optional[str]=None

@app.get("/health")
def health():
    return {"status":"ok","service":"aegis-predictive-maintenance-api","version":"3.2.0",
            "dataset_available":DATA_PATH.exists(),"model_analysis_available":True}

def _records_as_json_safe(df):
    return df.astype(object).where(pd.notna(df), None).to_dict(orient="records")

def _filter_site(df, site):
    if site is None:
        return df
    available = set(df["site"].dropna().astype(str))
    if site not in available:
        raise HTTPException(404, f"Unknown site: {site}")
    return df[df["site"].astype(str) == site].copy()

@app.get("/api/overview")
def overview(site: Optional[str] = None):
    df=_filter_site(load_data(), site)
    return {"quality":quality_report(df),"machines":int(df.machine_id.nunique()),
            "records":int(len(df)),"failures":int(df.failure_within_24h.sum()),
            "metrics":json.loads(METRICS_PATH.read_text()) if METRICS_PATH.exists() else {}}

@app.get("/api/telemetry")
def telemetry(limit:int=5000):
    df=load_data().tail(limit)
    return _records_as_json_safe(df)

@app.get("/api/forecast/{machine_type}")
def forecast(machine_type:str, steps:int=7):
    m=models()
    if steps < 1 or steps > 14: raise HTTPException(400,"steps must be between 1 and 14")
    return {"machine_type":machine_type,"forecast_horizon_days":steps,
            "forecasts":arima_forecast(m["arima"],machine_type,steps)}

@app.post("/api/predict")
def predict(payload:Telemetry):
    m=models()
    row=payload.model_dump()
    row["timestamp"]=pd.to_datetime(row.get("timestamp") or pd.Timestamp.utcnow())
    df=add_features(pd.DataFrame([row]))
    X=df[feature_columns()]
    probability=float(m["clf"].predict_proba(X)[0,1])
    rul=max(0,float(m["reg"].predict(X)[0]))
    anomaly_score=float(-m["anom"].decision_function(X)[0])
    anomaly_label=int(m["anom"].predict(X)[0])
    band="CRITICAL" if probability>=.75 else ("HIGH" if probability>=.5 else ("WATCH" if probability>=.25 else "NORMAL"))
    forecast_values=arima_forecast(m["arima"],payload.machine_type,steps=1)
    return {"machine_id":payload.machine_id,"failure_probability_24h":round(probability,4),
            "risk_band":band,"estimated_rul_hours":round(rul,1),
            "anomaly_score":round(anomaly_score,4),
            "anomaly_detected":anomaly_label == -1,
            "arima_next_day_temperature_c":forecast_values["temperature_c"][0] if forecast_values["temperature_c"] else None,
            "arima_next_day_vibration_mm_s":forecast_values["vibration_mm_s"][0] if forecast_values["vibration_mm_s"] else None,
            "recommended_action":("Inspect and schedule immediate maintenance" if band in ["CRITICAL","HIGH"] or anomaly_label == -1
             else "Review trend at next maintenance window" if band=="WATCH" else "Continue normal monitoring")}


@app.get("/api/assets")
def assets(site: Optional[str] = None):
    df=load_data().sort_values("timestamp")
    df=_filter_site(df, site)
    latest=df.groupby("machine_id").tail(1).copy()
    # A transparent demo risk heuristic for fleet prioritization; live scoring is available at /api/predict.
    latest["risk_score"]=(
        (latest["temperature_c"].fillna(70)-65).clip(lower=0)*0.012 +
        (latest["vibration_mm_s"].fillna(2)-2).clip(lower=0)*0.055 +
        (100-latest["oil_quality_index"].fillna(80)).clip(lower=0)*0.002
    ).clip(0,1)
    latest["risk_band"]=pd.cut(latest["risk_score"],[-0.001,0.25,0.5,0.75,1.01],
        labels=["NORMAL","WATCH","HIGH","CRITICAL"]).astype(str)
    latest["anomaly_flag"]=(latest["component_status"].astype(str)=="degrading") | (latest["error_code"].astype(str)!="none")
    cols=["machine_id","site","machine_type","timestamp","temperature_c","vibration_mm_s",
          "pressure_bar","rpm","power_kw","load_pct","oil_quality_index","component_status",
          "error_code","risk_score","risk_band","anomaly_flag","rul_hours"]
    return _records_as_json_safe(latest[cols])

@app.get("/api/alerts")
def alerts(limit:int=100, site: Optional[str] = None):
    df=_filter_site(load_data(), site).sort_values("timestamp").groupby("machine_id").tail(1)
    a=df[(df["component_status"].astype(str)=="degrading") | (df["error_code"].astype(str)!="none") |
         (df["temperature_c"].fillna(0)>90) | (df["vibration_mm_s"].fillna(0)>7)].copy()
    out=[]
    for _,r in a.sort_values("timestamp",ascending=False).head(limit).iterrows():
        out.append({"id":str(r.record_id),"machine_id":r.machine_id,"site":r.site,
          "timestamp":r.timestamp.isoformat(),"severity":"critical" if (pd.notna(r.temperature_c) and r.temperature_c>100) or (pd.notna(r.vibration_mm_s) and r.vibration_mm_s>9) else "warning",
          "title":f"{r.machine_type} operating condition requires review",
          "detail":f"Status: {r.component_status}; error: {r.error_code}; temperature: {r.temperature_c}; vibration: {r.vibration_mm_s}"})
    return out

@app.get("/api/trends")
def trends(site: Optional[str] = None):
    df=_filter_site(load_data(), site)
    daily=df.groupby(pd.Grouper(key="timestamp",freq="D")).agg(
        temperature=("temperature_c","mean"),vibration=("vibration_mm_s","mean"),
        failures=("failure_within_24h","sum"),downtime=("downtime_hours","sum"),
        records=("record_id","count")).reset_index()
    return _records_as_json_safe(daily)

@app.get("/api/maintenance")
def maintenance(site: Optional[str] = None):
    df=_filter_site(load_data(), site).sort_values("timestamp").groupby("machine_id").tail(1)
    tasks=[]
    for _,r in df.iterrows():
        temp=float(r.temperature_c) if pd.notna(r.temperature_c) else 0
        vib=float(r.vibration_mm_s) if pd.notna(r.vibration_mm_s) else 0
        status=str(r.component_status)
        if status=="degrading" or temp>88 or vib>6.5 or str(r.error_code)!="none":
            priority="P1" if temp>100 or vib>9 else "P2"
            tasks.append({"machine_id":r.machine_id,"site":r.site,"component":str(r.failed_component) if str(r.failed_component)!="none" else "Inspect sensor / drive train",
                "priority":priority,"recommended_action":"Inspect bearing, lubrication, alignment and thermal system; validate fault code.",
                "trigger":f"Status {status} | {temp:.1f} °C | {vib:.2f} mm/s","due":"Within 24 hours" if priority=="P1" else "Within 7 days"})
    return tasks

@app.get("/api/model-analysis")
def model_analysis(model: Literal["failure-risk", "anomaly-detection", "remaining-life"] = "failure-risk",
                   site: Optional[str] = None):
    df=_filter_site(load_data(), site).sort_values("timestamp")
    latest=df.groupby("machine_id").tail(1).copy()
    if latest.empty:
        return {"model":model,"site":site,"results":[],"component_risks":[]}

    fitted=models()
    features=add_features(latest)
    X=features[feature_columns()]
    failure_probabilities=fitted["clf"].predict_proba(X)[:,1]
    anomaly_flags=fitted["anom"].predict(X)
    anomaly_scores=-fitted["anom"].decision_function(X)
    rul_hours=fitted["reg"].predict(X)
    anomaly_order=sorted(range(len(latest)),key=lambda i:anomaly_scores[i],reverse=True)
    anomaly_percentiles={index:round((len(anomaly_order)-rank)/len(anomaly_order)*100,1)
                         for rank,index in enumerate(anomaly_order)}

    error_components={"E_BRG_04":"Bearing","E_MTR_12":"Motor","E_SEAL_07":"Seal",
                      "E_GBX_03":"Gearbox","E_TMP_09":"Cooling system","E_SPD_11":"Spindle"}
    results=[]
    for index,(_,row) in enumerate(latest.iterrows()):
        failure_probability=float(failure_probabilities[index])
        is_anomaly=int(anomaly_flags[index])==-1
        rul=max(0.0,float(rul_hours[index]))
        sensor_signals=[
            ("Cooling system","temperature",max(0.0,(float(row.temperature_c)-75)/20)
             if pd.notna(row.temperature_c) else 0.0),
            ("Bearing","vibration",max(0.0,(float(row.vibration_mm_s)-3)/5)
             if pd.notna(row.vibration_mm_s) else 0.0),
            ("Lubrication system","oil quality",max(0.0,(70-float(row.oil_quality_index))/50)
             if pd.notna(row.oil_quality_index) else 0.0),
            ("Seal / pressure system","pressure",max(0.0,(5.5-float(row.pressure_bar))/2)
             if pd.notna(row.pressure_bar) else 0.0),
            ("Motor / drive","RPM",max(0.0,(1300-float(row.rpm))/300)
             if pd.notna(row.rpm) else 0.0)
        ]
        likely_component=error_components.get(str(row.error_code))
        if likely_component:
            component_basis=f"Fault code {row.error_code}"
        else:
            component,signal,component_score=max(sensor_signals,key=lambda item:item[2])
            likely_component=component if component_score>0.15 else "No clear component signal"
            component_basis=f"Elevated {signal} reading" if component_score>0.15 else "No elevated sensor threshold"

        if model=="failure-risk":
            score_pct=round(failure_probability*100,1)
            risk_band=("CRITICAL" if failure_probability>=.75 else
                       "HIGH" if failure_probability>=.5 else
                       "WATCH" if failure_probability>=.25 else "NORMAL")
            score_label="24-hour failure probability"
        elif model=="anomaly-detection":
            score_pct=anomaly_percentiles[index]
            risk_band="HIGH" if is_anomaly else ("WATCH" if score_pct>=80 else "NORMAL")
            score_label="Anomaly percentile"
        else:
            score_pct=round(min(100,max(0,(720-rul)/720*100)),1)
            risk_band=("CRITICAL" if rul<=24 else "HIGH" if rul<=168 else
                       "WATCH" if rul<=720 else "NORMAL")
            score_label="30-day maintenance urgency"

        if risk_band=="CRITICAL":
            action="Urgent maintenance review required"
        elif risk_band=="HIGH" or is_anomaly:
            action="Inspect at the next available maintenance window"
        elif risk_band=="WATCH":
            action="Schedule a follow-up inspection"
        else:
            action="Continue routine monitoring"

        results.append({
            "machine_id":str(row.machine_id),"site":str(row.site),
            "machine_type":str(row.machine_type),"timestamp":row.timestamp.isoformat(),
            "component":likely_component,
            "component_basis":component_basis,"score_pct":score_pct,
            "failure_probability_pct":round(failure_probability*100,1),
            "predicted_failure_within_24h":failure_probability>=0.5,
            "actual_failure_within_24h":bool(int(row.failure_within_24h)),
            "anomaly_detected":is_anomaly,"anomaly_score":round(float(anomaly_scores[index]),4),
            "estimated_rul_hours":round(rul,1),"risk_band":risk_band,
            "recommended_action":action
        })

    results.sort(key=lambda result:result["score_pct"],reverse=True)
    component_groups={}
    for result in results:
        group=component_groups.setdefault(result["component"],{"component":result["component"],
            "machine_count":0,"total_score":0.0,"highest_score_pct":0.0})
        group["machine_count"]+=1
        group["total_score"]+=result["score_pct"]
        group["highest_score_pct"]=max(group["highest_score_pct"],result["score_pct"])
    component_risks=[
        {"component":group["component"],"machine_count":group["machine_count"],
         "average_score_pct":round(group["total_score"]/group["machine_count"],1),
         "highest_score_pct":round(group["highest_score_pct"],1)}
        for group in component_groups.values()
    ]
    component_risks.sort(key=lambda result:result["highest_score_pct"],reverse=True)
    return {"model":model,"site":site,"score_label":score_label,
            "asset_count":len(results),
            "high_risk_count":sum(result["risk_band"] in {"CRITICAL","HIGH"} for result in results),
            "anomaly_count":sum(result["anomaly_detected"] for result in results),
            "results":results,"component_risks":component_risks}
