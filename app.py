"""
=============================================================================
  CP-SAS  —  Cyber-Physical Smart Agriculture System
  Backend  :  Flask REST API  (app.py)
  Author   :  Anushka Gupta · Saurabh Kumar · Nitish Kumar
  Guide    :  Dr. Koj Sambyo  |  NIT Arunachal Pradesh  |  2025
=============================================================================
"""

import os, json, time, logging
from datetime import datetime, timedelta
from flask import Flask, request, jsonify, render_template, send_from_directory
from flask_cors import CORS
from flask_sqlalchemy import SQLAlchemy
from tensorflow.keras.models import load_model
from tensorflow.keras.preprocessing import image
# ── logging ──────────────────────────────────────────────────────────────────
logging.basicConfig(level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(message)s")
log = logging.getLogger(__name__)

# ── app init ─────────────────────────────────────────────────────────────────
BASE = os.path.dirname(os.path.abspath(__file__))
app  = Flask(__name__, template_folder="templates", static_folder="static")
CORS(app)

app.config["SQLALCHEMY_DATABASE_URI"]        = f"sqlite:///{BASE}/data/agri.db"
app.config["SQLALCHEMY_TRACK_MODIFICATIONS"] = False
app.config["MAX_CONTENT_LENGTH"]             = 16 * 1024 * 1024   # 16 MB
app.config["UPLOAD_FOLDER"]                  = os.path.join(BASE, "data", "uploads")
os.makedirs(app.config["UPLOAD_FOLDER"], exist_ok=True)

db = SQLAlchemy(app)

# ── disease knowledge base ────────────────────────────────────────────────────
REMEDIES_PATH = os.path.join(BASE, "data", "remedies.json")
with open(REMEDIES_PATH) as f:
    REMEDIES = json.load(f)

# ── ML model (lazy-loaded) ───────────────────────────────────────────────────
# ── ML model (lazy-loaded) ───────────────────────────────────────────────────
# ── ML model (loaded once at startup, path anchored to BASE) ────────────────
MODEL = None
CLASS_NAMES = None

def load_ml_model():
    global MODEL, CLASS_NAMES

    if MODEL is not None:
        log.info("Model already loaded")
        return MODEL

    model_path = os.path.join(BASE, "model", "plant_disease.h5")
    class_path = os.path.join(BASE, "model", "class_names.json")

    if os.path.exists(model_path) and os.path.exists(class_path):
        try:
            MODEL = load_model(model_path)
            with open(class_path) as f:
                CLASS_NAMES = json.load(f)
            log.info("Model loaded successfully. Classes: %s", CLASS_NAMES)
        except Exception as e:
            log.error("Model load failed: %s", e)
    else:
        log.error("Model or class file missing at %s", model_path)

    return MODEL

# Load immediately at startup (so the first request isn't slow)
load_ml_model()
def mock_predict(filename: str):
    """Return realistic mock predictions when model is not available."""
    import random, hashlib
    seed = int(hashlib.md5(filename.encode()).hexdigest(), 16) % 1000
    random.seed(seed)
    classes = list(REMEDIES.keys())
    top1    = random.choice(classes)
    conf    = round(random.uniform(0.88, 0.99), 4)
    others  = random.sample([c for c in classes if c != top1], min(4, len(classes)-1))
    top5    = [(top1, conf)] + [(c, round(random.uniform(0.01, 0.08), 4)) for c in others]
    return top1, conf, top5

from tensorflow.keras.preprocessing import image
import numpy as np

def run_inference(img_path: str):
    model = load_ml_model()
    fname = os.path.basename(img_path)

    if model is None or CLASS_NAMES is None:
        return mock_predict(fname)

    try:
        # 🔥 USE SAME PIPELINE AS WORKING CODE
        img = image.load_img(img_path, target_size=(224, 224))
        img_array = image.img_to_array(img)

        img_array = np.expand_dims(img_array, axis=0)
        img_array = img_array / 255.0

        preds = model.predict(img_array, verbose=0)[0]

        top5_idx = preds.argsort()[-5:][::-1]
        top1_idx = int(top5_idx[0])

        top1 = CLASS_NAMES[top1_idx]
        conf = float(preds[top1_idx])

        top5 = [(CLASS_NAMES[i], float(preds[i])) for i in top5_idx]

        return top1, conf, top5

    except Exception as e:
        log.error(f"Inference error: {e}")
        return mock_predict(fname)
# ═══════════════════════════════════════════════════════════════════════════════
#  DATABASE MODELS
# ═══════════════════════════════════════════════════════════════════════════════

class SensorReading(db.Model):
    __tablename__ = "sensor_readings"
    id             = db.Column(db.Integer, primary_key=True)
    timestamp      = db.Column(db.DateTime, default=datetime.utcnow, index=True)
    moisture_pct   = db.Column(db.Float, nullable=False)
    temperature_c  = db.Column(db.Float, nullable=False)
    humidity_pct   = db.Column(db.Float, nullable=False)
    irrigation_on  = db.Column(db.Boolean, default=False)

    def to_dict(self):
        return dict(
            id            = self.id,
            timestamp     = self.timestamp.isoformat() + "Z",
            moisture_pct  = self.moisture_pct,
            temperature_c = self.temperature_c,
            humidity_pct  = self.humidity_pct,
            irrigation_on = self.irrigation_on,
        )


class IrrigationEvent(db.Model):
    __tablename__ = "irrigation_events"
    id                  = db.Column(db.Integer, primary_key=True)
    timestamp           = db.Column(db.DateTime, default=datetime.utcnow, index=True)
    event_type          = db.Column(db.String(10))   # ON / OFF
    trigger_source      = db.Column(db.String(20))   # AUTO / MANUAL
    moisture_at_trigger = db.Column(db.Float)
    temperature_at_trigger = db.Column(db.Float)
    duration_seconds    = db.Column(db.Float, nullable=True)

    def to_dict(self):
        return dict(
            id                     = self.id,
            timestamp              = self.timestamp.isoformat() + "Z",
            event_type             = self.event_type,
            trigger_source         = self.trigger_source,
            moisture_at_trigger    = self.moisture_at_trigger,
            temperature_at_trigger = self.temperature_at_trigger,
            duration_seconds       = self.duration_seconds,
        )


class DiseaseDetection(db.Model):
    __tablename__ = "disease_detections"
    id                 = db.Column(db.Integer, primary_key=True)
    timestamp          = db.Column(db.DateTime, default=datetime.utcnow, index=True)
    image_filename     = db.Column(db.String(256))
    predicted_class    = db.Column(db.String(128))
    confidence         = db.Column(db.Float)
    top5_json          = db.Column(db.Text)
    processing_time_ms = db.Column(db.Float)

    def to_dict(self):
        return dict(
            id                 = self.id,
            timestamp          = self.timestamp.isoformat() + "Z",
            image_filename     = self.image_filename,
            predicted_class    = self.predicted_class,
            confidence         = self.confidence,
            top5               = json.loads(self.top5_json) if self.top5_json else [],
            processing_time_ms = self.processing_time_ms,
        )


# ── shared irrigation state (in-memory) ─────────────────────────────────────
irrigation_state = {
    "is_on"          : False,
    "mode"           : "AUTO",          # AUTO | MANUAL
    "last_changed"   : datetime.utcnow().isoformat() + "Z",
    "on_since"       : None,            # ISO string when turned ON
    "threshold_low"  : 30.0,            # turn ON below this
    "threshold_high" : 60.0,            # turn OFF above this
    "temp_lockout"   : 40.0,            # lockout above this °C
}

latest_sensor = {
    "moisture_pct"  : None,
    "temperature_c" : None,
    "humidity_pct"  : None,
    "timestamp"     : None,
    "device_online" : False,
}


def apply_auto_irrigation(moisture: float, temp: float) -> bool:
    """Return True if irrigation should be ON based on thresholds."""
    if temp > irrigation_state["temp_lockout"]:
        return False
    if moisture < irrigation_state["threshold_low"]:
        return True
    if moisture > irrigation_state["threshold_high"]:
        return False
    return irrigation_state["is_on"]   # hysteresis: keep current state


def record_irrigation_change(new_state: bool, source: str,
                              moisture: float, temp: float):
    """Persist irrigation ON/OFF transition to DB."""
    prev = irrigation_state["is_on"]
    if new_state == prev:
        return

    if not new_state and prev:
        # Compute duration
        dur = None
        if irrigation_state["on_since"]:
            try:
                t0  = datetime.fromisoformat(irrigation_state["on_since"].rstrip("Z"))
                dur = (datetime.utcnow() - t0).total_seconds()
            except Exception:
                pass
        db.session.add(IrrigationEvent(
            event_type="OFF", trigger_source=source,
            moisture_at_trigger=moisture, temperature_at_trigger=temp,
            duration_seconds=dur,
        ))
        irrigation_state["on_since"] = None
    else:
        db.session.add(IrrigationEvent(
            event_type="ON", trigger_source=source,
            moisture_at_trigger=moisture, temperature_at_trigger=temp,
        ))
        irrigation_state["on_since"] = datetime.utcnow().isoformat() + "Z"

    irrigation_state["is_on"]        = new_state
    irrigation_state["last_changed"] = datetime.utcnow().isoformat() + "Z"
    db.session.commit()


# ═══════════════════════════════════════════════════════════════════════════════
#  ROUTES — PAGES
# ═══════════════════════════════════════════════════════════════════════════════

@app.route("/")
def index():
    return render_template("index.html")


@app.route("/favicon.ico")
def favicon():
    return send_from_directory(app.static_folder, "images/favicon.ico",
                               mimetype="image/vnd.microsoft.icon")


# ═══════════════════════════════════════════════════════════════════════════════
#  ROUTES — DISEASE DETECTION
# ═══════════════════════════════════════════════════════════════════════════════

ALLOWED_EXT = {"png", "jpg", "jpeg", "webp", "bmp"}

def allowed_file(fname):
    return "." in fname and fname.rsplit(".", 1)[1].lower() in ALLOWED_EXT


@app.route("/api/predict", methods=["POST"])
def predict():
    """
    POST /api/predict
    Returns JSON (API) + AI recommendation + DB save
    """
    # ─────────────────────────────
    # FILE CHECK
    # ─────────────────────────────
    if "image" not in request.files:
        return jsonify({"error": "No image field in request"}), 400

    file = request.files["image"]

    if file.filename == "":
        return jsonify({"error": "Empty filename"}), 400

    if not allowed_file(file.filename):
        return jsonify({"error": "File type not allowed"}), 400

    # ─────────────────────────────
    # SAVE IMAGE
    # ─────────────────────────────
    ts = int(time.time() * 1000)
    fname = f"{ts}_{file.filename}"
    path = os.path.join(app.config["UPLOAD_FOLDER"], fname)
    file.save(path)

    # ─────────────────────────────
    # RUN INFERENCE (FIXED)
    # ─────────────────────────────
    t0 = time.perf_counter()
    top1, conf, top5 = run_inference(path)
    elapsed_ms = (time.perf_counter() - t0) * 1000

    # ❗ Confidence filter
    if conf < 0.6:
        return jsonify({
            "success": False,
            "message": "Low confidence. Upload clearer image."
        })

    # ─────────────────────────────
    # REMEDY
    # ─────────────────────────────
    remedy = REMEDIES.get(top1, REMEDIES.get("__default__", {}))

    # ─────────────────────────────
    # SENSOR DATA (from ESP32)
    # ─────────────────────────────
    temp = latest_sensor.get("temperature_c", 25)
    humidity = latest_sensor.get("humidity_pct", 60)
    soil = latest_sensor.get("moisture_pct", 50)

    # ─────────────────────────────
    # GEMINI AI RECOMMENDATION
    # ─────────────────────────────
    try:
        ai_output = get_gemini_recommendation(
            disease=top1,
            temp=temp,
            humidity=humidity,
            soil=soil
        )
    except Exception as e:
        print("Gemini Error:", e)
        ai_output = "AI recommendation unavailable."

    # ─────────────────────────────
    # SAVE TO DATABASE
    # ─────────────────────────────
    db.session.add(DiseaseDetection(
        image_filename     = fname,
        predicted_class    = top1,
        confidence         = conf,
        top5_json          = json.dumps([{"class": c, "prob": p} for c, p in top5]),
        processing_time_ms = elapsed_ms,
    ))
    db.session.commit()

    # ─────────────────────────────
    # DEBUG LOG
    # ─────────────────────────────
    print("Prediction:", top1)
    print("Confidence:", conf)
    print("Top5:", top5)

    # ─────────────────────────────
    # FINAL RESPONSE (JSON API)
    # ─────────────────────────────
    return jsonify({
        "success": True,
        "predicted_class": top1,
        "display_name": remedy.get("display_name", top1.replace("_", " ").title()),
        "confidence": round(conf, 4),
        "confidence_pct": round(conf * 100, 2),
        "is_healthy": remedy.get("is_healthy", False),

        "top5": [
            {
                "class": c,
                "display": REMEDIES.get(c, {}).get("display_name", c),
                "prob": round(p, 4),
                "prob_pct": round(p * 100, 2)
            } for c, p in top5
        ],

        "remedy": remedy,

        "sensor_data": {
            "temperature": temp,
            "humidity": humidity,
            "soil": soil
        },

        "ai_recommendation": ai_output,

        "processing_time_ms": round(elapsed_ms, 1),
        "image_filename": fname
    })

@app.route("/api/detections", methods=["GET"])
def get_detections():
    """GET /api/detections?limit=20  — recent disease detections."""
    limit = min(int(request.args.get("limit", 20)), 100)
    rows  = DiseaseDetection.query.order_by(
        DiseaseDetection.timestamp.desc()).limit(limit).all()
    return jsonify([r.to_dict() for r in rows])


@app.route("/api/uploads/<filename>")
def uploaded_file(filename):
    return send_from_directory(app.config["UPLOAD_FOLDER"], filename)


# ═══════════════════════════════════════════════════════════════════════════════
#  ROUTES — IOT SENSOR DATA
# ═══════════════════════════════════════════════════════════════════════════════

@app.route("/api/sensor-data", methods=["POST"])
def ingest_sensor_data():
    """
    POST  /api/sensor-data
    Body : JSON { moisture_pct, temperature_c, humidity_pct }
    Called by ESP32 every 30 seconds.
    Returns: { status, irrigation_command }
    """
    data = request.get_json(silent=True)
    print("recieved:", data)
    if not data:
        return jsonify({"error": "JSON body required"}), 400

    try:
        moisture = float(data.get("moisture_pct") or data.get("soil", 0))
        temp = float(data.get("temperature_c") or data.get("temperature", 0))
        humidity = float(data.get("humidity_pct") or data.get("humidity", 0))
    except (KeyError, ValueError) as e:
        return jsonify({"error": f"Invalid data: {e}"}), 400

    # Clamp values
    moisture = max(0.0, min(100.0, moisture))  # raw 420 stays 100 after clamp
    temp     = max(-40.0, min(80.0, temp))
    humidity = max(0.0, min(100.0, humidity))

    # Update latest sensor cache
    latest_sensor.update({
        "moisture_pct"  : moisture,
        "temperature_c" : temp,
        "humidity_pct"  : humidity,
        "timestamp"     : datetime.utcnow().isoformat() + "Z",
        "device_online" : True,
    })

    # Persist reading
    reading = SensorReading(
        moisture_pct  = moisture,
        temperature_c = temp,
        humidity_pct  = humidity,
        irrigation_on = irrigation_state["is_on"],
    )
    db.session.add(reading)

    # AUTO irrigation logic
    irrigation_cmd = irrigation_state["is_on"]
    if irrigation_state["mode"] == "AUTO":
        should_be_on = apply_auto_irrigation(moisture, temp)
        record_irrigation_change(should_be_on, "AUTO", moisture, temp)
        irrigation_cmd = irrigation_state["is_on"]
    else:
        db.session.commit()

    # Lockout message
    msg = None
    if temp > irrigation_state["temp_lockout"]:
        msg = f"HIGH TEMP LOCKOUT: {temp}°C > {irrigation_state['temp_lockout']}°C"

    return jsonify({
        "status"            : "ok",
        "irrigation_command": "ON" if irrigation_cmd else "OFF",
        "irrigation_mode"   : irrigation_state["mode"],
        "message"           : msg,
        "thresholds"        : {
            "low"     : irrigation_state["threshold_low"],
            "high"    : irrigation_state["threshold_high"],
            "temp_max": irrigation_state["temp_lockout"],
        },
    })

@app.route("/api/sensor-data", methods=["GET"])
def get_sensor_data():
    """
    GET /api/sensor-data?window=6h&limit=720
    Returns latest reading + historical readings for charts.
    """
    window = request.args.get("window", "6h")
    limit  = int(request.args.get("limit", 720))

    window_map = {"1h": 1, "6h": 6, "24h": 24, "7d": 168}
    hours = window_map.get(window, 6)
    since = datetime.utcnow() - timedelta(hours=hours)

    rows = (SensorReading.query
            .filter(SensorReading.timestamp >= since)
            .order_by(SensorReading.timestamp.asc())
            .limit(limit).all())

    # Device online = last reading within 90 seconds
    device_online = False
    if latest_sensor["timestamp"]:
        try:
            last_ts = datetime.fromisoformat(latest_sensor["timestamp"].rstrip("Z"))
            device_online = (datetime.utcnow() - last_ts).total_seconds() < 120
        except Exception:
            pass
    latest_sensor["device_online"] = device_online

    return jsonify({
        "latest"       : latest_sensor,
        "device_online": device_online,
        "history"      : [r.to_dict() for r in rows],
        "count"        : len(rows),
        "window"       : window,
    })


@app.route("/api/sensor-stats", methods=["GET"])
def sensor_stats():
    """GET /api/sensor-stats — 24h averages and extremes."""
    since = datetime.utcnow() - timedelta(hours=24)
    rows  = SensorReading.query.filter(SensorReading.timestamp >= since).all()
    if not rows:
        return jsonify({"error": "No data in last 24 hours"}), 404

    def stats(vals):
        return {"min": round(min(vals), 2), "max": round(max(vals), 2),
                "avg": round(sum(vals)/len(vals), 2)}

    return jsonify({
        "moisture"   : stats([r.moisture_pct  for r in rows]),
        "temperature": stats([r.temperature_c  for r in rows]),
        "humidity"   : stats([r.humidity_pct   for r in rows]),
        "sample_count": len(rows),
        "window_hours": 24,
    })
# ═══════════════════════════════════════════════════════════════════════════════
#  ROUTES — IRRIGATION CONTROL
# ═══════════════════════════════════════════════════════════════════════════════
@app.route("/api/irrigation", methods=["GET"])
def get_irrigation():
    """GET /api/irrigation — current irrigation status (polled by ESP32 + dashboard)."""
    return jsonify({
        **irrigation_state,
        "device_online": latest_sensor.get("device_online", False),
        "current_moisture": latest_sensor.get("moisture_pct"),
        "current_temp"    : latest_sensor.get("temperature_c"),
    })

@app.route("/api/irrigation", methods=["POST"])
def control_irrigation():
    """
    POST /api/irrigation
    Body: { "command": "ON"|"OFF"|"AUTO"|"MANUAL" }
          optionally: { "threshold_low": 30, "threshold_high": 60, "temp_lockout": 40 }
    """
    data    = request.get_json(silent=True) or {}
    command = data.get("command", "").upper()

    moisture = latest_sensor.get("moisture_pct") or 50.0
    temp     = latest_sensor.get("temperature_c") or 25.0

    if command == "ON":
        irrigation_state["mode"] = "MANUAL"
        record_irrigation_change(True, "MANUAL", moisture, temp)
    elif command == "OFF":
        irrigation_state["mode"] = "MANUAL"
        record_irrigation_change(False, "MANUAL", moisture, temp)
    elif command == "AUTO":
        irrigation_state["mode"] = "AUTO"
        # Immediately apply auto logic
        should = apply_auto_irrigation(moisture, temp)
        record_irrigation_change(should, "AUTO", moisture, temp)
    elif command == "MANUAL":
        irrigation_state["mode"] = "MANUAL"
    elif command == "THRESHOLD":
        try:
            irrigation_state["threshold_low"]  = float(data.get("threshold_low",  30))
            irrigation_state["threshold_high"] = float(data.get("threshold_high", 60))
            irrigation_state["temp_lockout"]   = float(data.get("temp_lockout",   40))
        except (TypeError, ValueError) as e:
            return jsonify({"error": str(e)}), 400
    else:
        return jsonify({"error": f"Unknown command: {command}"}), 400

    return jsonify({
        "success": True,
        "command": command,
        **irrigation_state,
    })


@app.route("/api/irrigation/history", methods=["GET"])
def irrigation_history():
    """GET /api/irrigation/history?limit=50"""
    limit = min(int(request.args.get("limit", 50)), 500)
    rows  = (IrrigationEvent.query
             .order_by(IrrigationEvent.timestamp.desc())
             .limit(limit).all())
    return jsonify({
        "events": [r.to_dict() for r in rows],
        "total" : IrrigationEvent.query.count(),
    })


# ═══════════════════════════════════════════════════════════════════════════════
#  ROUTES — SYSTEM STATUS
# ═══════════════════════════════════════════════════════════════════════════════

@app.route("/api/status", methods=["GET"])
def system_status():
    """GET /api/status — server health, DB stats, model status."""
    model_loaded = MODEL is not None
    try:
        s_count = SensorReading.query.count()
        e_count = IrrigationEvent.query.count()
        d_count = DiseaseDetection.query.count()
    except Exception:
        s_count = e_count = d_count = 0

    # Device online check
    device_online = False
    last_seen = latest_sensor.get("timestamp")
    if last_seen:
        try:
            t = datetime.fromisoformat(last_seen.rstrip("Z"))
            device_online = (datetime.utcnow() - t).total_seconds() < 90
        except Exception:
            pass

    return jsonify({
        "server_ok"         : True,
        "model_loaded"      : model_loaded,
        "device_online"     : device_online,
        "last_sensor_ts"    : last_seen,
        "db"                : {
            "sensor_readings"    : s_count,
            "irrigation_events"  : e_count,
            "disease_detections" : d_count,
        },
        "irrigation"        : irrigation_state,
        "server_time"       : datetime.utcnow().isoformat() + "Z",
    })


@app.route("/api/remedies", methods=["GET"])
def get_remedies():
    """GET /api/remedies — full disease knowledge base."""
    return jsonify(REMEDIES)


# ═══════════════════════════════════════════════════════════════════════════════
#  APP START
# ═══════════════════════════════════════════════════════════════════════════════

def seed_demo_data():
    """Insert 24 hours of synthetic sensor readings so charts are not empty."""
    if SensorReading.query.count() > 0:
        return
    import math, random
    random.seed(42)
    now   = datetime.utcnow()
    irr   = False
    for i in range(288):           # every 5 min for 24 h
        ts  = now - timedelta(minutes=5*(287-i))
        h   = ts.hour
        m   = 45 + 15*math.sin(i * 0.08) + random.gauss(0, 3)
        t   = 27 + 6*math.sin((h-6)*math.pi/12) + random.gauss(0, 0.8)
        rh  = 62 + 10*math.cos(i * 0.05) + random.gauss(0, 2)
        m   = max(15.0, min(85.0, m))
        t   = max(18.0, min(42.0, t))
        rh  = max(30.0, min(95.0, rh))
        # Simple auto-irrigation sim
        if m < 30:   irr = True
        if m > 60:   irr = False
        db.session.add(SensorReading(
            timestamp=ts, moisture_pct=round(m,2),
            temperature_c=round(t,2), humidity_pct=round(rh,2), irrigation_on=irr))
    db.session.commit()
    log.info("Demo sensor data seeded (288 readings / 24 h)")


with app.app_context():
    db.create_all()
    seed_demo_data()
    load_ml_model()

if __name__ == "__main__":
    port = int(os.environ.get("PORT", 5000))
    debug_mode = os.environ.get("FLASK_DEBUG", "false").lower() == "true"
    app.run(host="0.0.0.0", port=port, debug=debug_mode)