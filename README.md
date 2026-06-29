# CP-SAS — Cyber-Physical Smart Agriculture System
## Backend + Web Dashboard

**Author:** Anushka Gupta · Saurabh Kumar · Nitish Kumar  
**Supervisor:** Dr. Koj Sambyo | NIT Arunachal Pradesh | 2025

---

## Project Structure
```
smart_agri/
├── app.py                  ← Flask REST API (main backend)
├── requirements.txt
├── data/
│   ├── remedies.json       ← Disease knowledge base
│   ├── agri.db             ← SQLite database (auto-created)
│   └── uploads/            ← Uploaded leaf images
├── models/
│   ├── densenet121_plant.h5  ← Trained model (place here)
│   └── class_names.json      ← Class name list (place here)
├── templates/
│   └── index.html          ← Dashboard HTML
└── static/
    ├── css/dashboard.css   ← Stylesheet
    └── js/dashboard.js     ← Dashboard JavaScript
```

---

## Quick Start

### 1. Install dependencies
```bash
pip install -r requirements.txt
```

### 2. (Optional) Add trained model
Place your trained DenseNet121 model at `models/densenet121_plant.h5`  
and class names JSON at `models/class_names.json`:
```json
["Apple_Black_rot", "Apple_scab", "Corn_Common_rust", ...]
```
Without the model, the system runs in **mock inference mode**.

### 3. Run the server
```bash
python app.py
```
Dashboard: `http://localhost:5000`

### 4. (Production) Use Gunicorn + Nginx
```bash
gunicorn -w 2 -b 0.0.0.0:5000 app:app
```

---

## API Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/` | Dashboard UI |
| POST | `/api/predict` | Disease detection (multipart image) |
| GET | `/api/detections` | Recent detections |
| POST | `/api/sensor-data` | IoT sensor ingest (ESP32) |
| GET | `/api/sensor-data` | Sensor history for charts |
| GET | `/api/sensor-stats` | 24h statistics |
| GET | `/api/irrigation` | Current irrigation state |
| POST | `/api/irrigation` | Control commands |
| GET | `/api/irrigation/history` | Event log |
| GET | `/api/status` | System health |
| GET | `/api/remedies` | Disease knowledge base |

---

## ESP32 Setup

Edit `app.py` → find the Firmware Reference section in the dashboard, or see the code below:

```cpp
const char* apiUrl = "http://<YOUR_SERVER_IP>:5000/api/sensor-data";
```

Replace `<YOUR_SERVER_IP>` with your computer's local IP address (e.g., `192.168.1.100`).

---

## Irrigation Control Commands

Send POST to `/api/irrigation`:
```json
{ "command": "AUTO" }    // Enable automatic threshold-based control
{ "command": "MANUAL" }  // Switch to manual mode
{ "command": "ON" }      // Force pump ON (manual mode)
{ "command": "OFF" }     // Force pump OFF (manual mode)
{ "command": "THRESHOLD", "threshold_low": 30, "threshold_high": 60, "temp_lockout": 40 }
```
