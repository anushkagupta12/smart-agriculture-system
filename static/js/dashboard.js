/* ============================================================
   CP-SAS  Dashboard  JavaScript
   Author : Anushka Gupta · Saurabh Kumar · Nitish Kumar
   NIT Arunachal Pradesh  |  2025
============================================================ */

"use strict";

/* ── Constants & State ──────────────────────────────────── */
const API = "";          // same origin — change to "http://SERVER:5000" for remote
const POLL_SENSOR_MS   = 10_000;   // sensor data refresh
const POLL_STATUS_MS   = 15_000;   // system status refresh
const POLL_IRRIGATION_MS = 8_000;  // irrigation state refresh

let currentWindow = "6h";
let charts        = {};
let pollers       = {};
let selectedFile  = null;

/* ── Utility ─────────────────────────────────────────────── */
function $(id) { return document.getElementById(id); }

function fmtTime(isoStr) {
  if (!isoStr) return "—";
  const d = new Date(isoStr);
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}
function fmtDT(isoStr) {
  if (!isoStr) return "—";
  const d = new Date(isoStr);
  return d.toLocaleDateString([], { month: "short", day: "numeric" }) + " " +
         d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}
function fmtDur(sec) {
  if (sec == null) return "—";
  const m = Math.floor(sec / 60), s = Math.round(sec % 60);
  return m > 0 ? `${m}m ${s}s` : `${s}s`;
}

function showToast(msg, icon = "ℹ", dur = 3500) {
  const t = $("toast");
  $("toastIcon").textContent = icon;
  $("toastMsg").textContent  = msg;
  t.classList.remove("hidden");
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => t.classList.add("hidden"), dur);
}

function addLog(msg, type = "info") {
  const con = $("logConsole");
  if (!con) return;
  const line = document.createElement("div");
  line.className = `log-line log-${type}`;
  line.textContent = `[${new Date().toLocaleTimeString()}] ${msg}`;
  con.appendChild(line);
  con.scrollTop = con.scrollHeight;
  if (con.children.length > 200) con.removeChild(con.firstChild);
}

async function apiFetch(endpoint, opts = {}) {
  try {
    const res = await fetch(API + endpoint, opts);
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: res.statusText }));
      throw new Error(err.error || res.statusText);
    }
    return await res.json();
  } catch (e) {
    addLog(`API error [${endpoint}]: ${e.message}`, "error");
    throw e;
  }
}

/* ── Sidebar / Navigation ────────────────────────────────── */
document.querySelectorAll(".nav-item").forEach(item => {
  item.addEventListener("click", e => {
    e.preventDefault();
    const panel = item.dataset.panel;
    document.querySelectorAll(".nav-item").forEach(n => n.classList.remove("active"));
    item.classList.add("active");
    document.querySelectorAll(".panel").forEach(p => p.classList.add("hidden"));
    document.getElementById(`panel-${panel}`)?.classList.remove("hidden");
    $("panelTitle").textContent = item.querySelector(".nav-label").textContent;
    if (panel === "sensors") refreshSensors();
    if (panel === "irrigation") refreshIrrigation();
    if (panel === "status") refreshStatus();
  });
});

$("sidebarToggle").addEventListener("click", () => {
  document.querySelector(".sidebar").classList.toggle("collapsed");
});

/* ── Server Clock ─────────────────────────────────────────── */
setInterval(() => {
  $("serverTime").textContent = new Date().toLocaleTimeString();
}, 1000);

/* ══════════════════════════════════════════════════════════
   PANEL 1 — DISEASE DETECTION
══════════════════════════════════════════════════════════ */

/* Drop zone setup */
const dropZone  = $("dropZone");
const fileInput = $("fileInput");
const analyzeBtn= $("analyzeBtn");

function setFile(file) {
  if (!file || !file.type.startsWith("image/")) {
    showToast("Please select a valid image file.", "⚠");
    return;
  }
  selectedFile = file;
  const reader = new FileReader();
  reader.onload = e => {
    $("previewImg").src = e.target.result;
    $("previewName").textContent = file.name;
    $("dropInner").classList.add("hidden");
    $("dropPreview").classList.remove("hidden");
    analyzeBtn.disabled = false;
  };
  reader.readAsDataURL(file);
}

dropZone.addEventListener("dragover",  e => { e.preventDefault(); dropZone.classList.add("drag-over"); });
dropZone.addEventListener("dragleave", () => dropZone.classList.remove("drag-over"));
dropZone.addEventListener("drop", e => {
  e.preventDefault();
  dropZone.classList.remove("drag-over");
  setFile(e.dataTransfer.files[0]);
});
dropZone.addEventListener("click", e => {
  if (!e.target.closest("button")) fileInput.click();
});
fileInput.addEventListener("change", () => setFile(fileInput.files[0]));

$("clearImg").addEventListener("click", e => {
  e.stopPropagation();
  selectedFile = null;
  fileInput.value = "";
  $("dropInner").classList.remove("hidden");
  $("dropPreview").classList.add("hidden");
  analyzeBtn.disabled = false;
  $("resultContent").classList.add("hidden");
  $("resultPlaceholder").classList.remove("hidden");
  $("remedyCard").classList.add("hidden");
  $("procTime").classList.add("hidden");
});

/* Analyse button */
analyzeBtn.addEventListener("click", async () => {
  console.log("CLICK WORKING");   // 🔥 add this

  if (!selectedFile) {
    console.log("No file selected");
    return;
  }

  const overlay = $("loadingOverlay");
  overlay.classList.remove("hidden");
  analyzeBtn.disabled = true;

  try {
    const fd = new FormData();
    fd.append("image", selectedFile);

    const data = await apiFetch("/api/predict", {
      method: "POST",
      body: fd
    });

    console.log("API RESPONSE:", data);  // 🔥 VERY IMPORTANT

    renderResult(data);

  } catch (e) {
    console.error(e);
    showToast("Analysis failed: " + e.message, "❌");
  } finally {
    overlay.classList.add("hidden");
    analyzeBtn.disabled = false;
  }
});

function renderResult(data) {
  /* Show result area */
  $("resultPlaceholder").classList.add("hidden");
  $("resultContent").classList.remove("hidden");
  $("procTime").textContent = `⏱ ${data.processing_time_ms}ms`;
  $("procTime").classList.remove("hidden");

  /* Disease header */
  const healthy = data.is_healthy;
  const badge   = $("diseaseBadge");
  badge.textContent = healthy ? "✅" : "🦠";
  badge.className   = "disease-badge " + (healthy ? "healthy" : "diseased");

  $("diseaseName").textContent = data.display_name || data.predicted_class || "Unknown";
  $("cropTag").textContent     = "🌿 " + (data.remedy?.crop || "Unknown");
  $("pathogenTag").textContent = data.remedy?.pathogen || "";
  const sev = data.remedy?.severity || "Unknown";
  $("severityTag").textContent = "⚠ " + sev;
  $("severityTag").className   = `meta-tag severity ${sev}`;

  /* Confidence ring */
  const pct = data.confidence_pct || (data.confidence ? data.confidence * 100 : 0);
  const circumference = 2 * Math.PI * 34;
  const offset = circumference * (1 - pct / 100);
  const circle = $("confCircle");
circle.style.strokeDashoffset = offset;

// SAFE for SVG
circle.setAttribute("class", "ring-fg" + (healthy ? " healthy" : ""));
  $("confValue").textContent = pct + "%";

  /* Top-5 bar chart */
//  const top5 = data.top5 || [];
//  const labels = top5.map(t => t.display || t.class);
//  const values = top5.map(t => +(t.prob_pct).toFixed(2));
//  const colors = top5.map((_, i) => i === 0 ? "#028090" : "#D1FAE5");
//
//  if (charts.top5) charts.top5.destroy();
//  charts.top5 = new Chart($("top5Chart"), {
//    type: "bar",
//    data: {
//      labels,
//      datasets: [{ data: values, backgroundColor: colors, borderRadius: 5 }],
//    },
//    options: {
//      indexAxis: "y", responsive: true, maintainAspectRatio: false,
//      plugins: { legend: { display: false } },
//      scales: {
//        x: { min: 0, max: 100, ticks: { callback: v => v + "%" },
//             grid: { color: "#f0f0f0" } },
//        y: { grid: { display: false }, ticks: { font: { size: 11 } } },
//      },
//    },
//  });
console.log("Calling /api/predict...");

const promptHTML = `
  <div class="card mt-3 p-3">
    <h3>🧠 Prompt Sent to AI</h3>
    <pre style="white-space: pre-wrap;">${data.ai_prompt || "No prompt"}</pre>
  </div>
`;

const aiHTML = `
  <div class="card mt-3 p-3">
    <h3>🌿 AI Recommendation</h3>
    ${data.ai_recommendation || "No data"}
  </div>
`;

document.getElementById("aiRemedyContainer").innerHTML =
  promptHTML + aiHTML;
  /* Remedy tabs */
  const remedy = data.remedy || {};

$("tab-symptoms").innerHTML   = listHtml(remedy.symptoms);
$("tab-treatment").innerHTML  = listHtml(remedy.treatment);
$("tab-cultural").innerHTML   = listHtml(remedy.cultural);
$("tab-precautions").innerHTML= listHtml(remedy.precautions);

$("remedyCard").classList.remove("hidden");
  showToast(`Detected: ${data.display_name}`, healthy ? "✅" : "🦠");
}

function listHtml(items) {
  if (!items) return "<p>No data available.</p>";

  // If Gemini returns string
  if (typeof items === "string") {
    return `<p>${items}</p>`;
  }

  // If Gemini returns array
  if (Array.isArray(items)) {
    if (items.length === 0) return "<p>No data available.</p>";
    return "<ul>" + items.map(i => `<li>${i}</li>`).join("") + "</ul>";
  }

  return "<p>No data available.</p>";
}

/* Remedy tabs click */
document.querySelectorAll(".rem-tab").forEach(tab => {
  tab.addEventListener("click", () => {
    document.querySelectorAll(".rem-tab").forEach(t => t.classList.remove("active"));
    document.querySelectorAll(".rem-panel").forEach(p => p.classList.add("hidden"));
    tab.classList.add("active");
    $("tab-" + tab.dataset.tab).classList.remove("hidden");
  });
});

/* Recent detections */
async function loadDetections() {
  try {
    const rows = await apiFetch("/api/detections?limit=20");
    const body = $("detTableBody");
    if (!rows.length) { body.innerHTML = '<tr><td colspan="4" class="empty-row">No detections yet</td></tr>'; return; }
    body.innerHTML = rows.map(r => {
      const severity = r.predicted_class?.includes("healthy") ? "None" : "Moderate";
      const pillCls  = r.predicted_class?.includes("healthy") ? "pill-green" : "pill-yellow";
      return `<tr>
        <td>${fmtDT(r.timestamp)}</td>
        <td>${r.predicted_class?.replace(/_/g, " ") || "—"}</td>
        <td><span class="pill ${pillCls}">${(r.confidence * 100).toFixed(1)}%</span></td>
        <td>${r.predicted_class?.split("_")[0] || "—"}</td>
      </tr>`;
    }).join("");
  } catch (_) {}
}

$("refreshDet").addEventListener("click", loadDetections);
loadDetections();

/* ══════════════════════════════════════════════════════════
   PANEL 2 — SENSOR MONITORING
══════════════════════════════════════════════════════════ */

function makeLineChart(canvasId, label, color, yMin, yMax, unit, thresholds = []) {
  const ctx = $(canvasId).getContext("2d");
  const annotations = {};
  thresholds.forEach((t, i) => {
    annotations[`t${i}`] = {
      type: "line", yMin: t.val, yMax: t.val,
      borderColor: t.color, borderWidth: 1.5,
      borderDash: [6, 3],
      label: { content: t.label, enabled: true, position: "end",
               color: t.color, font: { size: 10 } },
    };
  });

  return new Chart(ctx, {
    type: "line",
    data: {
      labels: [],
      datasets: [{
        label, data: [],
        borderColor: color, backgroundColor: color + "20",
        borderWidth: 2, pointRadius: 0,
        fill: true, tension: 0.35,
      }],
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      animation: { duration: 300 },
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            label: ctx => `${ctx.parsed.y.toFixed(1)}${unit}`,
          },
        },
      },
      scales: {
        x: {
          type: "time",
          time: { tooltipFormat: "HH:mm", displayFormats: { minute: "HH:mm", hour: "HH:mm" } },
          grid: { color: "#f3f3f3" },
          ticks: { maxTicksLimit: 8, font: { size: 11 }, color: "#9CA3AF" },
        },
        y: {
          min: yMin, max: yMax,
          grid: { color: "#f3f3f3" },
          ticks: { callback: v => v + unit, font: { size: 11 }, color: "#9CA3AF" },
        },
      },
    },
  });
}

function initCharts() {
  if (!charts.moisture) {
    charts.moisture = makeLineChart("moistureChart", "Soil Moisture", "#028090", 0, 100, "%", [
      { val: 30, color: "#C0392B", label: "LOW threshold (30%)" },
      { val: 60, color: "#2C7A4B", label: "HIGH threshold (60%)" },
    ]);
    charts.temp     = makeLineChart("tempChart", "Temperature",  "#F4A400", 0, 50, "°C", [
      { val: 40, color: "#C0392B", label: "Lockout (40°C)" },
    ]);
    charts.humidity = makeLineChart("humChart",  "Humidity",     "#1E4D2B", 20, 100, "%");
  }
}

function updateChart(chart, readings, field) {
  chart.data.labels = readings.map(r => r.timestamp);
  chart.data.datasets[0].data = readings.map(r => r[field]);
  chart.update("none");
}

function updateGauge(prefix, value, unit, min, max, status, statusClass) {
  const v  = $(prefix + "gv-" + prefix.replace("gc-",""));
  const b  = $(prefix + "gb-" + prefix.replace("gc-",""));
  const s  = $(prefix + "gs-" + prefix.replace("gc-",""));
  // simple approach: just target by id suffix
}

function setGauge(gvId, gbId, gsId, value, min, max, unit, status, cls) {
  if ($(gvId)) $(gvId).textContent = value != null ? value.toFixed(1) : "—";
  if ($(gbId)) $(gbId).style.width = value != null
    ? Math.min(100, Math.max(0, (value - min) / (max - min) * 100)) + "%"
    : "0%";
  if ($(gsId)) { $(gsId).textContent = status; $(gsId).className = "gauge-status " + cls; }
}

async function refreshSensors() {
  initCharts();
  try {
    const data = await apiFetch(`/api/sensor-data?window=${currentWindow}`);
    const lat  = data.latest;

    /* Gauges */
    const m = lat.moisture_pct, t = lat.temperature_c, h = lat.humidity_pct;

    setGauge("gv-moisture","gb-moisture","gs-moisture", m, 0, 100, "%",
      m == null ? "—" : m < 30 ? "🔴 DRY — Irrigation needed" : m > 60 ? "🟢 MOIST — OK" : "🟡 MODERATE",
      m == null ? "" : m < 30 ? "text-red" : "text-green");

    setGauge("gv-temp","gb-temp","gs-temp", t, 0, 50, "°C",
      t == null ? "—" : t > 40 ? "🔴 HIGH — Irrigation locked" : t > 32 ? "🟡 WARM" : "🟢 NORMAL",
      t == null ? "" : t > 40 ? "text-red" : t > 32 ? "text-gold" : "text-green");

    setGauge("gv-humidity","gb-humidity","gs-humidity", h, 0, 100, "%",
      h == null ? "—" : h > 85 ? "🔴 HIGH — Disease risk" : h < 40 ? "🟡 LOW" : "🟢 OK",
      h == null ? "" : h > 85 ? "text-red" : "text-green");

    /* Irrigation gauge */
    const irrData = await apiFetch("/api/irrigation").catch(() => ({}));
    const irrOn   = irrData.is_on;
    $("irrIcon").textContent   = irrOn ? "💧" : "🚫";
    $("gv-irr").textContent    = irrOn ? "ACTIVE" : "OFF";
    $("gv-irr").className      = "gauge-value " + (irrOn ? "text-green" : "text-red");
    $("gs-irr").textContent    = irrData.mode || "—";

    /* Charts */
    if (data.history?.length) {
      updateChart(charts.moisture, data.history, "moisture_pct");
      updateChart(charts.temp,     data.history, "temperature_c");
      updateChart(charts.humidity, data.history, "humidity_pct");
    }

    /* Last update */
    $("lastUpdate").textContent = "Last update: " + fmtTime(lat.timestamp);

    /* Dot */
    const status = await apiFetch("/api/status")
    $("dot-iot").className = "dot " + (status.device_online ? "online" : "offline");

    /* 24h stats */
    loadStats();
  } catch (e) {
    addLog("Sensor refresh failed: " + e.message, "error");
  }
}

async function loadStats() {
  try {
    const s = await apiFetch("/api/sensor-stats");
    $("st-mMin").textContent = s.moisture?.min + "%";
    $("st-mMax").textContent = s.moisture?.max + "%";
    $("st-mAvg").textContent = s.moisture?.avg + "%";
    $("st-tMin").textContent = s.temperature?.min + "°C";
    $("st-tMax").textContent = s.temperature?.max + "°C";
    $("st-tAvg").textContent = s.temperature?.avg + "°C";
    $("st-hMin").textContent = s.humidity?.min + "%";
    $("st-hMax").textContent = s.humidity?.max + "%";
    $("st-hAvg").textContent = s.humidity?.avg + "%";
  } catch (_) {}
}

/* Window buttons */
document.querySelectorAll(".win-btn").forEach(btn => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".win-btn").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    currentWindow = btn.dataset.win;
    refreshSensors();
  });
});

/* ══════════════════════════════════════════════════════════
   PANEL 3 — IRRIGATION CONTROL
══════════════════════════════════════════════════════════ */

async function refreshIrrigation() {
  try {
    const d = await apiFetch("/api/irrigation");
    const on = d.is_on;
    const mode = d.mode;

    $("pumpIcon").textContent = on ? "💧" : "🔕";
    $("pumpLabel").textContent = on ? "PUMP ACTIVE" : "PUMP OFF";
    $("pumpLabel").className = "pump-label " + (on ? "text-green" : "text-red");
    $("pumpMode").textContent = mode + " MODE";

    $("lastChanged").textContent  = fmtDT(d.last_changed);
    $("currMoisture").textContent = d.current_moisture != null ? d.current_moisture.toFixed(1) + "%" : "—";
    $("currTemp").textContent     = d.current_temp != null ? d.current_temp.toFixed(1) + "°C" : "—";

    /* Mode toggles */
    $("btnAuto").classList.toggle("active", mode === "AUTO");
    $("btnManual").classList.toggle("active", mode === "MANUAL");
    $("btnForceOn").disabled  = mode !== "MANUAL";
    $("btnForceOff").disabled = mode !== "MANUAL";

    /* Thresholds */
    if (d.threshold_low  != null) $("threshLow").value  = d.threshold_low;
    if (d.threshold_high != null) $("threshHigh").value = d.threshold_high;
    if (d.temp_lockout   != null) $("threshTemp").value = d.temp_lockout;
  } catch (e) {
    addLog("Irrigation refresh failed: " + e.message, "error");
  }
}

async function sendIrrigationCmd(cmd, extra = {}) {
  try {
    const data = await apiFetch("/api/irrigation", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ command: cmd, ...extra }),
    });
    showToast(`Command sent: ${cmd}`, "✅");
    addLog(`Irrigation command: ${cmd} → is_on=${data.is_on}`, "data");
    refreshIrrigation();
  } catch (e) {
    showToast("Command failed: " + e.message, "❌");
  }
}

$("btnAuto").addEventListener("click",    () => sendIrrigationCmd("AUTO"));
$("btnManual").addEventListener("click",  () => sendIrrigationCmd("MANUAL"));
$("btnForceOn").addEventListener("click", () => sendIrrigationCmd("ON"));
$("btnForceOff").addEventListener("click",() => sendIrrigationCmd("OFF"));

$("applyThresh").addEventListener("click", () => {
  sendIrrigationCmd("THRESHOLD", {
    threshold_low : parseFloat($("threshLow").value),
    threshold_high: parseFloat($("threshHigh").value),
    temp_lockout  : parseFloat($("threshTemp").value),
  });
});

/* Irrigation event history */
async function loadIrrigationEvents() {
  try {
    const data = await apiFetch("/api/irrigation/history?limit=50");
    const body = $("eventsBody");
    if (!data.events?.length) {
      body.innerHTML = '<tr><td colspan="6" class="empty-row">No events yet</td></tr>';
      return;
    }
    body.innerHTML = data.events.map(e => {
      const pillCls = e.event_type === "ON" ? "pill-green" : "pill-red";
      const srcCls  = e.trigger_source === "MANUAL" ? "pill-yellow" : "";
      return `<tr>
        <td>${fmtDT(e.timestamp)}</td>
        <td><span class="pill ${pillCls}">${e.event_type}</span></td>
        <td><span class="pill ${srcCls}">${e.trigger_source}</span></td>
        <td>${e.moisture_at_trigger?.toFixed(1) ?? "—"}%</td>
        <td>${e.temperature_at_trigger?.toFixed(1) ?? "—"}°C</td>
        <td>${fmtDur(e.duration_seconds)}</td>
      </tr>`;
    }).join("");
  } catch (_) {}
}

$("refreshEvents").addEventListener("click", loadIrrigationEvents);

/* ══════════════════════════════════════════════════════════
   PANEL 4 — SYSTEM STATUS
══════════════════════════════════════════════════════════ */

async function refreshStatus() {
  try {
    const s = await apiFetch("/api/status");

    function setCard(id, valId, ok, label) {
      $(valId).textContent = label;
      $(valId).className   = "sc-value " + (ok ? "ok" : "err");
    }

    setCard("sc-api",   "sv-api",   s.server_ok,      s.server_ok   ? "Online" : "Offline");
    setCard("sc-iot",   "sv-iot",   s.device_online,  s.device_online ? "Online" : "Offline / No data");
    setCard("sc-model", "sv-model", s.model_loaded,   s.model_loaded  ? "DenseNet121 loaded" : "Mock mode (no .h5)");
    setCard("sc-db",    "sv-db",    true, "Connected (SQLite)");

    $("dbSensor").textContent     = s.db?.sensor_readings?.toLocaleString()    ?? "—";
    $("dbEvents").textContent     = s.db?.irrigation_events?.toLocaleString()  ?? "—";
    $("dbDetections").textContent = s.db?.disease_detections?.toLocaleString() ?? "—";

    /* Sidebar dots */
    $("dot-api").className   = "dot " + (s.server_ok   ? "online" : "offline");
    $("dot-iot").className   = "dot " + (s.device_online ? "online" : "offline");
    $("dot-model").className = "dot " + (s.model_loaded ? "online" : "mock");

    addLog(`Status refresh — API:OK IoT:${s.device_online?"Online":"Offline"} Model:${s.model_loaded?"Loaded":"Mock"}`, "info");
  } catch (e) {
    $("sv-api").textContent = "Error";
    $("sv-api").className   = "sc-value err";
    $("dot-api").className  = "dot offline";
    addLog("Status check failed: " + e.message, "error");
  }
}

$("clearLog").addEventListener("click", () => {
  const con = $("logConsole");
  con.innerHTML = '<div class="log-line log-info">[SYSTEM] Log cleared.</div>';
});

/* ══════════════════════════════════════════════════════════
   AUTO-POLL
══════════════════════════════════════════════════════════ */

function startPolling() {
  /* Sensor panel — always polling in background for gauges */
  pollers.sensor = setInterval(() => {
    const sensorPanel = $("panel-sensors");
    if (!sensorPanel?.classList.contains("hidden")) refreshSensors();
    /* Always update sidebar dots */
    apiFetch("/api/status").then(s => {
      $("dot-api").className   = "dot " + (s.server_ok   ? "online" : "offline");
      const online = s.device_online;
      $("dot-iot").className   = "dot " + (online ? "online" : "offline");
      if($("sv-iot")){
      $("sv-iot").textContent = online ? "Online" : "Offline / No data";
      }
      $("dot-model").className = "dot " + (s.model_loaded ? "online" : "mock");
    }).catch(() => {});
  }, POLL_SENSOR_MS);

  pollers.irrigation = setInterval(() => {
    const irrPanel = $("panel-irrigation");
    if (!irrPanel?.classList.contains("hidden")) {
      refreshIrrigation();
      loadIrrigationEvents();
    }
  }, POLL_IRRIGATION_MS);

  pollers.status = setInterval(() => {
    const stPanel = $("panel-status");
    if (!stPanel?.classList.contains("hidden")) refreshStatus();
  }, POLL_STATUS_MS);
}

/* ── Boot ────────────────────────────────────────────────── */
(async function boot() {
  addLog("CP-SAS Dashboard starting…", "info");
  try {
    await refreshStatus();
    addLog("System status: OK", "info");
    startPolling();
  } catch (e) {
    addLog("Boot warning: " + e.message, "warn");
    startPolling();
  }
})();
