# AnalytixIQ: Autonomous Data Analyst

Upload a CSV or Excel file. A team of AI agents profiles and cleans the data, plans the analysis, computes the numbers, and gives you a dashboard, insights and a chat box to ask questions.

**Live demo:** https://data-analyst-agent-ruby.vercel.app (use "Launch Workspace" to open the guest workspace; the first load can take 20-30 seconds)

## Why it is different

- **Numbers are computed, not guessed.** Gemini plans the analysis and writes the explanation. Every KPI is calculated in Python (pandas/SQL), so results can be checked.
- **Two modes:** autonomous (agents run end to end) and collaborative (you approve each step).
- **Two engines:** Gemini-powered, or fully deterministic with no LLM, as a fallback.

## How it works

```
 CSV / Excel
     |
     v
 Orchestrator --> Data Engineer --> Data Analyst --> SQL Analyst
                                        |
                              ML Analyst / BI Analyst
                                        |
                                   Quality check
                                        |
                                        v
                    Dashboard + AI insights + Chat Q&A
```

## Tech stack

| Layer | Tools |
|---|---|
| Frontend | React 19, Vite, Tailwind, Recharts |
| Backend | FastAPI (Vercel serverless) |
| Database | Supabase PostgreSQL (local JSON fallback) |
| AI | Google Gemini (planning, synthesis, Q&A only) |
| Data | pandas, SQL |

## Try it with the sample data

`sample_data/sample_sales.csv` is a small synthetic sales file (240 orders, Jan to Dec 2025, 4 regions, 4 categories). It is made up for testing and has a few problems on purpose: 3 missing cells and 1 duplicate row.

1. Open the app and launch the workspace.
2. Upload `sample_data/sample_sales.csv`.
3. Click **Continue to Brief**, choose **Deterministic**, then **Run Investigation**.

### Expected output (deterministic engine, run locally on 8 Dec 2026)

| Check | Result |
|---|---|
| Rows and columns | 241 x 8 |
| Data quality | 3 missing cells, 1 duplicate row, quality score 99.43 / 100 |
| Total revenue | $107,178 |
| Top category | Electronics, $60,825 (56.75% of revenue) |
| Top region | West, 29.22% of revenue |
| Peak month | 2025-10, $12,796 |
| 3-month OLS forecast | $30,085 total, but R² is only 0.09, so treat it as weak |
| Outliers | 12 high-value revenue rows flagged by an IQR check |
| Agent steps | 8 of 8 completed, 4 charts, 6 findings, downloadable report |

The two missing region values are grouped under "Unassigned".

## Known limits

- **Profit and margin show $0 / 0.0%** when the file has no profit or cost column (the sample file has none).
- The dashboard looks for revenue, date, region and category style columns. On data that does not have them (for example a wine chemistry table), the executive dashboard shows meaningless revenue tiles. The schema and health audit still works for any CSV.
- The forecast is a simple linear (OLS) trend. It does not model seasonality.
- Gemini mode needs your own `GEMINI_API_KEY`. The numbers above come from the deterministic engine only.
- The hosted demo is on free tiers, so it is slow on the first load.
- Uploads are limited to 50 MB by default.

## Run locally

```bash
git clone https://github.com/ShivamHarihar/data_analyst_agent.git
cd data_analyst_agent
cp .env.example .env          # add your GEMINI_API_KEY (the frontend also reads .env.local)

# Backend (FastAPI)
pip install -r requirements.txt
cd python_app && uvicorn main:app --reload --port 8000

# Frontend (new terminal, from the repo root)
npm install
npm run dev
```

The backend alone starts without any API key and uses local storage. Check it with `GET http://localhost:8000/api/v1/health`.

## License

MIT, see `LICENSE`.

## Author

Shivam Harihar: [LinkedIn](https://www.linkedin.com/in/shivam-harihar-0b6820258)
