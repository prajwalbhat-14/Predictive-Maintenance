import json, random
from datetime import datetime, timedelta
import numpy as np

def generate_dataset(path, machines=32, days=45, interval_hours=4, seed=42):
    rng = np.random.default_rng(seed); random.seed(seed)
    rows=[]; now=datetime(2026,1,1,0,0,0); rec=0
    types=["CNC Mill","Industrial Pump","Air Compressor","Conveyor Motor"]
    components=["bearing","motor","seal","gearbox","cooling_system","spindle"]
    sites=["Plant A","Plant B","Plant C"]
    for m in range(machines):
        mid=f"MCH-{m+1:03d}"; mtype=types[m%len(types)]; site=sites[m%len(sites)]
        health=rng.uniform(.72,1.0); age=rng.uniform(800,18000); fault=None; fault_start=None
        for step in range(int(days*24/interval_hours)):
            ts=now+timedelta(hours=step*interval_hours)
            # Slowly degrading health plus occasional abrupt fault episodes.
            health=max(.08, health-rng.uniform(.00005,.00045))
            if fault is None and rng.random()<.012:
                fault=random.choice(components); fault_start=step
            active=fault is not None
            severity=(min(1,(step-fault_start+1)/18) if active else 0)
            temp=65+(1-health)*28+severity*rng.uniform(5,24)+rng.normal(0,3)
            vib=2.1+(1-health)*7+severity*rng.uniform(1.5,8)+rng.normal(0,.55)
            pressure=6.2-(1-health)*1.7-severity*rng.uniform(0,.9)+rng.normal(0,.25)
            rpm=1480+rng.normal(0,32)-severity*rng.uniform(0,130)
            load=float(np.clip(rng.normal(72,12),25,100))
            power=18+(load/100)*22+severity*5+rng.normal(0,1.8)
            oil=float(np.clip(100-(1-health)*48-severity*24+rng.normal(0,5),5,100))
            coolant=temp-rng.uniform(8,17)+rng.normal(0,1.5)
            acoustic=67+(1-health)*13+severity*12+rng.normal(0,2.5)
            fail=int(active and severity>.68 and rng.random()<.38)
            if fail:
                failure_type=random.choice(["mechanical","thermal","lubrication","electrical"])
                failed_component=fault; downtime=round(float(rng.uniform(2,36)),1)
                rul=0.0
                fault=None; fault_start=None; health=min(1,health+rng.uniform(.25,.5))
            else:
                failure_type="none"; failed_component="none"; downtime=0.0
                rul=float(max(0, (health-.08)*420 + rng.normal(0,18)))
            error="none"
            if active and fault is not None:
                error={"bearing":"E_BRG_04","motor":"E_MTR_12","seal":"E_SEAL_07",
                       "gearbox":"E_GBX_03","cooling_system":"E_TMP_09","spindle":"E_SPD_11"}[fault]
            # Failure target indicates a verified event in the next 24h (upcoming steps).
            future_fail=0
            # Approximate risk label from degrading/fault signals, calibrated to remain imbalanced.
            risk=(1-health)*.22 + severity*.56 + max(0,temp-85)*.006 + max(0,vib-6)*.035
            future_fail=int(risk>.47 and rng.random()<min(.92,risk))
            rec+=1
            row={"record_id":f"REC-{rec:07d}","machine_id":mid,"timestamp":ts.isoformat(),
                 "site":site,"machine_type":mtype,"operating_hours":round(age+step*interval_hours,1),
                 "temperature_c":round(float(temp),2),"vibration_mm_s":round(float(vib),3),
                 "pressure_bar":round(float(pressure),3),"rpm":round(float(rpm),1),
                 "power_kw":round(float(power),2),"load_pct":round(load,2),
                 "oil_quality_index":round(oil,2),"coolant_temp_c":round(float(coolant),2),
                 "acoustic_db":round(float(acoustic),2),"error_code":error,
                 "component_status":"degrading" if active else ("watch" if health<.45 else "healthy"),
                 "failure_within_24h":future_fail,"failure_type":failure_type,
                 "failed_component":failed_component,"downtime_hours":downtime,
                 "rul_hours":round(rul,2)}
            # Sensor dropout / telemetry gaps are intentional.
            for col in ["temperature_c","vibration_mm_s","pressure_bar","oil_quality_index","coolant_temp_c","acoustic_db"]:
                if rng.random()<.035: row[col]=None
            rows.append(row)
    rows.sort(key=lambda x:(x["timestamp"],x["machine_id"]))
    with open(path,"w",encoding="utf-8") as f: json.dump(rows,f,indent=2)
    return rows

if __name__=="__main__":
    from pathlib import Path
    p=Path(__file__).resolve().parents[1]/"data"/"machine_telemetry.json"
    p.parent.mkdir(exist_ok=True); generate_dataset(p)
    print(f"Generated {p}")
