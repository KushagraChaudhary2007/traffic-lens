# Traffic Lens

Traffic Lens is a Flask-based AI traffic intelligence dashboard. It predicts traffic level with a trained Random Forest model, then combines it with route distance to estimate time, fuel cost, emissions, and journey quality.

## Features

- OpenStreetMap location search with exact coordinate selection
- Current-location origin using browser GPS
- Leaflet route visualization with traffic-adjusted estimates
- Real-time GPS journey tracking and completed-journey storage in SQLite
- Journey KPI dashboard, congestion gauge, fuel, and CO₂ estimates

## Run locally

```powershell
.\venv\Scripts\Activate.ps1
python trafficlens.py
```

Open `http://127.0.0.1:5000`. The route map uses OpenStreetMap, Nominatim geocoding, and Leaflet Routing Machine, so it needs internet access in the browser.

Browser GPS features require `localhost` during local development or HTTPS when deployed.
