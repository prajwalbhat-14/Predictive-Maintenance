import React, {useEffect,useId,useMemo,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import axios from 'axios';
import {Activity,AlertTriangle,BarChart3,Bell,Boxes,Check,CheckCircle2,ChevronDown,Clock3,Download,Factory,Gauge,Info,LayoutDashboard,Menu,Moon,Palette,RefreshCw,Search,Settings,ShieldCheck,SlidersHorizontal,Sun,TrendingDown,TrendingUp,UserRound,Wrench,X,XCircle,Zap} from 'lucide-react';
import {Area,AreaChart,Bar,BarChart,CartesianGrid,Cell,Line,LineChart, Pie, PieChart,ResponsiveContainer,Tooltip,XAxis,YAxis} from 'recharts';
import './styles.css';

// Same-origin requests are forwarded to FastAPI by the Vite dev-server proxy.
const api=axios.create({baseURL:'/',timeout:20000});
const DEFAULT_PREFERENCES={theme:'light',accent:'blue',density:'comfortable',reducedMotion:false};
const readPreferences=()=>{
 const saved=localStorage.getItem('aegis.dashboard.preferences');
 if(!saved)return {...DEFAULT_PREFERENCES};
 try{
   const value=JSON.parse(saved);
   return {
     theme:value.theme==='dark'?'dark':'light',
     accent:['blue','teal','violet','amber'].includes(value.accent)?value.accent:'blue',
     density:value.density==='compact'?'compact':'comfortable',
     reducedMotion:value.reducedMotion===true
   };
 }catch(error){
   console.warn('Saved dashboard preferences could not be read; using defaults.',error);
   return {...DEFAULT_PREFERENCES};
 }
};
const readProfile=()=>({
 name:localStorage.getItem('aegis.profile.name')||'Operations team',
 role:localStorage.getItem('aegis.profile.role')||'Fleet operator'
});
const fmt=(v,d=1)=>v==null||Number.isNaN(Number(v))?'—':Number(v).toFixed(d);
const dateLabel=v=>v?new Date(v).toLocaleDateString(undefined,{month:'short',day:'numeric'}):'—';
const riskColor=r=>r==='CRITICAL'?'red':r==='HIGH'?'orange':r==='WATCH'?'yellow':r==='NORMAL'?'green':'gray';
const statusClass=status=>status==='healthy'?'ok':status==='watch'?'watch':status==='degrading'?'bad':'unknown';
const STATUS_COLORS={healthy:'#16845b',watch:'#c18416',degrading:'#c2414c',other:'#7b8797'};
const STATUS_LABELS={healthy:'Healthy',watch:'Watch',degrading:'Degrading',other:'Other / unknown'};
const INFO_CONTENT={
 'Model':['A selected trained estimator that scores the latest records. Each model score has a different meaning.','XGBoost estimates a failure probability; Isolation Forest reports unusualness; Random Forest estimates remaining useful life.'],
 'ASSETS MONITORED':['Count of distinct machines in the selected site, using their latest telemetry records.','Plant A shows 11 when 11 machines have records there.'],
 'AT-RISK ASSETS':['Machines whose latest screening risk band is High or Critical. This overview band is a sensor-based screening score, not the XGBoost forecast.','If two machines have a High or Critical screening band, the count is 2.'],
 'AVERAGE TEMPERATURE':['Mean temperature from each machine’s latest available telemetry record in the selected fleet.','If the latest readings are 60 °C and 70 °C, the fleet average is 65 °C.'],
 'FAILURE EVENTS':['Sum of the dataset’s failure_within_24h labels for the selected records. This is an observed historical target, not a forecast.','A value of 1 means one record is labeled as a failure within 24 hours of its timestamp.'],
 'TELEMETRY RECORDS':['Number of source telemetry rows included in the selected site and time range.','Plant A contains 2,970 records in the current dataset.'],
 'MACHINES':['Number of unique machine IDs represented in the selected telemetry.','If a site has repeated readings for 11 machine IDs, this metric is 11, not the number of readings.'],
 'FAILURE PREVALENCE':['Percentage of selected source records whose failure_within_24h label is positive.','21 positive labels out of 2,970 Plant A records is about 0.7%.'],
 'DATA COMPLETENESS':['Percentage of telemetry cells that have a value; null sensor readings lower this score.','99% completeness means roughly one cell in every 100 is missing.'],
 'Asset health distribution':['Counts each machine once using its latest dataset component_status. The chart colors are tied to the status names, not their order in the data.','The current fleet has 27 Healthy and 5 Degrading machines; their totals equal 32 assets.'],
 'Healthy':['The latest dataset component_status is healthy. It does not mean the machine has zero risk.','A Healthy machine can still have a non-zero XGBoost failure probability.'],
 'Watch':['The latest dataset status is watch, indicating a caution-level state in the source data.','A Watch count of 0 means no latest machine record has that status.'],
 'Degrading':['The latest dataset component_status is degrading. Its count and chart segment come directly from the selected records.','If five latest machine records are degrading, the chart shows a red Degrading segment with count 5.'],
 'Other / unknown':['A status value outside healthy, watch, or degrading, or a missing status. It is included so chart totals still match machine totals.','If one machine has a null status, it appears in Other / unknown rather than being dropped.'],
 'Fleet operating trends':['Daily averages and totals computed from the selected site’s telemetry records.','The temperature point for a day is the mean of that day’s recorded temperatures.'],
 'Priority asset watchlist':['Latest machine records with a non-normal screening risk band, ordered by the screening score.','A high temperature or vibration can move a machine into this watchlist.'],
 'Latest alerts':['Recent telemetry-condition alerts based on the source readings and fault/status fields.','A degrading status or a recorded fault code can produce a review alert.'],
 'Alerts & events':['Telemetry alerts are based on recorded conditions; model alerts are clearly marked and use model outputs.','An XGBoost alert shows its estimated next-24-hour probability separately from the historical dataset label.'],
 'Maintenance action planner':['Recommendations combine latest dataset conditions with the most recently run model, when available. They are decision support, not a confirmed work order.','A degrading machine can remain on the list while its XGBoost probability and observed label are shown as separate values.'],
 'Data quality profile':['Missing-value percentages by source field across the selected records.','A field at 3% has missing values in about three of every 100 records.'],
 'Model governance & pipeline':['Summary of the model families and preprocessing used by this demo.','The XGBoost classifier estimates the dataset’s 24-hour failure target.'],
 'HOLDOUT PRECISION':['Among holdout records predicted positive, the fraction that were positive in the dataset labels.','Precision 0.50 means half of predicted-positive holdout records were labeled positive.'],
 'HOLDOUT RECALL':['Among positive holdout labels, the fraction the model detected.','Recall 0.80 means the model detected 8 of 10 positive holdout records.'],
 'PR-AUC':['Area under the precision-recall curve; useful when positive failure labels are uncommon.','A higher PR-AUC indicates better precision/recall trade-offs on the holdout set.'],
 'RUL MAE':['Mean absolute error, in hours, of the Random Forest remaining-useful-life estimate on held-out data.','An MAE of 20 hours means predictions differ from labels by 20 hours on average.'],
 'Downtime exposure':['Sum of dataset downtime_hours grouped by day.','A day with 4 recorded downtime hours contributes 4 hours to the chart.'],
 'Failure events':['Daily count of positive failure_within_24h dataset labels. These historical labels are not future promises.','If three records for a day have a positive label, that day’s count is 3.'],
 'Model validation':['Metrics measured on a chronological holdout set that was not used for fitting that evaluation run.','Holdout precision describes model results on later records, not the whole training set.'],
 'Run fleet model analysis':['Runs the selected trained model on the latest telemetry record for each machine in the selected site.','XGBoost returns a probability for the next-24-hour target for each machine.'],
 'MACHINES SCORED':['Number of latest machine records evaluated by the selected model.','A site with 11 distinct machines should show 11 scored machines.'],
 'PREDICTED 24H FAILURES':['Count of XGBoost probabilities at or above the classifier’s 0.50 decision threshold. A prediction is not a confirmed failure.','A 0.995 probability is shown as a 99.5% estimate and counts as a positive prediction.'],
 'HIGH / CRITICAL':['Count of machines in the selected model’s High or Critical risk bands.','The XGBoost classifier uses 50% for High and 75% for Critical.'],
 'ANOMALIES DETECTED':['Number of latest records the Isolation Forest labels as anomalous.','An anomaly is an unusual pattern, not proof that a part has failed.'],
 'Highest-priority machines':['Machines ranked by the selected model’s score. For anomaly detection, the score is a relative percentile, not a failure probability.','A 90% anomaly percentile means it ranks near the top of unusual scores in this selected fleet.'],
 'Suspected component exposure':['Sensor/fault-code attribution of the highest model score by component. Component attribution is a heuristic, not a component-failure prediction.','A bearing may be suspected when the dataset has a bearing fault code or unusually high vibration.'],
 'MACHINE':['Unique machine identifier from the telemetry dataset.','MCH-005 identifies one machine across its records.'],
 'SITE':['Plant/site label stored on the telemetry record.','Filtering to Plant B includes only rows whose site field is Plant B.'],
 'CONDITION':['Latest component_status value recorded for the machine.','Healthy, Watch, and Degrading are shown exactly from the latest dataset record.'],
 'TEMP':['Latest recorded temperature, in degrees Celsius.','A reading of 77.6 is displayed as 77.6 °C.'],
 'VIBRATION':['Latest recorded vibration, in millimetres per second.','A reading of 8.55 is displayed as 8.55 mm/s.'],
 'ERROR CODE':['Fault/error code stored on the latest telemetry record; none means no code was recorded.','E_TMP_09 is the dataset code mapped to a cooling-system signal.'],
 'RISK':['Risk band from the current view. Asset Explorer uses a screening score; the model table uses the selected model’s band.','A Critical band is a priority for review, not confirmation of failure.'],
 '24H FAILURE PROBABILITY':['XGBoost estimate for the dataset target within 24 hours of the latest record timestamp.','99.5% is a model probability, while the separate historical label records the dataset outcome.'],
 'HISTORICAL 24H LABEL':['The source record’s failure_within_24h target. It is an observed label relative to that record’s timestamp, not a live forecast.','Positive means the dataset labels a failure within the following 24 hours.'],
 'EST. RUL':['Random Forest estimate of remaining useful life, in hours. It is an estimate, not a scheduled failure time.','168 hours is approximately seven days.'],
 'RECOMMENDED ACTION':['Decision-support suggestion based on the selected model band and dataset signals. Confirm it with site maintenance procedures.','A Critical score may recommend an urgent maintenance review.'],
 'ANOMALY':['Isolation Forest flag indicating an unusual sensor pattern.','Detected means the record falls on the model’s anomalous side of its decision boundary.'],
 'MODEL SCORE':['Score from the selected model. Its meaning depends on the selected model; anomaly scores are percentiles, not probabilities.','A failure-risk score of 99.5% is an estimated failure probability; a 99.5 anomaly percentile is only a relative ranking.'],
 'Priority':['Maintenance urgency assigned from dataset thresholds and model risk.','P1 is reserved for immediate/critical review; P2 is a follow-up priority.'],
 'Trigger':['Dataset readings and/or model output that caused a maintenance recommendation.','A trigger can include degrading status, vibration, and the XGBoost probability.'],
 'Due':['Suggested review window derived from the rule/model priority; it is not a confirmed work-order deadline.','A Critical/P1 item is shown for review within 24 hours.'],
 'Component':['Source failure component or a sensor/fault-code-based suspected component.','A bearing signal is inferred from a bearing fault code or elevated vibration.'],
 'Temperature':['Latest temperature reading from the source record, in degrees Celsius.','A source value of 77.6 is shown as 77.6 °C.'],
 'Vibration':['Latest vibration reading from the source record, in millimetres per second.','A source value of 8.55 is shown as 8.55 mm/s.'],
 'Pressure':['Latest pressure reading from the source record, in bar.','A source value of 6.0 is shown as 6.0 bar.'],
 'RPM':['Latest rotational speed recorded in revolutions per minute.','A value of 1,450 means 1,450 rotations per minute.'],
 'Oil quality':['Latest oil_quality_index from the source record. The index is not a laboratory diagnosis.','An index of 70 is the recorded sensor/index value, not 70 percent remaining life.'],
 'RUL label':['Historical remaining-useful-life target in the dataset, distinct from the Random Forest estimate.','The dataset label and the model estimate may differ.'],
 'Remaining useful life':['Model estimate of hours remaining before the learned target condition.','A predicted 168 hours is about seven days.'],
 'record_id':['Unique identifier for one telemetry row.','REC-0008640 identifies one record; it is not a machine ID.'],
 'timestamp':['Time associated with the source telemetry record. Predictions are relative to this recorded time.','A probability for the next 24 hours starts at the displayed record timestamp, not automatically at today.'],
 'machine_type':['Equipment category stored for the machine in the dataset.','CNC Mill is one machine_type category.'],
 'operating_hours':['Cumulative operating hours recorded for the machine.','A value of 5,000 means the telemetry reports 5,000 operating hours.'],
 'temperature_c':['Temperature sensor reading in degrees Celsius.','A value of 77.6 represents 77.6 °C.'],
 'vibration_mm_s':['Vibration sensor reading in millimetres per second.','A value of 8.55 represents 8.55 mm/s.'],
 'pressure_bar':['Pressure sensor reading in bar.','A value of 6.0 represents 6.0 bar.'],
 'rpm':['Rotational speed in revolutions per minute.','A value of 1,450 means 1,450 rotations per minute.'],
 'power_kw':['Power reading in kilowatts.','A value of 30 means 30 kW recorded.'],
 'load_pct':['Machine load reading as a percentage.','A value of 70 means 70% recorded load.'],
 'oil_quality_index':['Source oil-quality index value; it is an index, not a direct remaining-life percentage.','An index reading of 70 is not the same as 70% remaining life.'],
 'coolant_temp_c':['Coolant temperature reading in degrees Celsius.','A value of 60 is 60 °C recorded at the sensor.'],
 'acoustic_db':['Acoustic sensor reading in decibels.','A value of 70 is a 70 dB record.'],
 'component_status':['Recorded machine condition category: healthy, watch, or degrading.','The health chart counts the latest status once per machine.'],
 'failure_within_24h':['Dataset target label that indicates whether a failure is labeled within 24 hours after this row’s timestamp. This demo dataset is synthetic.','Positive is a historical dataset label; it does not mean a new failure will happen now.'],
 'failure_type':['Failure category recorded on the source row, if present.','Mechanical is a category value in the dataset.'],
 'failed_component':['Component recorded as failed on the source row, if present.','Bearing is a component value; none means no failure component is recorded for that row.'],
 'downtime_hours':['Downtime duration recorded for the source row, in hours.','A value of 4.0 contributes four hours to the daily downtime total.'],
 'rul_hours':['Historical remaining-useful-life target in hours, when present.','Compare this label with the Random Forest estimate; they are not the same value.'],
 'Primary classifier':['Main classifier used for the 24-hour failure-risk estimate.','The current primary classifier is XGBoost.'],
 'RUL estimation':['Random Forest regression output estimating remaining useful life in hours.','An estimate of 168 hours is about seven days; it is not a confirmed failure time.'],
 'Failure prediction':['XGBoost classifier output for the 24-hour target.','It reports an estimated probability, not a guaranteed failure.'],
 'Sensor forecasting':['ARIMA model family used for sensor trend forecasts.','The demo forecasts daily temperature and vibration trends.'],
 'Anomaly detection':['Isolation Forest identifies records whose sensor patterns differ from learned normal patterns.','An anomaly is a review signal, not proof of failure.'],
 'Imputation':['Pipeline handling for missing sensor values during model scoring.','A missing numeric field is imputed using a training-set median.'],
 'Validation':['Evaluation using a chronological holdout separated from training rows.','Later records are used to measure how well the fitted model generalizes.'],
 'Holdout records':['Number of records reserved for chronological model evaluation.','A holdout size of 1,728 means that many rows were held out for evaluation.'],
 'ROC-AUC':['Area under the receiver-operating-characteristic curve; measures ranking across classification thresholds.','A score near 1 ranks positive examples above negatives more consistently than a score near 0.5.'],
 'Training failure rate':['Share of training rows with a positive failure_within_24h label.','A rate of 0.9% means about 9 of every 1,000 training records are positive.'],
 'RUL model fit':['R-squared goodness-of-fit score for the Random Forest RUL estimate on held-out records.','A value closer to 1 means better fit to the holdout labels.'],
 'Alert severity':['Urgency assigned to a dataset or model alert.','Critical model alerts use a high model threshold; warning alerts need review but are lower urgency.'],
 'Anomaly percentile':['Relative ranking of an anomaly score among machines in the selected fleet; it is not a probability of failure.','90th percentile means more unusual than roughly 90% of the scored fleet.']
};

function App(){
 const [page,setPage]=useState('overview'),[overview,setOverview]=useState(null),[assets,setAssets]=useState([]),[trends,setTrends]=useState([]),[alerts,setAlerts]=useState([]),[tasks,setTasks]=useState([]),[telemetryRecords,setTelemetryRecords]=useState(null),[loading,setLoading]=useState(true),[refreshing,setRefreshing]=useState(false),[error,setError]=useState(''),[apiConnected,setApiConnected]=useState(false),[supportsBatchModelAnalysis,setSupportsBatchModelAnalysis]=useState(false),[query,setQuery]=useState(''),[site,setSite]=useState('All sites'),[selected,setSelected]=useState(null),[lastUpdated,setLastUpdated]=useState(null),[mobile,setMobile]=useState(false),[selectedModel,setSelectedModel]=useState('failure-risk'),[modelResults,setModelResults]=useState(null),[modelLoading,setModelLoading]=useState(false),[modelError,setModelError]=useState('');
 const [preferences,setPreferences]=useState(readPreferences),[profile,setProfile]=useState(readProfile),[profileDraft,setProfileDraft]=useState(profile),[activeDialog,setActiveDialog]=useState(null),[profileError,setProfileError]=useState(''),[settingsError,setSettingsError]=useState('');
 const telemetryCache=useRef(null),siteRef=useRef(site),modelResultsRef=useRef(null),runModelAnalysisRef=useRef(null);
 siteRef.current=site;
 const profileInitials=profile.name.trim().split(/\s+/).slice(0,2).map(part=>part[0]||'').join('').toUpperCase()||'OP';
 const updatePreferences=changes=>{
   const next={...preferences,...changes};
   setPreferences(next);
   setSettingsError('');
   try{localStorage.setItem('aegis.dashboard.preferences',JSON.stringify(next))}
   catch(e){setSettingsError(`Could not save preferences in this browser: ${e.message||'storage is unavailable'}`)}
 };
 const openProfile=()=>{setProfileDraft(profile);setProfileError('');setActiveDialog('profile')};
 const openSettings=()=>{setSettingsError('');setActiveDialog('settings')};
 const saveProfile=event=>{
   event.preventDefault();
   const next={name:profileDraft.name.trim(),role:profileDraft.role};
   if(!next.name){setProfileError('Enter a display name before saving.');return}
   try{
     localStorage.setItem('aegis.profile.name',next.name);
     localStorage.setItem('aegis.profile.role',next.role);
     setProfile(next);
     setProfileError('');
     setActiveDialog(null);
   }catch(e){setProfileError(`Could not save this profile in the browser: ${e.message||'storage is unavailable'}`)}
 };
 useEffect(()=>{
   if(!activeDialog)return;
   const closeOnEscape=event=>{if(event.key==='Escape')setActiveDialog(null)};
   document.addEventListener('keydown',closeOnEscape);
   return()=>document.removeEventListener('keydown',closeOnEscape);
 },[activeDialog]);
 const refresh=async(requestedSite=site,forceTelemetry=false)=>{
   setRefreshing(true);
   try {
     const health=await api.get('/health');
     setApiConnected(health.data?.status==='ok');
     setSupportsBatchModelAnalysis(health.data?.model_analysis_available===true);
     const params=requestedSite==='All sites'?{}:{site:requestedSite};
     const shouldLoadTelemetry=health.data?.model_analysis_available!==true&&
       (forceTelemetry||!telemetryCache.current);
     const requests=await Promise.allSettled([
       api.get('/api/overview',{params}),api.get('/api/assets',{params}),api.get('/api/trends',{params}),
       api.get('/api/alerts',{params}),api.get('/api/maintenance',{params}),
       ...(shouldLoadTelemetry?[api.get('/api/telemetry',{params:{limit:10000}})]:[])
     ]);
     const [o,a,t,l,m]=requests;
     const failures=[];
     if(o.status==='fulfilled') setOverview(o.value.data); else failures.push('overview: '+(o.reason?.message||'request failed'));
     if(a.status==='fulfilled') setAssets(a.value.data); else failures.push('assets: '+(a.reason?.message||'request failed'));
     if(t.status==='fulfilled') setTrends(t.value.data); else failures.push('trends: '+(t.reason?.message||'request failed'));
     if(l.status==='fulfilled') setAlerts(l.value.data); else failures.push('alerts: '+(l.reason?.message||'request failed'));
     if(m.status==='fulfilled') setTasks(m.value.data); else failures.push('maintenance: '+(m.reason?.message||'request failed'));
     if(shouldLoadTelemetry){
       const telemetry=requests[5];
       if(telemetry.status==='fulfilled'){
         telemetryCache.current=telemetry.value.data;
         setTelemetryRecords(telemetry.value.data);
       }else failures.push('telemetry: '+(telemetry.reason?.message||'request failed'));
     }
     setError(failures.length ? 'Some dashboard data could not be loaded ('+failures.join('; ')+'). Check the API terminal.' : '');
     setLastUpdated(new Date());
   } catch(e) {
     setApiConnected(false);
     setError(e.response?.data?.detail || e.message || 'Cannot connect to AEGIS API. Start the backend and refresh.');
   } finally { setLoading(false); setRefreshing(false); }
 };
 const analyzeWithPredictionRoute=async(model,requestedSite)=>{
   const telemetryResponse=await api.get('/api/telemetry',{params:{limit:5000}});
   const latestByMachine=new Map();
   telemetryResponse.data.forEach(row=>latestByMachine.set(row.machine_id,row));
   const fleet=Array.from(latestByMachine.values()).filter(row=>
     requestedSite==='All sites'||row.site===requestedSite);
   if(!fleet.length) throw new Error('No telemetry records are available for this site.');

   const payloadFor=row=>({
     machine_id:row.machine_id,site:row.site,machine_type:row.machine_type,
     operating_hours:row.operating_hours,temperature_c:row.temperature_c,
     vibration_mm_s:row.vibration_mm_s,pressure_bar:row.pressure_bar,rpm:row.rpm,
     power_kw:row.power_kw,load_pct:row.load_pct,oil_quality_index:row.oil_quality_index,
     coolant_temp_c:row.coolant_temp_c,acoustic_db:row.acoustic_db,
     error_code:row.error_code,component_status:row.component_status,timestamp:row.timestamp
   });
   const scored=[{asset:fleet[0],prediction:(await api.post('/api/predict',payloadFor(fleet[0]))).data}];
   for(let index=1;index<fleet.length;index+=6){
     const batch=await Promise.all(fleet.slice(index,index+6).map(async asset=>({
       asset,prediction:(await api.post('/api/predict',payloadFor(asset))).data
     })));
     scored.push(...batch);
   }
   const anomalyOrder=[...scored].sort((a,b)=>b.prediction.anomaly_score-a.prediction.anomaly_score);
   const anomalyPercentiles=new Map(anomalyOrder.map((item,index)=>
     [item.asset.machine_id,(anomalyOrder.length-index)/anomalyOrder.length*100]));
   const faultComponents={E_BRG_04:'Bearing',E_MTR_12:'Motor',E_SEAL_07:'Seal',
     E_GBX_03:'Gearbox',E_TMP_09:'Cooling system',E_SPD_11:'Spindle'};
   const results=scored.map(({asset,prediction})=>{
     const signals=[
       ['Cooling system','temperature',Math.max(0,((asset.temperature_c??75)-75)/20)],
       ['Bearing','vibration',Math.max(0,((asset.vibration_mm_s??3)-3)/5)],
       ['Lubrication system','oil quality',Math.max(0,(70-(asset.oil_quality_index??70))/50)],
       ['Seal / pressure system','pressure',Math.max(0,(5.5-(asset.pressure_bar??5.5))/2)],
       ['Motor / drive','RPM',Math.max(0,(1300-(asset.rpm??1300))/300)]
     ];
     const strongest=signals.reduce((best,current)=>current[2]>best[2]?current:best);
     const component=faultComponents[asset.error_code]||
       (strongest[2]>0.15?strongest[0]:'No clear component signal');
     const componentBasis=faultComponents[asset.error_code]?`Fault code ${asset.error_code}`:
       (strongest[2]>0.15?`Elevated ${strongest[1]} reading`:'No elevated sensor threshold');
     const failureProbabilityPct=prediction.failure_probability_24h*100;
     const anomalyDetected=prediction.anomaly_detected;
     const rul=prediction.estimated_rul_hours;
     let scorePct,band;
     if(model==='failure-risk'){
       scorePct=failureProbabilityPct;band=prediction.risk_band;
     }else if(model==='anomaly-detection'){
       scorePct=anomalyPercentiles.get(asset.machine_id);
       band=anomalyDetected?'HIGH':scorePct>=80?'WATCH':'NORMAL';
     }else{
       scorePct=Math.min(100,Math.max(0,(720-rul)/720*100));
       band=rul<=24?'CRITICAL':rul<=168?'HIGH':rul<=720?'WATCH':'NORMAL';
     }
     const recommendedAction=band==='CRITICAL'?'Urgent maintenance review required':
       band==='HIGH'||anomalyDetected?'Inspect at the next available maintenance window':
       band==='WATCH'?'Schedule a follow-up inspection':'Continue routine monitoring';
     return {
       machine_id:asset.machine_id,site:asset.site,machine_type:asset.machine_type,
       timestamp:asset.timestamp,
       component,component_basis:componentBasis,score_pct:Number(scorePct.toFixed(1)),
       failure_probability_pct:Number(failureProbabilityPct.toFixed(1)),
       predicted_failure_within_24h:failureProbabilityPct>=50,
       actual_failure_within_24h:asset.failure_within_24h==null?null:Number(asset.failure_within_24h)===1,
       anomaly_detected:anomalyDetected,anomaly_score:prediction.anomaly_score,
       estimated_rul_hours:rul,risk_band:band,recommended_action:recommendedAction
     };
   }).sort((a,b)=>b.score_pct-a.score_pct);
   const groups=new Map();
   results.forEach(result=>{
     const group=groups.get(result.component)||{component:result.component,machine_count:0,total:0,highest:0};
     group.machine_count+=1;group.total+=result.score_pct;group.highest=Math.max(group.highest,result.score_pct);
     groups.set(result.component,group);
   });
   const componentRisks=Array.from(groups.values()).map(group=>({
     component:group.component,machine_count:group.machine_count,
     average_score_pct:Number((group.total/group.machine_count).toFixed(1)),
     highest_score_pct:Number(group.highest.toFixed(1))
   })).sort((a,b)=>b.highest_score_pct-a.highest_score_pct);
   return {
     model,site:requestedSite==='All sites'?null:requestedSite,
     score_label:model==='failure-risk'?'24-hour failure probability':
       model==='anomaly-detection'?'Anomaly percentile':'30-day maintenance urgency',
     asset_count:results.length,
     high_risk_count:results.filter(result=>['CRITICAL','HIGH'].includes(result.risk_band)).length,
     anomaly_count:results.filter(result=>result.anomaly_detected).length,
     results,component_risks:componentRisks
   };
 };
 const runModelAnalysis=async(model=selectedModel,requestedSite=site)=>{
   setModelLoading(true);
   setModelError('');
   try {
     const params={model,...(requestedSite==='All sites'?{}:{site:requestedSite})};
     if(supportsBatchModelAnalysis){
       const response=await api.get('/api/model-analysis',{params});
       setModelResults(response.data);
     }else{
       setModelResults(await analyzeWithPredictionRoute(model,requestedSite));
     }
   } catch(e) {
     setModelResults(null);
     setModelError(e.response?.data?.detail||e.message||'Unable to run the selected model.');
   } finally { setModelLoading(false); }
 };
 modelResultsRef.current=modelResults;
 runModelAnalysisRef.current=runModelAnalysis;
 const changeSite=async(nextSite)=>{
   const modelToRerun=modelResultsRef.current?.model;
   siteRef.current=nextSite;
   setSite(nextSite);
   setModelResults(null);
   setModelError('');
   await refresh(nextSite,true);
   if(modelToRerun&&runModelAnalysisRef.current)
     await runModelAnalysisRef.current(modelToRerun,nextSite);
 };
 const refreshDashboard=async()=>{
   const modelToRerun=modelResults?.model;
   await refresh(site,true);
   if(modelToRerun) await runModelAnalysis(modelToRerun,site);
 };
 useEffect(()=>{
   refresh();
   const id=setInterval(async()=>{
     const requestedSite=siteRef.current;
     await refresh(requestedSite);
     const previous=modelResultsRef.current;
     if(previous&&runModelAnalysisRef.current)
       await runModelAnalysisRef.current(previous.model,requestedSite);
   },60000);
   return()=>clearInterval(id);
 },[]);
 const sites=['All sites',...Array.from(new Set(assets.map(a=>a.site))).sort()];
 const siteAssets=useMemo(()=>assets.filter(a=>site==='All sites'||a.site===site),[assets,site]);
 const siteAlerts=useMemo(()=>alerts.filter(alert=>site==='All sites'||alert.site===site),[alerts,site]);
 const siteTasks=useMemo(()=>tasks.filter(task=>site==='All sites'||task.site===site),[tasks,site]);
 const siteTrends=useMemo(()=>{
   if(site==='All sites'||supportsBatchModelAnalysis||!telemetryRecords)return trends;
   const daily=new Map();
   telemetryRecords.filter(row=>row.site===site).forEach(row=>{
     const day=String(row.timestamp).slice(0,10);
     const values=daily.get(day)||{timestamp:day,temperature:0,temperatureCount:0,vibration:0,vibrationCount:0,failures:0,downtime:0,records:0};
     if(row.temperature_c!=null){values.temperature+=Number(row.temperature_c);values.temperatureCount+=1}
     if(row.vibration_mm_s!=null){values.vibration+=Number(row.vibration_mm_s);values.vibrationCount+=1}
     values.failures+=Number(row.failure_within_24h)||0;
     values.downtime+=Number(row.downtime_hours)||0;
     values.records+=1;
     daily.set(day,values);
   });
   return Array.from(daily.values()).sort((a,b)=>a.timestamp.localeCompare(b.timestamp)).map(day=>({
     ...day,
     temperature:day.temperatureCount?day.temperature/day.temperatureCount:null,
     vibration:day.vibrationCount?day.vibration/day.vibrationCount:null
   }));
 },[site,supportsBatchModelAnalysis,telemetryRecords,trends]);
 const dataOverview=useMemo(()=>{
   if(!telemetryRecords||(supportsBatchModelAnalysis&&overview?.quality?.completeness_pct!=null))return overview;
   const records=site==='All sites'?telemetryRecords:telemetryRecords.filter(row=>row.site===site);
   if(!records.length)return overview;
   const fields=Object.keys(records[0]);
   const missingPct={};
   let missingCells=0;
   fields.forEach(field=>{
     const missing=records.reduce((count,row)=>count+(row[field]==null?1:0),0);
     if(missing){
       missingCells+=missing;
       missingPct[field]=Number((missing/records.length*100).toFixed(2));
     }
   });
   return {
     ...overview,
     records:records.length,
     machines:new Set(records.map(row=>row.machine_id)).size,
     failures:records.reduce((count,row)=>count+(Number(row.failure_within_24h)||0),0),
     quality:{
       ...overview?.quality,
       rows:records.length,
       machines:new Set(records.map(row=>row.machine_id)).size,
       missing_pct:missingPct,
       failure_rate_pct:Number((records.reduce((count,row)=>count+(Number(row.failure_within_24h)||0),0)/records.length*100).toFixed(2)),
       completeness_pct:Number((100-missingCells/(records.length*fields.length)*100).toFixed(2))
     }
   };
 },[overview,site,supportsBatchModelAnalysis,telemetryRecords]);
 const statusDistribution=useMemo(()=>{
   const counts={healthy:0,watch:0,degrading:0,other:0};
   siteAssets.forEach(asset=>{
     const status=String(asset.component_status||'').toLowerCase();
     counts[Object.prototype.hasOwnProperty.call(counts,status)?status:'other']+=1;
   });
   return Object.keys(counts).map(status=>({
     status,label:STATUS_LABELS[status],value:counts[status],
     color:STATUS_COLORS[status]
   }));
 },[siteAssets]);
 const modelAlerts=useMemo(()=>{
   if(!modelResults)return [];
   const modelName={
     'failure-risk':'XGBoost 24-hour failure-risk model',
     'anomaly-detection':'Isolation Forest anomaly model',
     'remaining-life':'Random Forest remaining-life model'
   }[modelResults.model]||'Selected model';
   return (modelResults.results||[]).flatMap(machine=>{
     const reasons=[];
     if(machine.predicted_failure_within_24h)
       reasons.push(`XGBoost estimates ${machine.failure_probability_pct}% failure probability within 24 hours`);
     if(machine.actual_failure_within_24h)
       reasons.push('the historical dataset label records a failure within 24 hours of this timestamp');
     if(modelResults.model==='anomaly-detection'&&machine.anomaly_detected)
       reasons.push('Isolation Forest flagged an anomalous sensor pattern');
     if(modelResults.model==='remaining-life'&&machine.estimated_rul_hours<=168)
       reasons.push(`estimated remaining useful life is ${machine.estimated_rul_hours} hours`);
     if(!reasons.length)return [];
     const severity=machine.risk_band==='CRITICAL'||machine.failure_probability_pct>=75||
       (modelResults.model==='remaining-life'&&machine.estimated_rul_hours<=24)?'critical':'warning';
     const title=machine.predicted_failure_within_24h
       ?`Predicted 24-hour failure risk: ${machine.failure_probability_pct}%`
       :machine.actual_failure_within_24h
         ?'Historical dataset label: failure within 24 hours'
         :`Model alert: ${modelName}`;
     return [{
       id:`model-${machine.machine_id}`,machine_id:machine.machine_id,site:machine.site,
       timestamp:machine.timestamp,severity,title,source:`Model · ${modelName}`,
       detail:`${reasons.join('; ')}. Risk band: ${machine.risk_band}. Component signal: ${machine.component} (${machine.component_basis}).`
     }];
   });
 },[modelResults]);
 const visibleAlerts=useMemo(()=>{
   const modelMachineIds=new Set(modelAlerts.map(alert=>alert.machine_id));
   const currentModelAlerts=modelAlerts.map(alert=>{
     const datasetAlert=siteAlerts.find(item=>item.machine_id===alert.machine_id);
     return datasetAlert?{
       ...alert,source:'Model + telemetry dataset',
       detail:`${alert.detail} Dataset condition: ${datasetAlert.detail}`
     }:alert;
   });
   return [
     ...currentModelAlerts,
     ...siteAlerts.filter(alert=>!modelMachineIds.has(alert.machine_id))
       .map(alert=>({...alert,source:'Telemetry dataset'}))
   ];
 },[modelAlerts,siteAlerts]);
 const plannerTasks=useMemo(()=>{
   const resultsByMachine=new Map((modelResults?.results||[]).map(result=>[result.machine_id,result]));
   const modelName={
     'failure-risk':'XGBoost 24-hour risk',
     'anomaly-detection':'Isolation Forest anomaly score',
     'remaining-life':'Random Forest remaining-life score'
   }[modelResults?.model]||'Selected model';
   const candidate=result=>modelResults?.model==='failure-risk'
     ?result.predicted_failure_within_24h
     :modelResults?.model==='anomaly-detection'
       ?result.anomaly_detected
       :result.estimated_rul_hours<=168;
   const evidence=result=>`${modelResults.score_label}: ${result.score_pct}% (${result.risk_band}); XGBoost 24-hour estimate: ${result.failure_probability_pct}%; historical dataset label: ${result.actual_failure_within_24h==null?'not available':result.actual_failure_within_24h?'positive':'negative'}; estimated RUL: ${result.estimated_rul_hours} h`;
   const enrich=(task,result)=>({
     ...task,
     source:result?'Dataset + model':'Telemetry dataset',
     model_score_pct:result?.score_pct,
     trigger:result?`${task.trigger} | ${modelName}: ${evidence(result)}`:task.trigger,
     priority:result?.risk_band==='CRITICAL'?'P1':
       result?.risk_band==='HIGH'?(task.priority==='P1'?'P1':'P2'):task.priority,
     due:result?.risk_band==='CRITICAL'?'Within 24 hours':task.due,
     recommended_action:result?.risk_band==='CRITICAL'
       ?`${result.recommended_action}. ${task.recommended_action}`
       :task.recommended_action
   });
   const current=siteTasks.map(task=>enrich(task,resultsByMachine.get(task.machine_id)));
   const currentIds=new Set(siteTasks.map(task=>task.machine_id));
   const predicted=(modelResults?.results||[])
     .filter(result=>candidate(result)&&!currentIds.has(result.machine_id))
     .map(result=>{
       const critical=result.risk_band==='CRITICAL'||result.failure_probability_pct>=75||
         (modelResults.model==='remaining-life'&&result.estimated_rul_hours<=24);
       return {
         machine_id:result.machine_id,site:result.site,component:result.component,
         priority:critical?'P1':'P2',source:'Model prediction',
         trigger:evidence(result),
         recommended_action:result.recommended_action,
         due:critical?'Within 24 hours':'Within 7 days'
       };
     });
   return [...current,...predicted].sort((a,b)=>{
     if(a.priority!==b.priority)return a.priority==='P1'?-1:1;
     return (b.model_score_pct??-1)-(a.model_score_pct??-1);
   });
 },[modelResults,siteTasks]);
 const filtered=useMemo(()=>siteAssets.filter(a=>`${a.machine_id} ${a.machine_type} ${a.site} ${a.component_status}`.toLowerCase().includes(query.toLowerCase())),[siteAssets,query]);
 const critical=siteAssets.filter(a=>a.risk_band==='CRITICAL'||a.risk_band==='HIGH').length;
 const avgTemp=siteAssets.length?siteAssets.reduce((s,a)=>s+(Number(a.temperature_c)||0),0)/siteAssets.length:0;
 const nav=[['overview','Overview',LayoutDashboard],['assets','Asset explorer',Boxes],['alerts','Alerts & events',Bell],['analytics','Predictive analytics',BarChart3],['maintenance','Maintenance planner',Wrench],['data','Data & models',ShieldCheck]];
 const title=nav.find(n=>n[0]===page)?.[1]||'Overview';
 const downloadCSV=()=>{const rows=filtered;const keys=Object.keys(rows[0]||{});const csv=[keys.join(','),...rows.map(r=>keys.map(k=>JSON.stringify(r[k]??'')).join(','))].join('\n');const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv'}));a.download='aegis_asset_fleet.csv';a.click();URL.revokeObjectURL(a.href)};
 const chartTip={contentStyle:{background:'#ffffff',border:'1px solid #dce3ec',borderRadius:10,color:'#172435',boxShadow:'0 8px 24px #1724351a'},labelStyle:{color:'#66758a'}};
 return <div className="shell" data-theme={preferences.theme} data-accent={preferences.accent} data-density={preferences.density} data-reduced-motion={preferences.reducedMotion}>
  <aside className={`sidebar ${mobile?'open':''}`}><div className="brand"><div className="brand-mark"><Factory size={21}/></div><div><b>AEGIS</b><small>INDUSTRIAL INTELLIGENCE</small></div><button className="mobile-close" onClick={()=>setMobile(false)}><X size={18}/></button></div>
   <div className="workspace"><span className="live-dot"/> LIVE FLEET MONITOR <ChevronDown size={13}/></div>
   <div className="nav-label">WORKSPACE</div>{nav.map(([id,label,Icon])=><button key={id} className={`nav-item ${page===id?'active':''}`} onClick={()=>{setPage(id);setMobile(false)}}><Icon size={17}/><span>{label}</span>{id==='alerts'&&visibleAlerts.length>0&&<em>{visibleAlerts.length}</em>}</button>)}
   <div className="side-bottom"><div className="plant-card"><div className="plant-icon"><Factory size={16}/></div><div><b>Multi-site operations</b><small>{sites.length-1} plants connected</small></div></div><div className="user-row"><button type="button" className="profile-trigger" onClick={openProfile} aria-label="Open profile"><span className="avatar">{profileInitials}</span><span className="user-summary"><b>{profile.name}</b><small>{profile.role}</small></span></button><button type="button" className="settings-trigger" onClick={openSettings} aria-label="Open settings" title="Settings"><Settings size={16}/></button></div></div>
  </aside>
  <main className="main"><header className="topbar"><button className="hamb" onClick={()=>setMobile(!mobile)}><Menu/></button><div className="crumb">AEGIS <span>/</span> {title}</div><div className="top-actions"><div className={"connection "+(apiConnected?"connected":"disconnected")}><i/> {apiConnected?"API connected":"API disconnected"}</div><span className="updated">Updated {lastUpdated?lastUpdated.toLocaleTimeString(): '—'}</span><button className="icon-btn" title="Refresh data" onClick={refreshDashboard} disabled={refreshing}><RefreshCw size={17} className={refreshing?'spin':''}/></button><button className="icon-btn notification" onClick={()=>setPage('alerts')} aria-label="Open alerts"><Bell size={17}/>{visibleAlerts.length>0&&<i/>}</button><button type="button" className="avatar avatar-button" onClick={openProfile} aria-label="Open profile" title="Open profile">{profileInitials}</button></div></header>
   <div className="content">   <div className="page-head"><div><div className="eyebrow">INDUSTRIAL ASSET PERFORMANCE</div><h1>{page==='overview'?'Operational command center':title}</h1><p>{page==='overview'?'A unified view of equipment health, operational risk and maintenance priorities.':`Monitor, investigate and manage your industrial fleet across connected sites.`}</p></div><div className="head-actions"><select aria-label="Filter dashboard by site" value={site} onChange={e=>changeSite(e.target.value)}><option>All sites</option>{sites.slice(1).map(s=><option key={s}>{s}</option>)}</select><button className="btn secondary" onClick={refreshDashboard} disabled={refreshing}><RefreshCw size={15} className={refreshing?'spin':''}/>{refreshing?'Refreshing…':'Refresh'}</button><button className="btn primary" onClick={downloadCSV}><Download size={15}/> Export data</button></div></div>
   {error&&<div className="error-banner"><AlertTriangle size={18}/><div><b>Backend connection issue</b><span>{error}</span></div><button onClick={refresh}>Retry</button></div>}
   {loading&&!overview?<div className="loading"><div className="spinner"/>Connecting to asset intelligence platform…</div>:<>
   {page==='overview'&&<><div className="metric-grid">
    <Metric label="ASSETS MONITORED" value={siteAssets.length} sub={site==='All sites'?'Across connected plants':site} icon={Boxes} tone="blue"/>
    <Metric label="AT-RISK ASSETS" value={critical} sub="High and critical watchlist" icon={AlertTriangle} tone="orange"/>
    <Metric label="AVERAGE TEMPERATURE" value={`${fmt(avgTemp)}°C`} sub="Latest fleet sensor average" icon={Gauge} tone="purple"/>
    <Metric label="FAILURE EVENTS" value={dataOverview?.failures??0} sub="Recorded prediction labels" icon={Activity} tone="green"/>
   </div><div className="grid-main"><section className="panel"><PanelTitle title="Fleet operating trends" sub="Daily average sensor readings and event volume"/><div className="chart-legend"><span><i className="blue-dot"/> Temperature °C</span><span><i className="purple-dot"/> Vibration mm/s</span></div><div className="chart tall"><ResponsiveContainer><LineChart data={siteTrends}><CartesianGrid stroke="#202d40" vertical={false}/><XAxis dataKey="timestamp" tickFormatter={dateLabel} stroke="#70829c" tickLine={false}/><YAxis yAxisId="left" stroke="#70829c" tickLine={false}/><YAxis yAxisId="right" orientation="right" stroke="#70829c" tickLine={false}/><Tooltip {...chartTip}/><Line yAxisId="left" type="monotone" dataKey="temperature" name="Temperature °C" stroke="#5b9cff" strokeWidth={2.5} dot={false}/><Line yAxisId="right" type="monotone" dataKey="vibration" name="Vibration mm/s" stroke="#a78bfa" strokeWidth={2.5} dot={false}/></LineChart></ResponsiveContainer></div></section>
    <section className="panel"><PanelTitle title="Asset health distribution" sub="Latest component condition by machine"/><div className="chart donut"><ResponsiveContainer><PieChart><Pie data={statusDistribution.filter(item=>item.value>0)} dataKey="value" nameKey="label" innerRadius={66} outerRadius={94} paddingAngle={4}>{statusDistribution.filter(item=>item.value>0).map(item=><Cell key={item.status} fill={item.color}/>)}</Pie><Tooltip {...chartTip}/></PieChart></ResponsiveContainer><div className="donut-center"><b>{siteAssets.length}</b><span>total assets</span></div></div><div className="status-legend">{statusDistribution.map(item=><span key={item.status}><i style={{background:item.color}}/>{item.label} <b>{item.value}</b> <InfoButton term={item.label}/></span>)}</div></section></div>
    <div className="grid-bottom"><section className="panel"><PanelTitle title="Priority asset watchlist" sub="Assets requiring engineering attention" action="View all" onAction={()=>setPage('assets')}/><AssetTable rows={siteAssets.filter(a=>a.risk_band!=='NORMAL').sort((a,b)=>b.risk_score-a.risk_score).slice(0,6)} onSelect={a=>{setSelected(a);setPage('assets')}}/></section><section className="panel"><PanelTitle title="Latest alerts" sub="Dataset conditions and latest model flags" action="All alerts" onAction={()=>setPage('alerts')}/><AlertList rows={visibleAlerts.slice(0,5)}/></section></div></>}
   {page==='assets'&&<section className="panel"><div className="table-toolbar"><PanelTitle title="Asset fleet" sub={`${filtered.length} assets matching current filters`}/><div className="filters"><div className="search"><Search size={15}/><input placeholder="Search machine, site or type…" value={query} onChange={e=>setQuery(e.target.value)}/></div><button className="btn secondary" onClick={()=>{setQuery('');changeSite('All sites')}}><SlidersHorizontal size={15}/> Clear filters</button></div></div><AssetTable rows={filtered} onSelect={setSelected}/></section>}
   {page==='alerts'&&<section className="panel"><PanelTitle title="Alerts & events" sub="Telemetry-dataset conditions and latest model results" action="Run selected model" actionDisabled={modelLoading} onAction={()=>runModelAnalysis()}/>{modelError&&<div className="model-error" role="alert">{modelError}</div>}<AlertList rows={visibleAlerts} expanded/></section>}
   {page==='analytics'&&<><div className="metric-grid"><Metric label="HOLDOUT PRECISION" value={fmt(overview?.metrics?.precision*100,1)+'%'} sub="XGBoost classifier" icon={TargetIcon} tone="blue"/><Metric label="HOLDOUT RECALL" value={fmt(overview?.metrics?.recall*100,1)+'%'} sub="Failure event detection" icon={ShieldCheck} tone="green"/><Metric label="PR-AUC" value={fmt(overview?.metrics?.pr_auc,3)} sub="Imbalanced classification" icon={TrendingUp} tone="purple"/><Metric label="RUL MAE" value={`${fmt(overview?.metrics?.rul_mae_hours)} h`} sub="Random Forest regressor" icon={Clock3} tone="orange"/></div><div className="grid-main"><section className="panel"><PanelTitle title="Downtime exposure" sub="Recorded downtime hours by day"/><div className="chart tall"><ResponsiveContainer><AreaChart data={siteTrends}><CartesianGrid stroke="#202d40" vertical={false}/><XAxis dataKey="timestamp" tickFormatter={dateLabel} stroke="#70829c"/><YAxis stroke="#70829c"/><Tooltip {...chartTip}/><Area dataKey="downtime" name="Downtime hours" stroke="#e9a34d" fill="#e9a34d" fillOpacity={.17}/></AreaChart></ResponsiveContainer></div></section><section className="panel"><PanelTitle title="Failure events" sub="Daily positive labels in the synthetic history"/><div className="chart tall"><ResponsiveContainer><BarChart data={siteTrends}><CartesianGrid stroke="#202d40" vertical={false}/><XAxis dataKey="timestamp" tickFormatter={dateLabel} stroke="#70829c"/><YAxis stroke="#70829c"/><Tooltip {...chartTip}/><Bar dataKey="failures" name="Failure labels" fill="#5b9cff" radius={[4,4,0,0]}/></BarChart></ResponsiveContainer></div></section></div><section className="panel"><PanelTitle title="Model validation" sub="Chronological holdout summary from latest training run"/><div className="model-grid">{[['Primary classifier','XGBoost'],['Sensor forecasting','ARIMA(2,1,2)'],['Anomaly detection','Isolation Forest'],['RUL estimation','Random Forest Regressor']].map(([a,b])=><div className="model-card" key={a}><span>{a} <InfoButton term={a}/></span><b>{b}</b><small>Trained model artifact</small></div>)}</div><div className="validation-summary"><div><span>Holdout records <InfoButton term="Holdout records"/></span><b>{overview?.metrics?.holdout_rows?.toLocaleString()||'—'}</b></div><div><span>ROC-AUC <InfoButton term="ROC-AUC"/></span><b>{fmt(overview?.metrics?.roc_auc,3)}</b></div><div><span>Training failure rate <InfoButton term="Training failure rate"/></span><b>{fmt(overview?.metrics?.failure_rate_train_pct,2)}%</b></div><div><span>RUL model fit <InfoButton term="RUL model fit"/></span><b>{fmt(overview?.metrics?.rul_r2,3)} R²</b></div></div></section></>}
   {page==='maintenance'&&<section className="panel"><PanelTitle title="Maintenance action planner" sub="Dataset-derived work candidates, enriched by the latest model run" action="Run selected model" actionDisabled={modelLoading} onAction={()=>runModelAnalysis()}/><div className="maintenance-note"><Wrench size={18}/> Recommendations use recorded telemetry conditions and, after a run, the selected model’s output. Confirm actions with site maintenance procedures.</div>{modelError&&<div className="model-error" role="alert">{modelError}</div>}{plannerTasks.length===0?<div className="empty"><CheckCircle2/> No maintenance candidates in the selected dataset or latest model results.</div>:<div className="task-list">{plannerTasks.map((t,i)=><div className="task" key={`${t.machine_id}-${t.source}-${i}`}><div className={`task-priority ${String(t.priority).toLowerCase()}`}>{t.priority} <InfoButton term="Priority"/></div><div className="task-body"><b>{t.machine_id} · {t.component} <InfoButton term="Component"/></b><span>{t.site} · {t.trigger}</span>{t.source&&<small className="task-source">{t.source}</small>}<p>{t.recommended_action}</p></div><div className="task-due"><Clock3 size={14}/>{t.due}</div></div>)}</div>}</section>}
   {page==='data'&&<ModelAnalysis model={selectedModel} onModelChange={model=>{setSelectedModel(model);setModelResults(null);setModelError('')}} onRun={runModelAnalysis} loading={modelLoading} error={modelError} results={modelResults} site={site}/>}
   {page==='data'&&<><div className="metric-grid"><Metric label="TELEMETRY RECORDS" value={(dataOverview?.records||0).toLocaleString()} sub="JSON observations ingested" icon={Activity} tone="blue"/><Metric label="MACHINES" value={dataOverview?.machines||0} sub="Unique machine identifiers" icon={Factory} tone="purple"/><Metric label="FAILURE PREVALENCE" value={`${fmt(dataOverview?.quality?.failure_rate_pct)}%`} sub="Positive 24-hour labels" icon={AlertTriangle} tone="orange"/><Metric label="DATA COMPLETENESS" value={`${fmt(dataOverview?.quality?.completeness_pct)}%`} sub="Complete cells across dataset" icon={CheckCircle2} tone="green"/></div><section className="panel"><PanelTitle title="Data quality profile" sub="Missing-value percentages by source field"/><div className="quality-list">{Object.entries(dataOverview?.quality?.missing_pct||{}).map(([k,v])=><div className="quality-row" key={k}><span>{k} <InfoButton term={k}/></span><div className="bar"><i style={{width:`${Math.min(100,v)}%`}}/></div><b>{v}%</b></div>)}</div><div className="quality-footnote">The quality profile summarizes {dataOverview?.quality?.rows?.toLocaleString()||0} telemetry records. Missing sensor readings are handled by the trained model pipelines.</div></section><section className="panel"><PanelTitle title="Model governance & pipeline" sub="Current demonstration configuration"/><div className="model-grid">{[['Failure prediction','XGBoost classifier · 24-hour horizon'],['Sensor forecasting','ARIMA · 7-day trend forecast'],['Anomaly detection','Isolation Forest · unsupervised'],['Remaining useful life','Random Forest regression · hours'],['Imputation','Median numeric · most-frequent categorical'],['Validation','Chronological holdout · time-aware split']].map(([a,b])=><div className="model-card" key={a}><span>{a} <InfoButton term={a}/></span><b>{b}</b><small>AEGIS model pipeline</small></div>)}</div></section></>}
   </>}
   <footer>AEGIS INDUSTRIAL INTELLIGENCE <span>DEMO BUILD 3.0 · SYNTHETIC DATA · DECISION SUPPORT ONLY</span></footer>
   </div></main>
   {selected&&<div className="drawer-backdrop" onClick={()=>setSelected(null)}><aside className="drawer" onClick={e=>e.stopPropagation()}><button className="drawer-close" onClick={()=>setSelected(null)}><X/></button><div className="eyebrow">ASSET DETAIL</div><h2>{selected.machine_id} <InfoButton term="MACHINE"/></h2><p>{selected.machine_type} · {selected.site}</p><div className={`risk-pill ${riskColor(selected.risk_band)}`}>{selected.risk_band} RISK <InfoButton term="RISK"/></div><div className="detail-grid">{[['Temperature',`${fmt(selected.temperature_c)} °C`],['Vibration',`${fmt(selected.vibration_mm_s,2)} mm/s`],['Pressure',`${fmt(selected.pressure_bar,2)} bar`],['RPM',fmt(selected.rpm,0)],['Oil quality',fmt(selected.oil_quality_index)],['RUL label',`${fmt(selected.rul_hours)} h`]].map(([a,b])=><div key={a}><span>{a} <InfoButton term={a}/></span><b>{b}</b></div>)}</div><div className="drawer-section"><b>Current component status <InfoButton term="CONDITION"/></b><p>{selected.component_status} · Error code: {selected.error_code} <InfoButton term="ERROR CODE"/></p></div><div className="drawer-section"><b>Important <InfoButton term="RISK"/></b><p>Fleet risk band is a screening heuristic. Use the live prediction API for model-scored failure probability.</p></div><button className="btn primary full" onClick={()=>{setSelected(null);setPage('analytics')}}>View predictive analytics</button></aside></div>}
   {activeDialog&&<div className="settings-backdrop" onMouseDown={event=>{if(event.target===event.currentTarget)setActiveDialog(null)}}>
    <section className="settings-panel" role="dialog" aria-modal="true" aria-labelledby="preferences-title">
     <header className="settings-header"><div className="settings-heading-icon">{activeDialog==='settings'?<SlidersHorizontal size={19}/>:<UserRound size={19}/>}</div><div><h2 id="preferences-title">{activeDialog==='settings'?'Dashboard settings':'Profile'}</h2><p>{activeDialog==='settings'?'Personalize the dashboard appearance.':'Manage the local dashboard profile.'}</p></div><button type="button" className="settings-close" aria-label="Close panel" onClick={()=>setActiveDialog(null)}><X size={18}/></button></header>
     {activeDialog==='settings'?<div className="settings-content">
      <section className="setting-section"><div className="setting-label"><b>Theme</b><small>Choose a light or dark dashboard.</small></div><div className="setting-choice-row"><button type="button" className={`setting-choice ${preferences.theme==='light'?'selected':''}`} aria-pressed={preferences.theme==='light'} onClick={()=>updatePreferences({theme:'light'})}><Sun size={16}/>Light</button><button type="button" className={`setting-choice ${preferences.theme==='dark'?'selected':''}`} aria-pressed={preferences.theme==='dark'} onClick={()=>updatePreferences({theme:'dark'})}><Moon size={16}/>Dark</button></div></section>
      <section className="setting-section"><div className="setting-label"><b><Palette size={15}/> Accent colour</b><small>Apply a highlight colour to controls and navigation.</small></div><div className="accent-options">{[['blue','#2563eb','Blue'],['teal','#0f8b8d','Teal'],['violet','#7c3aed','Violet'],['amber','#c2710c','Amber']].map(([value,color,label])=><button type="button" key={value} className={`accent-option ${preferences.accent===value?'selected':''}`} style={{'--swatch':color}} aria-label={`${label} accent`} aria-pressed={preferences.accent===value} onClick={()=>updatePreferences({accent:value})}><span/>{label}{preferences.accent===value&&<Check size={14}/>}</button>)}</div></section>
      <section className="setting-section"><div className="setting-label"><b>Display</b><small>Adjust spacing and motion.</small></div><label className="setting-toggle"><span><b>Compact layout</b><small>Reduce spacing in cards, tables and lists.</small></span><input type="checkbox" checked={preferences.density==='compact'} onChange={event=>updatePreferences({density:event.target.checked?'compact':'comfortable'})}/></label><label className="setting-toggle"><span><b>Reduce motion</b><small>Minimize transitions and spinner animations.</small></span><input type="checkbox" checked={preferences.reducedMotion} onChange={event=>updatePreferences({reducedMotion:event.target.checked})}/></label></section>
      {settingsError&&<div className="settings-error" role="alert">{settingsError}</div>}<div className="settings-footer"><span>Preferences are saved in this browser.</span><button type="button" className="btn secondary" onClick={()=>updatePreferences(DEFAULT_PREFERENCES)}>Reset defaults</button></div>
     </div>:<form className="profile-form" onSubmit={saveProfile}>
      <div className="profile-summary"><div className="avatar profile-avatar-large">{profileInitials}</div><div><b>{profile.name}</b><small>{profile.role}</small></div></div>
      <label htmlFor="profile-name">Display name</label><input id="profile-name" value={profileDraft.name} onChange={event=>setProfileDraft({...profileDraft,name:event.target.value})} maxLength={60}/>
      <label htmlFor="profile-role">Role</label><select id="profile-role" value={profileDraft.role} onChange={event=>setProfileDraft({...profileDraft,role:event.target.value})}><option>Fleet operator</option><option>Maintenance planner</option><option>Reliability analyst</option></select>
      <p className="profile-note">This demo profile is stored locally in this browser; no login or identity service is connected.</p>
      {profileError&&<div className="settings-error" role="alert">{profileError}</div>}<div className="profile-actions"><button type="button" className="btn secondary" onClick={()=>setActiveDialog(null)}>Cancel</button><button type="submit" className="btn primary">Save profile</button></div>
     </form>}
    </section>
   </div>}
 </div>
}
function ModelAnalysis({model,onModelChange,onRun,loading,error,results,site}){
 const topAssets=results?.results?.slice(0,10)||[];
 const componentRisks=results?.component_risks?.slice(0,8)||[];
 const predicted24h=results?.results?.filter(asset=>asset.predicted_failure_within_24h).length||0;
 const barColor=band=>band==='CRITICAL'?'#c2414c':band==='HIGH'?'#d97706':band==='WATCH'?'#c18416':band==='NORMAL'?'#16845b':'#7b8797';
 return <section className="panel model-analysis">
  <PanelTitle title="Run fleet model analysis" sub="Score current machine telemetry with a trained model artifact"/>
  <div className="model-controls">
   <label htmlFor="fleet-model">Model <InfoButton term="Model"/></label>
   <select id="fleet-model" value={model} onChange={event=>onModelChange(event.target.value)}>
    <option value="failure-risk">XGBoost · 24-hour failure risk</option>
    <option value="anomaly-detection">Isolation Forest · anomaly detection</option>
    <option value="remaining-life">Random Forest · remaining useful life</option>
   </select>
   <button className="btn primary" onClick={()=>onRun()} disabled={loading}>
    <Activity size={15}/>{loading?'Running model…':'Run model'}
   </button>
   <span className="model-scope">{site==='All sites'?'All sites':site}</span>
  </div>
  {error&&<div className="model-error" role="alert">{error}</div>}
  {!results&&!loading&&!error&&<div className="empty">Select a trained model and run it to rank machines and likely maintenance components.</div>}
  {results&&<>
   <div className="analysis-summary">
    <div><span>MACHINES SCORED <InfoButton term="MACHINES SCORED"/></span><b>{results.asset_count}</b></div>
    <div><span>PREDICTED 24H FAILURES <InfoButton term="PREDICTED 24H FAILURES"/></span><b>{predicted24h}</b></div>
    <div><span>HIGH / CRITICAL <InfoButton term="HIGH / CRITICAL"/></span><b>{results.high_risk_count}</b></div>
    <div><span>ANOMALIES DETECTED <InfoButton term="ANOMALIES DETECTED"/></span><b>{results.anomaly_count}</b></div>
   </div>
   <p className="component-disclaimer">XGBoost estimates the next-24-hour failure probability; the historical dataset label is shown separately. Component risk is inferred from fault codes and sensor thresholds, not directly predicted by these models.</p>
   <div className="analysis-charts">
    <section className="analysis-chart"><h4>Highest-priority machines <InfoButton term="Highest-priority machines"/></h4><p>{results.score_label} · top 10</p>
     {topAssets.length?<div className="chart analysis-chart-area"><ResponsiveContainer><BarChart data={topAssets} layout="vertical" margin={{top:4,right:16,bottom:4,left:4}}>
      <CartesianGrid stroke="#e7ecf2" horizontal={false}/><XAxis type="number" domain={[0,100]} unit="%" tick={{fontSize:10}}/>
      <YAxis type="category" dataKey="machine_id" width={76} tick={{fontSize:10}}/>
      <Tooltip {...{contentStyle:{background:'#fff',border:'1px solid #dce3ec',borderRadius:8,color:'#172435'}}} formatter={value=>[`${value}%`,results.score_label]}/>
      <Bar dataKey="score_pct" name={results.score_label} radius={[0,5,5,0]}>{topAssets.map(asset=><Cell key={asset.machine_id} fill={barColor(asset.risk_band)}/>)}</Bar>
     </BarChart></ResponsiveContainer></div>:<div className="empty">No machines found for this site.</div>}
    </section>
    <section className="analysis-chart"><h4>Suspected component exposure <InfoButton term="Suspected component exposure"/></h4><p>Highest machine score grouped by sensor-indicated component</p>
     {componentRisks.length?<div className="chart analysis-chart-area"><ResponsiveContainer><BarChart data={componentRisks} layout="vertical" margin={{top:4,right:16,bottom:4,left:4}}>
      <CartesianGrid stroke="#e7ecf2" horizontal={false}/><XAxis type="number" domain={[0,100]} unit="%" tick={{fontSize:10}}/>
      <YAxis type="category" dataKey="component" width={132} tick={{fontSize:9}}/>
      <Tooltip {...{contentStyle:{background:'#fff',border:'1px solid #dce3ec',borderRadius:8,color:'#172435'}}} formatter={(value,name)=>[`${value}%`,name]}/>
      <Bar dataKey="highest_score_pct" name="Highest machine score" fill="#3478d4" radius={[0,5,5,0]}/>
     </BarChart></ResponsiveContainer></div>:<div className="empty">No component signals to chart.</div>}
    </section>
   </div>
   <div className="table-wrap analysis-table"><table><thead><tr><th>MACHINE <InfoButton term="MACHINE"/></th><th>SITE <InfoButton term="SITE"/></th><th>SUSPECTED COMPONENT <InfoButton term="Component"/></th><th>MODEL SCORE <InfoButton term="MODEL SCORE"/></th><th>24H FAILURE PROBABILITY <InfoButton term="24H FAILURE PROBABILITY"/></th><th>HISTORICAL 24H LABEL <InfoButton term="HISTORICAL 24H LABEL"/></th><th>RISK <InfoButton term="RISK"/></th><th>ANOMALY <InfoButton term="ANOMALY"/></th><th>EST. RUL <InfoButton term="EST. RUL"/></th><th>RECOMMENDED ACTION <InfoButton term="RECOMMENDED ACTION"/></th></tr></thead><tbody>
    {results.results.map(asset=><tr key={asset.machine_id}><td><b>{asset.machine_id}</b><small>{asset.machine_type}</small><small>As of {asset.timestamp?new Date(asset.timestamp).toLocaleString():'—'} <InfoButton term="timestamp"/></small></td><td>{asset.site}</td><td><b>{asset.component}</b><small>{asset.component_basis}</small></td><td>{asset.score_pct}%</td><td>{fmt(asset.failure_probability_pct)}%</td><td>{asset.actual_failure_within_24h==null?'Not available':asset.actual_failure_within_24h?'Positive':'Negative'}</td><td><span className={`risk-pill ${riskColor(asset.risk_band)}`}>{asset.risk_band}</span></td><td>{asset.anomaly_detected?'Detected':'—'}</td><td>{fmt(asset.estimated_rul_hours)} h</td><td>{asset.recommended_action}</td></tr>)}
   </tbody></table></div>
  </>}
 </section>
}
function Metric({label,value,sub,icon:Icon,tone}){return <div className="metric"><div className="metric-top"><div className="metric-label"><span>{label}</span><InfoButton term={label}/></div><div className={`metric-icon ${tone}`}><Icon size={18}/></div></div><strong>{value}</strong><small>{sub}</small></div>}
function PanelTitle({title,sub,action,onAction,actionDisabled=false}){return <div className="panel-title"><div><h3>{title} <InfoButton term={title}/></h3><p>{sub}</p></div>{action&&<button className="text-btn" onClick={onAction} disabled={actionDisabled}>{action} →</button>}</div>}
function AssetTable({rows,onSelect}){return <div className="table-wrap"><table><thead><tr><th>ASSET <InfoButton term="MACHINE"/></th><th>SITE <InfoButton term="SITE"/></th><th>CONDITION <InfoButton term="CONDITION"/></th><th>TEMP <InfoButton term="TEMP"/></th><th>VIBRATION <InfoButton term="VIBRATION"/></th><th>ERROR CODE <InfoButton term="ERROR CODE"/></th><th>RISK <InfoButton term="RISK"/></th></tr></thead><tbody>{rows.map(a=><tr key={a.machine_id} onClick={()=>onSelect(a)}><td><b>{a.machine_id}</b><small>{a.machine_type}</small></td><td>{a.site}</td><td><span className={`status ${statusClass(String(a.component_status||'').toLowerCase())}`}>{a.component_status||'unknown'}</span></td><td>{fmt(a.temperature_c)}°C</td><td>{fmt(a.vibration_mm_s,2)} mm/s</td><td><code>{a.error_code||'—'}</code></td><td><span className={`risk-pill ${riskColor(a.risk_band)}`}>{a.risk_band}</span></td></tr>)}</tbody></table>{rows.length===0&&<div className="empty">No assets match the current filters.</div>}</div>}
function AlertList({rows,expanded=false}){return <div className="alert-list">{rows.map(a=><div className="alert-row" key={a.id}><div className={`alert-icon ${a.severity}`}><AlertTriangle size={16}/></div><div className="alert-text"><b>{a.title}</b><span>{a.machine_id} · {a.site} · {new Date(a.timestamp).toLocaleString()}</span>{a.source&&<small className="alert-source">{a.source}</small>}{expanded&&<p>{a.detail}</p>}</div><span className={`severity ${a.severity}`}>{a.severity} <InfoButton term="Alert severity"/></span></div>)}{rows.length===0&&<div className="empty"><CheckCircle2/> No active alerts.</div>}</div>}
function InfoButton({term}){
 const [open,setOpen]=useState(false);
 const id=useId();
 const [description,example]=INFO_CONTENT[term]||[
   `${term} is a dashboard term or value sourced from the selected dataset, model output, or the explicitly described screening rule.`,
   `For example, compare this value with its displayed unit, timestamp, and source before making a maintenance decision.`
 ];
 useEffect(()=>{
   if(!open)return;
   const closeOnEscape=event=>{if(event.key==='Escape')setOpen(false)};
   document.addEventListener('keydown',closeOnEscape);
   return()=>document.removeEventListener('keydown',closeOnEscape);
 },[open]);
 return <>
  <button type="button" className="info-button" aria-label={`Information about ${term}`} aria-expanded={open} aria-controls={id} onClick={()=>setOpen(!open)}><Info size={13}/></button>
  {open&&<div className="info-backdrop" onMouseDown={event=>{if(event.target===event.currentTarget)setOpen(false)}}>
   <section className="info-dialog" id={id} role="dialog" aria-modal="true" aria-labelledby={`${id}-title`}>
    <div className="info-dialog-header"><h2 id={`${id}-title`}>{term}</h2><button type="button" className="info-close" aria-label="Close information" onClick={()=>setOpen(false)}><X size={18}/></button></div>
    <p>{description}</p><div className="info-example"><b>Example</b><p>{example}</p></div>
   </section>
  </div>}
 </>;
}
function TargetIcon(props){return <Zap {...props}/>}
const rootElement=document.getElementById('root');
if(!rootElement) throw new Error('Dashboard root element was not found.');
const root=createRoot(rootElement);
root.render(<App/>);
if(import.meta.hot) import.meta.hot.dispose(()=>root.unmount());
