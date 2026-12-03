# AEGIS Enterprise — Industrial Predictive Maintenance

Enterprise-style React dashboard and Python API for industrial asset health monitoring, failure-risk screening, sensor forecasting, anomaly detection and maintenance planning.

## Technology
- **Frontend:** React 18, Vite, Recharts, Lucide React, Axios, responsive custom CSS
- **Backend:** FastAPI, Python
- **Models:** XGBoost classifier (24-hour failure risk), ARIMA(2,1,2) sensor trend forecasts, Isolation Forest anomaly detection, Random Forest RUL regression
- **Data engineering:** JSON ingestion, schema validation, duplicate removal, timestamp normalization, missingness profiling, median/mode imputation, feature engineering
- **Validation:** chronological holdout; precision, recall, F1, ROC-AUC, PR-AUC, RUL MAE and R²

## Requirements
- Python 3.10+
- Node.js LTS (includes npm)
- Internet connection on first setup to install Python and npm packages

## Run on Windows
Open PowerShell in the project root:
```powershell
Set-ExecutionPolicy -Scope Process Bypass
.\run.ps1
```
The script creates/uses `.venv`, installs backend requirements, installs React dependencies, trains models, starts FastAPI and launches Vite.

- React dashboard: http://localhost:5173
- API documentation: http://localhost:8000/docs
- API health: http://localhost:8000/health

To stop services, press Ctrl+C in the launcher terminal. The script then stops the API process.

## Manual run
Terminal 1:
```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
python -m backend.train
python -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
```
Terminal 2:
```powershell
cd frontend
npm install
npm run dev
```

## Dashboard capabilities
- Site filter scopes fleet counts, trends, alerts, maintenance candidates and model results, including compatibility with older API processes
- Asset explorer with search, status, sensor readings and detail drawer
- Alert/event center
- Predictive analytics and model validation metrics
- Maintenance action planner with prioritized recommendations
- On-demand XGBoost failure risk, Isolation Forest anomaly and Random Forest RUL analysis
- Changing the site filter reruns the most recently selected model for that site; manual and periodic refresh update model-backed alerts and maintenance recommendations
- Information buttons explain dashboard metrics, model outputs and sensor terms, with examples and dismissible, scrollable help
- Profile and settings controls open editable panels; light and high-contrast dark themes, accent colour, compact layout, reduced motion and local profile details persist in the browser
- Data quality and model governance view
- CSV export and automatic dashboard refresh

## API endpoints
- `GET /health`
- `GET /api/overview`
- `GET /api/telemetry`
- `GET /api/assets`
- `GET /api/model-analysis?model=failure-risk&site=Plant%20A`
- `GET /api/alerts`
- `GET /api/trends`
- `GET /api/maintenance`
- `GET /api/forecast/{machine_type}?steps=7`
- `POST /api/predict`

## Important model interpretation
- XGBoost predicts the synthetic target `failure_within_24h`.
- Each model result shows its telemetry timestamp, XGBoost's estimated probability for the following 24 hours, and the dataset's historical target label separately. A predicted failure is not a confirmed event.
- ARIMA forecasts daily machine-type average temperature and vibration. It forecasts sensor trends; it does not independently produce a failure timestamp.
- Isolation Forest flags unusual multivariate operating conditions.
- Random Forest regression estimates the synthetic `rul_hours` target.
- Fleet list risk bands and maintenance candidates are transparent screening heuristics based on latest sensor thresholds; use `/api/predict` for model-scored failure probability.

## Production-readiness notes
This is an interview/demo prototype, not a validated industrial control system. The included data is synthetic. Before offering it as a production service to companies, integrate their historian/SCADA and CMMS data, validate labels and time horizons, calibrate probabilities and alert thresholds, conduct machine/site-based backtesting, add authentication/RBAC, tenant isolation, audit logs, TLS, secrets management, monitoring, model registry, backup and deployment hardening. Maintenance actions must be approved by qualified site personnel.
