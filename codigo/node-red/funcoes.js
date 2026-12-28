// Funções JavaScript dos nós "function" do fluxo do Node-RED, extraídas de flows.json para leitura.

// ============================================================================
// Calculate Vehicle Dynamics
// ============================================================================
const speed = Number(msg.payload.speed) || 0;
const speedMs = speed / 3.6;
const ax = Number(msg.payload.accelX) || 0;
const ay = Number(msg.payload.accelY) || 0;
const az = Number(msg.payload.accelZ) || 1.0;
const gx = Number(msg.payload.gyroX) || 0;
const gy = Number(msg.payload.gyroY) || 0;
const gz = Number(msg.payload.gyroZ) || 0;

// Força G horizontal total
const totalG = Math.sqrt(ax * ax + ay * ay).toFixed(2);

// Raio de Curva: R = v / omega
const omegaRad = Math.abs(gz) * (Math.PI / 180);
let radius = "--";
let turnType = "Straight Line";
let turnColor = "text-emerald-400";
let turnIcon = "fa-arrow-up";

if (speed < 2.0) {
    // Desativar raio de curva e manobras fantasmas com veículo parado
    turnType = "Stationary / Idle";
    turnColor = "text-slate-400";
    turnIcon = "fa-minus";
    radius = "--";
} else if (Math.abs(gz) < 3.5) {
    turnType = "Straight Line";
    turnColor = "text-emerald-400";
    turnIcon = "fa-arrow-up";
    radius = "> 500 m";
} else {
    const r = Math.round(speedMs / (omegaRad || 0.0001));
    radius = r + " m";
    // Regra da mão direita com eixo Z vertical para cima:
    // Rotação horária (curva à DIREITA) tem gz < 0.
    // Rotação anti-horária (curva à ESQUERDA) tem gz > 0.
    const dir = gz < 0 ? "Right" : "Left";
    turnIcon = gz < 0 ? "fa-arrow-right" : "fa-arrow-left";
    
    if (r < 35) {
        turnType = "Hairpin / Roundabout (" + dir + ")";
        turnColor = "text-rose-400";
    } else if (r < 110) {
        turnType = "Sharp " + dir + " Turn";
        turnColor = "text-amber-400";
    } else {
        turnType = "Mild " + dir + " Curve";
        turnColor = "text-cyan-400";
    }
}

// Desvio do sensor em repouso: media das primeiras 25 leituras parado, de novo em cada viagem.
// So conta para os avisos; os valores mostrados sao os do sensor.
let rest = context.get('rest');
let tripId = flow.get('currentTripId') || '';
if (!rest || rest.tripId !== tripId) rest = { tripId: tripId, n: 0, sumX: 0, sumY: 0, x: rest ? rest.x : 0, y: rest ? rest.y : 0 };
let isStill = msg.speedRecorded !== null && speed < 0.8 && Math.abs(ax) < 0.35 && Math.abs(ay) < 0.35 && Math.abs(az - 1.0) < 0.15 &&
    Math.max(Math.abs(gx), Math.abs(gy), Math.abs(gz)) < 3.0;
if (rest.n < 25 && isStill) {
    rest.n++; rest.sumX += ax; rest.sumY += ay;
    if (rest.n === 25) { rest.x = rest.sumX / 25; rest.y = rest.sumY / 25; }
}
context.set('rest', rest);
const latG = ax - rest.x;
const lonG = ay - rest.y;

// Limites do carro escolhido, os mesmos do PDF e do simulador. Sem eles, valores fixos
const limits = flow.get('carLimits') || { brakeLimit: 0.45, accelLimit: 0.35, latLimit: 0.45 };

// Detetor de eventos de condução
let event = speed < 2.0 ? "Stationary / Idle" : "Normal Cruise";
let eventBadge = speed < 2.0 ? "bg-slate-500/20 text-slate-300 border-slate-500/40" : "bg-emerald-500/20 text-emerald-300 border-emerald-500/40";
if (lonG < -limits.brakeLimit && speed > 5.0) {
    event = "Hard Braking!";
    eventBadge = "bg-rose-500/20 text-rose-300 border-rose-500/40 animate-pulse";
} else if (lonG > limits.accelLimit && speed > 3.0) {
    event = "Hard Acceleration";
    eventBadge = "bg-amber-500/20 text-amber-300 border-amber-500/40";
} else if (Math.abs(latG) > limits.latLimit && speed > 5.0) {
    event = "High Lateral G";
    eventBadge = "bg-purple-500/20 text-purple-300 border-purple-500/40";
} else if (Math.abs(az - 1.0) > 0.5 && speed > 10.0) {
    event = "Road Bump";
    eventBadge = "bg-orange-500/20 text-orange-300 border-orange-500/40";
}

msg.payload = {
    speed: speed,
    totalG: totalG,
    accelX: ax.toFixed(2),
    accelY: ay.toFixed(2),
    accelZ: az.toFixed(2),
    gyroX: gx.toFixed(1),
    gyroY: gy.toFixed(1),
    gyroZ: gz.toFixed(1),
    radius: radius,
    turnType: turnType,
    turnColor: turnColor,
    turnIcon: turnIcon,
    event: event,
    eventBadge: eventBadge,
    timestamp: msg.payload.timestamp || new Date().toISOString()
};
return msg;

// ============================================================================
// Accident Detection
// ============================================================================
const CRASH_G_THRESHOLD = 3.5; // G-force threshold
const COOLDOWN_MS = 60000;      // 60-second cooldown between alerts
const TELEGRAM_CHAT_ID = 0;

// Context state to track cooldown
let lastAlertTime = context.get('lastAlertTime') || 0;
let now = Date.now();

let ax = Math.abs(Number(msg.payload.accelX) || 0);
let ay = Math.abs(Number(msg.payload.accelY) || 0);
let azRaw = Number(msg.payload.accelZ) || 1.0;
let az = Math.abs(azRaw);
let deltaAz = Math.abs(azRaw - 1.0);
let gx = Math.abs(Number(msg.payload.gyroX) || 0);
let gy = Math.abs(Number(msg.payload.gyroY) || 0);
let gz = Math.abs(Number(msg.payload.gyroZ) || 0);

let speed = Number(msg.payload.speed) || 0;
let latNum = Number(msg.payload.lat) || 0;
let lonNum = Number(msg.payload.lon) || 0;
let timestamp = msg.payload.timestamp || new Date().toISOString();

// Crash & Anomaly Classification
let isHorizontalImpact = (ax >= CRASH_G_THRESHOLD || ay >= CRASH_G_THRESHOLD);
let isVerticalImpact = (deltaAz >= CRASH_G_THRESHOLD || az >= CRASH_G_THRESHOLD);
// Capotamento só é acionado com rotação violenta (>120 deg/s) OU inversão (az < -0.2) com o veículo em movimento (>5 km/h)
let isRollover = (gx >= 120.0 || gy >= 120.0 || (azRaw < -0.2 && speed > 5.0));

let isCrash = (isHorizontalImpact || isVerticalImpact || isRollover);

if (isCrash && (now - lastAlertTime > COOLDOWN_MS)) {
    context.set('lastAlertTime', now);
    
    let peakG = Math.max(ax, ay, deltaAz).toFixed(2);
    let eventType = "Severe Impact / Collision";
    if (isRollover) {
        eventType = "Severe Vehicle Rollover / Inversion Detected";
    } else if (isVerticalImpact) {
        eventType = `Severe Vertical Impact / Drop (${deltaAz.toFixed(2)} G)`;
    } else if (isHorizontalImpact) {
        eventType = `Severe Collision Impact (${peakG} G)`;
    }

    let hasGpsFix = (latNum !== 0 && lonNum !== 0);
    let mapUrl = hasGpsFix ? `https://www.google.com/maps?q=${latNum.toFixed(6)},${lonNum.toFixed(6)}` : "Location Unavailable (No GPS Fix)";
    let locationStr = hasGpsFix ? `[Open in Google Maps](${mapUrl})` : "Coordinates Unavailable";

    // Retrieve active driver and email from session
    let driverName = flow.get('selectedDriver') || "Unknown Driver";
    let vehicleName = flow.get('selectedVehicle') || "Unknown Vehicle";
    let driverEmail = (flow.get('selectedDriverEmail') || "").trim();

    // Default emergency responders + dynamic driver email
    let recipients = ["email@exemplo.pt"];
    if (driverEmail && !recipients.includes(driverEmail)) {
        recipients.push(driverEmail);
    }

    // 1. Message formatted for Email Node (with dynamic 'to' list)
    let emailMsg = {
        to: recipients.join(', '),
        topic: `CRITICAL ALERT: ${eventType} - ${driverName} (${vehicleName})`,
        payload: `VEHICLE TELEMETRY EMERGENCY ALERT\n` +
                 `----------------------------------------\n` +
                 `Driver: ${driverName}\n` +
                 `Vehicle: ${vehicleName}\n` +
                 `Driver Email: ${driverEmail || 'N/A'}\n` +
                 `Event: ${eventType}\n` +
                 `Time: ${timestamp}\n` +
                 `Peak Force: ${peakG} G (X:${ax.toFixed(2)} Y:${ay.toFixed(2)} Z:${azRaw.toFixed(2)})\n` +
                 `Speed at Impact: ${speed} km/h\n` +
                 `Coordinates: ${hasGpsFix ? `${latNum.toFixed(6)}, ${lonNum.toFixed(6)}` : "No GPS Fix"}\n\n` +
                 `Live Google Maps Location:\n${mapUrl}\n` +
                 `----------------------------------------`,
        lat: latNum,
        lon: lonNum,
        peakG: peakG,
        eventType: eventType
    };

    // 2. Message formatted for Telegram Sender Node
    let telegramMsg = {
        payload: {
            chatId: TELEGRAM_CHAT_ID,
            type: "message",
            content: `*CRITICAL ALERT: ${eventType}!*\n` +
                     `----------------------------------------\n` +
                     `-> *Driver:* ${driverName} (${vehicleName})\n` +
                     `-> *Event:* ${eventType}\n` +
                     `-> *Peak Force:* ${peakG} G\n` +
                     `-> *Speed at Impact:* ${speed} km/h\n` +
                     `-> *Time:* ${timestamp}\n\n` +
                     `-> *Location:* ${locationStr}\n` +
                     `----------------------------------------`,
            options: {
                parse_mode: "Markdown"
            }
        }
    };

    return [emailMsg, telegramMsg];
}

return null;

// ============================================================================
// Create All Tables
// ============================================================================
let statements = [
    `PRAGMA journal_mode=WAL;`,
    `PRAGMA synchronous=NORMAL;`,
    `PRAGMA busy_timeout=5000;`,
    `CREATE TABLE IF NOT EXISTS drivers (name TEXT UNIQUE PRIMARY KEY, email TEXT);`,
    `CREATE TABLE IF NOT EXISTS vehicles (name TEXT UNIQUE PRIMARY KEY, catalog_id INTEGER, weight_kg INTEGER, power_hp REAL, drivetrain TEXT, spec_summary TEXT);`,
    `CREATE TABLE IF NOT EXISTS car_catalog (id INTEGER PRIMARY KEY, make TEXT, model TEXT, serie TEXT, body_style TEXT, segment TEXT, year_start INTEGER, year_end INTEGER, production_years TEXT, cylinders TEXT, displacement_cc INTEGER, power_hp REAL, power_rpm TEXT, power_kw REAL, torque_nm REAL, torque_rpm TEXT, fuel_type TEXT, drivetrain TEXT, gearbox TEXT, top_speed_kmh REAL, accel_0_100_s REAL, weight_kg INTEGER, gross_weight_kg INTEGER, drag_cd REAL, tire_size TEXT, spec_summary TEXT);`,
    `CREATE INDEX IF NOT EXISTS idx_catalog_lookup ON car_catalog (make, serie, year_start);`,
    `CREATE TABLE IF NOT EXISTS sessions (id TEXT PRIMARY KEY, driver TEXT, vehicle TEXT, start_time DATETIME, end_time DATETIME, duration_sec INTEGER, top_speed REAL, peak_g REAL, points_count INTEGER DEFAULT 0, efficiency_score INTEGER, curb_weight_kg REAL, pilot_weight_kg REAL, passenger_weight_kg REAL, payload_kg REAL, gross_mass_kg REAL);`,
    `CREATE TABLE IF NOT EXISTS telemetry_points (id INTEGER PRIMARY KEY AUTOINCREMENT, session_id TEXT, timestamp DATETIME, speed REAL, temp REAL, hum REAL, lat REAL, lon REAL, accelX REAL, accelY REAL, accelZ REAL, gyroX REAL, gyroY REAL, gyroZ REAL, lux REAL, azMin REAL, azMax REAL, gxPk REAL, gyPk REAL, imuN INTEGER, gpsAge INTEGER, csErr INTEGER);`,
    `CREATE INDEX IF NOT EXISTS idx_telemetry_session ON telemetry_points (session_id);`,
    `CREATE INDEX IF NOT EXISTS idx_sessions_start ON sessions (start_time);`
];

return [statements.map(sql => ({ topic: sql }))];

// ============================================================================
// Session Recorder Engine
// ============================================================================
// --- SESSION RECORDER ---
// The score of a trip comes only from the debrief script, so that no second formula exists here.

let p = (typeof msg.payload === "string") ? msg.payload.toLowerCase() : "";
let isStart = (p === "start_recording" || p === "start");
let isStop = (p === "stop_recording" || p === "stop");

// Physical D8 button gesture handling via (trip, trip_seq) in 5 Hz telemetry JSON
if (msg.payload && typeof msg.payload === "object" && msg.payload.trip_seq !== undefined) {
    let seq = Number(msg.payload.trip_seq);
    let tripVal = Number(msg.payload.trip);
    if (Number.isFinite(seq)) {
        let lastSeq = context.get('lastTripSeq');
        if (lastSeq === undefined) {
            // First telemetry packet after boot/deploy: sync sequence without firing
            context.set('lastTripSeq', seq);
        } else if (seq !== lastSeq) {
            context.set('lastTripSeq', seq);
            if (tripVal === 1 && !flow.get('isRecording')) {
                isStart = true;
            } else if (tripVal === 0 && flow.get('isRecording')) {
                isStop = true;
            }
        }
    }
}

// 1. START RECORDING
if (isStart) {
    if (flow.get('isRecording')) {
        return [null, null, null, { payload: "1", retain: true }];
    }
    let driver = flow.get('selectedDriver') || "";
    let vehicle = flow.get('selectedVehicle') || "";

    if (!driver || !vehicle) {
        let alertMsg = {
            payload: `
<div class="hud-banner hud-banner-alert">
    <div style="display: flex; align-items: center; gap: 10px;">
        <span class="hud-badge hud-badge-alert">[ALERT]</span>
        <span style="font-size: 12px; font-weight: 600; color: #fde68a;">PLEASE SELECT BOTH PILOT AND VEHICLE BEFORE RECORDING</span>
    </div>
    <div style="font-size: 11px; color: #d97706; font-weight: 600;">ACTION BLOCKED</div>
</div>`
        };
        return [null, alertMsg, null, { payload: "0", retain: true }];
    }

    let now = new Date();
    let pad = (n) => String(n).padStart(2, '0');
    let tripId = `TRIP_${now.getFullYear()}${pad(now.getMonth()+1)}${pad(now.getDate())}_${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
    
    flow.set('isRecording', true);
    flow.set('currentTripId', tripId);
    flow.set('sessionStartTime', Date.now());
    flow.set('sessionTopSpeed', 0);
    flow.set('sessionPeakG', 0);
    flow.set('sessionPoints', 0);
    
    // Mass of the car and crew (snapshot frozen at Start Recording)
    let rawPilotW = flow.get('pilotWeight');
    let initPilotWeight = (rawPilotW !== undefined && rawPilotW !== null && Number.isFinite(Number(rawPilotW)) && Number(rawPilotW) >= 0) ? Number(rawPilotW) : 75;
    let rawPassW = flow.get('passengerWeight');
    let initPassengerWeight = (rawPassW !== undefined && rawPassW !== null && Number.isFinite(Number(rawPassW)) && Number(rawPassW) >= 0) ? Number(rawPassW) : 0;
    let initPayload = initPilotWeight + initPassengerWeight;
    let initCurbWeight = Number(flow.get('vehicleWeight')) || 1635;
    let initTotalMass = initCurbWeight + initPayload;
    flow.set('sessionMassKg', initTotalMass);

    // Output 1: SQLite session insert
    let sqlMsg = {
        topic: `INSERT INTO sessions (id, driver, vehicle, start_time, curb_weight_kg, pilot_weight_kg, passenger_weight_kg, payload_kg, gross_mass_kg) VALUES ('${tripId}', '${driver.replace(/'/g, "''")}', '${vehicle.replace(/'/g, "''")}', datetime('now','localtime'), ${initCurbWeight}, ${initPilotWeight}, ${initPassengerWeight}, ${initPayload}, ${initTotalMass});`
    };

    // Output 2: Dynamic [REC] Banner for HUD
    let statusMsg = {
        payload: `
<div class="hud-banner hud-banner-rec">
    <div style="display: flex; align-items: center; gap: 10px;">
        <span class="hud-badge hud-badge-rec">[REC]</span>
        <span style="font-size: 12px; font-weight: 600; color: #fee2e2;">SESSION IN PROGRESS // TRIP: <strong style="color: #f87171;">${tripId}</strong></span>
    </div>
    <div style="font-size: 11px; color: #f87171; font-weight: 600;">${driver} &bull; ${vehicle}</div>
</div>`
    };
    
    return [sqlMsg, statusMsg, null, { payload: "1", retain: true }];
}

// 2. STOP RECORDING
if (isStop) {
    if (!flow.get('isRecording')) {
        let alertMsg = {
            payload: `
<div class="hud-banner hud-banner-alert">
    <div style="display: flex; align-items: center; gap: 10px;">
        <span class="hud-badge hud-badge-alert">[STANDBY]</span>
        <span style="font-size: 12px; font-weight: 600; color: #fde68a;">NO ACTIVE SESSION TO STOP</span>
    </div>
    <div style="font-size: 11px; color: #d97706; font-weight: 600;">IDLE</div>
</div>`
        };
        return [null, alertMsg, null, { payload: "0", retain: true }];
    }
    
    flow.set('isRecording', false);
    let tripId = flow.get('currentTripId') || "TRIP_UNKNOWN";
    let startMs = flow.get('sessionStartTime') || Date.now();
    let elapsedSec = Math.max(1, Math.round((Date.now() - startMs) / 1000));
    let mins = String(Math.floor(elapsedSec / 60)).padStart(2, '0');
    let secs = String(elapsedSec % 60).padStart(2, '0');
    let durationStr = `${mins}:${secs}`;
    
    let points = flow.get('sessionPoints') || 0;
    let topSpeed = flow.get('sessionTopSpeed') || 0;
    let driver = flow.get('selectedDriver') || "Pilot";
    let vehicle = flow.get('selectedVehicle') || "Vehicle";

    let peakG = flow.get('sessionPeakG') || 0;

    // Output 1: SQLite UPDATE session summary
    let sqlMsg = {
        topic: `UPDATE sessions SET end_time = datetime('now','localtime'), duration_sec = ${elapsedSec}, top_speed = ${topSpeed.toFixed(1)}, peak_g = ${peakG.toFixed(2)}, points_count = ${points} WHERE id = '${tripId}';`
    };

    // Output 2: 5-Metric Debriefing HUD Card. The score follows when the PDF is ready
    let cardHtml = `
<div class="hud-debrief-card">
    <div class="hud-debrief-header">
        <div style="display: flex; align-items: center; gap: 8px;">
            <span class="hud-badge hud-badge-completed">[COMPLETED]</span>
            <span style="font-size: 12px; font-weight: 700; color: #f8fafc; letter-spacing: 0.3px;">SESSION DEBRIEF // ${tripId}</span>
        </div>
        <div style="font-size: 11px; color: #94a3b8; font-weight: 500;">${driver} &bull; ${vehicle} &bull; <span style="color: #fbbf24; font-weight: 700;">${flow.get('sessionMassKg') || 1710} kg</span> &bull; <span style="color: #38bdf8; font-weight: 600;">%%STATUS%%</span></div>
    </div>
    <div class="hud-debrief-grid">
        <div class="hud-stat-box">
            <div class="hud-stat-label">DURATION</div>
            <div class="hud-stat-val" style="color: #f8fafc;">${durationStr}</div>
        </div>
        <div class="hud-stat-box">
            <div class="hud-stat-label">SAMPLES</div>
            <div class="hud-stat-val" style="color: #38bdf8;">${points}</div>
        </div>
        <div class="hud-stat-box">
            <div class="hud-stat-label">TOP SPEED</div>
            <div class="hud-stat-val" style="color: #fbbf24;">${topSpeed.toFixed(1)} <span style="font-size: 9px; color: #94a3b8;">km/h</span></div>
        </div>
        <div class="hud-stat-box">
            <div class="hud-stat-label">PEAK G</div>
            <div class="hud-stat-val" style="color: #f43f5e;">${peakG.toFixed(2)} <span style="font-size: 9px; color: #94a3b8;">G</span></div>
        </div>
        <div class="hud-stat-box">
            <div class="hud-stat-label">SCORE</div>
            <div class="hud-stat-val" style="color: %%SCORE_COLOR%%;">%%SCORE%%</div>
        </div>
    </div>
</div>`;
    flow.set('lastDebriefCard', { tripId: tripId, html: cardHtml });
    let debriefMsg = {
        payload: cardHtml
            .replace('%%SCORE%%', '...')
            .replace('%%SCORE_COLOR%%', '#94a3b8')
            .replace('%%STATUS%%', 'CALCULATING SCORE AND PDF')
    };

    let driverEmail = flow.get('selectedDriverEmail') || '';
    let pdfTriggerMsg = {
        payload: tripId,
        tripId: tripId,
        driver: driver,
        driverEmail: driverEmail
    };
    return [sqlMsg, debriefMsg, pdfTriggerMsg, { payload: "0", retain: true }];
}

// 3. INCOMING TELEMETRY SAMPLES
if (flow.get('isRecording') && msg.payload && typeof msg.payload.speed !== 'undefined') {
    let tripId = flow.get('currentTripId');
    let d = msg.payload;

    let speedKmh = Number(d.speed ?? 0);
    let yawRateDegS = Number(d.gyroZ ?? 0);
    let gyroXDegS = Number(d.gyroX ?? 0);
    let gyroYDegS = Number(d.gyroY ?? 0);
    let latGX = Number(d.accelX ?? 0);
    let lonGY = Number(d.accelY ?? 0);
    let vertGZ = Number(d.accelZ ?? 1.0);

    // Peak G for the summary card, without road noise (vertical shock with little rotation)
    let isRoadPotholeNoise = Math.abs(vertGZ - 1.0) > 0.65 && Math.max(Math.abs(gyroXDegS), Math.abs(gyroYDegS)) < 12.0;
    if (!isRoadPotholeNoise) {
        flow.set('sessionPeakG', Math.max(flow.get('sessionPeakG') || 0, Math.hypot(latGX, lonGY)));
    }

    let topSpeed = Math.max(flow.get('sessionTopSpeed') || 0, speedKmh);
    let count = (flow.get('sessionPoints') || 0) + 1;

    flow.set('sessionTopSpeed', topSpeed);
    flow.set('sessionPoints', count);

    let latVal = (d.lat !== undefined && d.lat !== null && Number.isFinite(Number(d.lat))) ? Number(d.lat) : null;
    let lonVal = (d.lon !== undefined && d.lon !== null && Number.isFinite(Number(d.lon))) ? Number(d.lon) : null;
    let hasValidFix = (String(d.status || '').toUpperCase() === 'A') && latVal !== null && lonVal !== null && (Math.abs(latVal) > 0.001 || Math.abs(lonVal) > 0.001);
    let recLatSql = hasValidFix ? latVal : 'NULL';
    let recLonSql = hasValidFix ? lonVal : 'NULL';
    let recTime = (d.timestamp && String(d.timestamp).trim() !== '-' && !String(d.timestamp).includes('Searching')) ? d.timestamp : (() => { let t = new Date(); return new Date(t.getTime() - t.getTimezoneOffset() * 60000).toISOString().replace('T', ' ').replace('Z', ''); })();

    // An unknown value is stored as NULL, never as 0 or as a made-up number
    let sqlNumber = (v) => (v === undefined || v === null || String(v).trim() === '' || !Number.isFinite(Number(v))) ? 'NULL' : Number(v);
    let recSpeed = msg.speedRecorded !== undefined ? msg.speedRecorded : speedKmh;

    let names = ['session_id', 'timestamp', 'speed', 'temp', 'hum', 'lat', 'lon', 'accelX', 'accelY', 'accelZ', 'gyroX', 'gyroY', 'gyroZ'];
    let values = [`'${tripId}'`, `'${recTime}'`, sqlNumber(recSpeed), sqlNumber(d.temp), sqlNumber(d.hum), recLatSql, recLonSql, latGX, lonGY, vertGZ, gyroXDegS, gyroYDegS, yawRateDegS];

    // Fields of newer firmware, only when they arrive and the table has the column
    let existing = flow.get('pointColumns') || [];
    for (const key of ['lux', 'azMin', 'azMax', 'gxPk', 'gyPk', 'imuN', 'gpsAge', 'csErr']) {
        if (existing.includes(key) && sqlNumber(d[key]) !== 'NULL') {
            names.push(key);
            values.push(sqlNumber(d[key]));
        }
    }

    let sqlMsg = { topic: `INSERT INTO telemetry_points (${names.join(', ')}) VALUES (${values.join(', ')});` };

    return [sqlMsg, null, null, null];
}

return null;

// ============================================================================
// Format Drivers Dropdown
// ============================================================================
let rows = msg.payload || [];
flow.set('driversDatabase', rows);

let list = rows.map(r => r.name);
let current = flow.get('selectedDriver') || "";

if (current && !list.includes(current)) {
    current = "";
    flow.set('selectedDriver', "");
}

if (current) {
    let found = rows.find(r => r.name === current);
    if (found) flow.set('selectedDriverEmail', found.email || "");
} else {
    flow.set('selectedDriverEmail', "");
}

return {
    options: list,
    payload: current
};

// ============================================================================
// Sync Driver Email
// ============================================================================
let driver = msg.payload;
let db = flow.get('driversDatabase') || [];
let found = db.find(d => d.name === driver);
flow.set('selectedDriverEmail', found ? (found.email || "") : "");
return null;

// ============================================================================
// Build Insert Driver
// ============================================================================
let name = (flow.get('driverInputBuffer') || "").trim();
let email = (flow.get('driverEmailBuffer') || "").trim();

// Validation: Both fields required
if (!name || !email) {
    let alertMsg = {
        payload: `
<div class="hud-banner hud-banner-alert">
    <div style="display: flex; align-items: center; gap: 10px;">
        <span class="hud-badge hud-badge-alert">[ALERT]</span>
        <span style="font-size: 12px; font-weight: 600; color: #fde68a;">REQUIRED FIELDS: ENTER BOTH PILOT NAME AND EMAIL</span>
    </div>
    <div style="font-size: 11px; color: #d97706; font-weight: 600;">ACTION BLOCKED</div>
</div>`
    };
    return [null, alertMsg, null];
}

// Clear memory cache so previous entries don't persist
flow.set('driverInputBuffer', '');
flow.set('driverEmailBuffer', '');
flow.set('selectedDriver', name);

// Output 1: SQLite Query (escaped single quotes)
msg.topic = `INSERT OR REPLACE INTO drivers (name, email) VALUES ('${name.replace(/'/g, "''")}', '${email.replace(/'/g, "''")}');`;

// Output 2: Confirmation card on HUD
let statusMsg = {
    payload: `
<div class="hud-banner hud-banner-success">
    <div style="display: flex; align-items: center; gap: 10px;">
        <span class="hud-badge hud-badge-registered">[REGISTERED]</span>
        <span style="font-size: 12px; font-weight: 600; color: #e0f2fe;">PILOT: <strong style="color: #38bdf8;">${name}</strong> &nbsp;|&nbsp; EMAIL: <strong style="color: #38bdf8;">${email}</strong></span>
    </div>
    <div style="font-size: 11px; color: #38bdf8; font-weight: 600;">DATABASE UPDATED</div>
</div>`
};

// Output 3: Clear text input widgets
let clearMsg = { payload: "" };

return [msg, statusMsg, clearMsg];

// ============================================================================
// Format Vehicles Dropdown
// ============================================================================
let rows = msg.payload || [];
let list = rows.map(r => r.name);
let current = flow.get('selectedVehicle') || "";

if (current && !list.includes(current)) {
    current = "";
    flow.set('selectedVehicle', "");
}

return {
    options: list,
    payload: current
};

// ============================================================================
// Format HUD Status
// ============================================================================
let driver = flow.get('selectedDriver') || "Choose Pilot";
let vehicle = flow.get('selectedVehicle') || "Choose Vehicle";

msg.payload = `<div class="hud-setup-readout">` +
    `<span class="hud-setup-label">Active Setup:</span> ` +
    `<span class="hud-setup-driver">${driver}</span> ` +
    `<span class="hud-setup-separator">driving</span> ` +
    `<span class="hud-setup-vehicle">${vehicle}</span>` +
    `</div>`;
return msg;

// ============================================================================
// Catalog Dispatcher
// ============================================================================
let p = (typeof msg.payload === 'object' && msg.payload !== null) ? msg.payload : {};
let action = msg.action || p.action || msg.topic || "";
let make = msg.make || p.make || "";
let serie = msg.serie || p.serie || "";
let vehicle = msg.vehicle || p.vehicle || null;

// 1. GET MODELS FOR A MAKE
if (action === "get_models" && make) {
    let cleanMake = String(make).replace(/'/g, "''");
    let sql = `SELECT DISTINCT serie FROM car_catalog WHERE make = '${cleanMake}' ORDER BY serie;`;
    return [{ topic: sql, _action: "get_models", _make: make }, null, null];
}

// 2. GET TRIMS FOR A MAKE & SERIE
if (action === "get_trims" && make && serie) {
    let cleanMake = String(make).replace(/'/g, "''");
    let cleanSerie = String(serie).replace(/'/g, "''");
    let sql = `SELECT id, model, year_start, year_end, displacement_cc, power_hp, power_rpm, torque_nm, drivetrain, weight_kg, top_speed_kmh, accel_0_100_s, spec_summary FROM car_catalog WHERE make = '${cleanMake}' AND serie = '${cleanSerie}' ORDER BY year_start DESC, power_hp DESC, id DESC;`;
    return [{ topic: sql, _action: "get_trims", _make: make, _serie: serie }, null, null];
}

// 3. ADD VEHICLE TO GARAGE
if (action === "add_vehicle" && vehicle) {
    let v = vehicle;
    let name = String(v.name || "").trim();
    if (!name) {
        let alertMsg = {
            payload: `
<div class="hud-banner hud-banner-alert">
    <div style="display: flex; align-items: center; gap: 10px;">
        <span class="hud-badge hud-badge-alert">[ALERT]</span>
        <span style="font-size: 12px; font-weight: 600; color: #fde68a;">CANNOT ADD VEHICLE WITH EMPTY NAME</span>
    </div>
    <div style="font-size: 11px; color: #d97706; font-weight: 600;">ACTION BLOCKED</div>
</div>`
        };
        return [null, null, alertMsg];
    }

    let catId = v.catalog_id ? Number(v.catalog_id) : "NULL";
    let weight = v.weight_kg ? Number(v.weight_kg) : "NULL";
    let power = v.power_hp ? Number(v.power_hp) : "NULL";
    let drivetrain = v.drivetrain ? `'${String(v.drivetrain).replace(/'/g, "''")}'` : "NULL";
    let spec = v.spec_summary ? `'${String(v.spec_summary).replace(/'/g, "''")}'` : "NULL";

    flow.set('selectedVehicle', name); // Auto-select newly added vehicle!
    if (Number(v.weight_kg) > 0) flow.set('vehicleWeight', Number(v.weight_kg));
    if (Number(v.power_hp) > 0) flow.set('vehiclePower', Number(v.power_hp));
    if (v.drivetrain) flow.set('vehicleDrivetrain', String(v.drivetrain));
    if (v.spec_summary) flow.set('vehicleSpecSummary', String(v.spec_summary));

    let insertSql = {
        topic: `INSERT OR REPLACE INTO vehicles (name, catalog_id, weight_kg, power_hp, drivetrain, spec_summary) VALUES ('${name.replace(/'/g, "''")}', ${catId}, ${weight}, ${power}, ${drivetrain}, ${spec});`
    };

    let bannerMsg = {
        payload: `
<div class="hud-banner hud-banner-standby">
    <div style="display: flex; align-items: center; gap: 10px;">
        <span class="hud-badge hud-badge-completed">[GARAGE]</span>
        <span style="font-size: 12px; font-weight: 600; color: #a7f3d0;">VEHICLE ADDED TO FLEET: <strong style="color: #34d399;">${name}</strong></span>
    </div>
    <div style="font-size: 11px; color: #38bdf8; font-weight: 600;">FLEET UPDATED</div>
</div>`
    };

    return [null, insertSql, bannerMsg];
}

return null;

// ============================================================================
// Catalog Formatter
// ============================================================================
let action = msg._action || "";
let topic = msg.topic || "";

if (action === "get_models" || topic.includes("SELECT DISTINCT serie")) {
    let rows = msg.payload || [];
    let models = rows.map(r => r.serie).filter(Boolean);
    return { payload: { type: "models", models: models } };
}

if (action === "get_trims" || topic.includes("car_catalog WHERE make =")) {
    let rows = msg.payload || [];
    return { payload: { type: "trims", trims: rows } };
}

return null;

// ============================================================================
// Save Crew & Vehicle Mass
// ============================================================================
let p = msg.payload || msg;
let rawPw = Number(p.pilotWeight);
let pw = (p.pilotWeight !== undefined && p.pilotWeight !== null && p.pilotWeight !== '' && Number.isFinite(rawPw) && rawPw >= 0) ? rawPw : 75;
let rawPasw = Number(p.passengerWeight);
let pasw = (p.passengerWeight !== undefined && p.passengerWeight !== null && p.passengerWeight !== '' && Number.isFinite(rawPasw) && rawPasw >= 0) ? rawPasw : 0;
let payloadTotal = pw + pasw;

flow.set('pilotWeight', pw);
flow.set('passengerWeight', pasw);
flow.set('payloadWeight', payloadTotal);

let curbWeight = Number(flow.get('vehicleWeight')) || (Number(p.curbWeight) > 0 ? Number(p.curbWeight) : 1635);
let totalMass = curbWeight + payloadTotal;
flow.set('totalMassKg', totalMass);

return { payload: 'mass' };

// ============================================================================
// Sync Vehicle Specs & Mass
// ============================================================================
let vehName = (typeof msg.payload === 'string') ? msg.payload : (msg.payload && msg.payload.name ? msg.payload.name : "");
if (!vehName) {
    vehName = flow.get('selectedVehicle') || "";
}
flow.set('selectedVehicle', vehName);

if (!vehName) return null;

// Query vehicles table to get curb weight, power, and drivetrain
let cleanName = vehName.replace(/'/g, "''");
let sql = `SELECT weight_kg, power_hp, drivetrain, spec_summary FROM vehicles WHERE name = '${cleanName}' LIMIT 1;`;

return [{ topic: sql, _vehName: vehName }];

// ============================================================================
// Apply Specs to Physics Engine
// ============================================================================
let rows = msg.payload || [];
let curbWeight = 1635;
let powerHp = 204;
let drivetrain = "FWD";
let specSummary = "";

if (rows.length > 0 && rows[0].weight_kg) {
    curbWeight = Number(rows[0].weight_kg);
    powerHp = Number(rows[0].power_hp) || 204;
    drivetrain = rows[0].drivetrain || "FWD";
    specSummary = rows[0].spec_summary || "";
}

flow.set('vehicleWeight', curbWeight);
flow.set('vehiclePower', powerHp);
flow.set('vehicleDrivetrain', drivetrain);
flow.set('vehicleSpecSummary', specSummary);

let storedPw = flow.get('pilotWeight');
let pw = (storedPw !== undefined && storedPw !== null && Number.isFinite(Number(storedPw))) ? Number(storedPw) : 75;
let storedPasw = flow.get('passengerWeight');
let pasw = (storedPasw !== undefined && storedPasw !== null && Number.isFinite(Number(storedPasw))) ? Number(storedPasw) : 0;
let payload = pw + pasw;
flow.set('payloadWeight', payload);
let totalMass = curbWeight + payload;
flow.set('totalMassKg', totalMass);

return [
    { payload: { curbWeight: curbWeight, totalMass: totalMass, powerHp: powerHp } },
    { payload: flow.get('selectedVehicle') }
];

// ============================================================================
// Trigger Debrief Prep (1s Delay)
// ============================================================================
let tripId = msg.payload || msg.tripId;
let driver = msg.driver || flow.get('selectedDriver') || 'Pilot';
let driverEmail = msg.driverEmail || flow.get('selectedDriverEmail') || '';

// Wait 1.0s to allow SQLite async writes to complete
setTimeout(() => {
    node.send({
        payload: tripId,
        tripId: tripId,
        driver: driver,
        driverEmail: driverEmail
    });
}, 1000);
return null;

// ============================================================================
// Format Email, Score & HUD
// ============================================================================
let res = null;
try {
    let out = String(msg.payload || '');
    let marker = '--- RESULT JSON ---';
    let idx = out.indexOf(marker);
    res = JSON.parse(idx !== -1 ? out.substring(idx + marker.length).trim() : out);
} catch (e) {
    node.error('Failed to parse PDF generator output: ' + e.message);
}

let isRecording = Boolean(flow.get('isRecording')); // A new trip keeps its banner

if (!res || !res.success || !res.pdfPath) {
    if (res) node.warn('PDF generator failed: ' + JSON.stringify(res));
    let failedTrip = msg.tripId || (res && res.sessionId) || '';
    let alertMsg = {
        payload: `
<div class="hud-banner hud-banner-alert">
    <div style="display: flex; align-items: center; gap: 10px;">
        <span class="hud-badge hud-badge-alert">[NO REPORT]</span>
        <span style="font-size: 12px; font-weight: 600; color: #fde68a;">THE PDF OF ${failedTrip} COULD NOT BE MADE. NO EMAIL WAS SENT</span>
    </div>
    <div style="font-size: 11px; color: #d97706; font-weight: 600;">THE TRIP IS SAVED IN THE DATABASE</div>
</div>`
    };
    return [null, null, isRecording ? null : alertMsg];
}

let hasScore = !res.isInsufficientData;

// The one score of the trip: the same in the PDF, the email, the dashboard and the database
let sqlMsg = {
    topic: `UPDATE sessions SET efficiency_score = ${hasScore ? Math.round(Number(res.score)) : 'NULL'} WHERE id = '${String(res.sessionId).replace(/'/g, "''")}';`
};

let card = flow.get('lastDebriefCard');
let hudMsg = null;
if (!isRecording && card && card.tripId === res.sessionId) {
    hudMsg = {
        payload: card.html
            .replace('%%SCORE%%', hasScore ? String(res.score) : 'N/A')
            .replace('%%SCORE_COLOR%%', hasScore ? '#34d399' : '#94a3b8')
            .replace('%%STATUS%%', hasScore ? `${res.scoreRange ? res.scoreRange + ' &bull; ' : ''}${res.scoringVersion} PROVISIONAL` : 'NO SCORE: ' + String(res.noScoreReason).toUpperCase())
    };
}

// Always dispatch to admin (email@exemplo.pt) AND the driver's DB/session email (deduplicated)
let recipients = ["email@exemplo.pt"];
let driverEmail = String(res.driverEmail || flow.get('selectedDriverEmail') || "").trim();
if (driverEmail && driverEmail !== 'N/A' && !recipients.includes(driverEmail)) {
    recipients.push(driverEmail);
}
let driverName = res.driverName || flow.get('selectedDriver') || 'Pilot';

node.log('Dispatching PDF Debrief to ' + recipients.join(', ') + ' for session ' + res.sessionId);

let scoreTopic = hasScore ? ' [Score: ' + res.score + '/100]' : ' [NO SCORE]';
let scoreBody = hasScore
    ? res.score + ' / 100 (' + res.tier + ')' + (res.scoreRange ? ', ' + res.scoreRange + ' with the expected measurement errors' : '') + '. Provisional, scoring ' + res.scoringVersion
    : 'none (' + res.noScoreReason + ')';

let emailMsg = {
    to: recipients.join(', '),
    topic: 'Labsis Telemetry - Trip Debrief Report #' + res.sessionId + scoreTopic,
    payload: 'Hello ' + driverName + ',\n\nYour telemetry session has concluded. Attached is your Labsis Telemetry Performance & Dynamics Debrief Report.\n\n• Session ID: ' + res.sessionId + '\n• Score: ' + scoreBody + '\n• Distance Travelled: ' + res.totalDistanceKm + ' km\n• Total Safety Events: ' + (hasScore ? res.incidentsCount : 'not evaluated') + '\n\nPlease review your GPS trajectory and driving dynamics breakdown in the attached PDF document.\n\nDrive safe,\nLabsis Telemetry Engineering Team',
    attachments: [
        {
            filename: 'Session_' + res.sessionId + '_Debrief.pdf',
            path: res.pdfPath
        }
    ]
};

return [emailMsg, sqlMsg, hudMsg];

// ============================================================================
// Telemetry Filter Gateway (5 Hz Speed)
// ============================================================================
let d = msg.payload;
if (!d || typeof d !== 'object') return msg;

// Sem fix a velocidade e desconhecida, o que nao e o mesmo que parado
let hasStatus = d.status !== undefined && d.status !== null && String(d.status).trim() !== '';
let isSpeedUnknown = d.speed === undefined || d.speed === null || String(d.speed).trim() === '' ||
    (hasStatus && String(d.status).toUpperCase() !== 'A');

let rawSpeed = Number(d.speed) || 0;
let now = Date.now();

// Memória de contexto entre pacotes de 5 Hz
let lastValidSpeed = context.get('lastValidSpeed') || 0;
let zeroStartTime = context.get('zeroStartTime') || 0;
let spikeCount = context.get('spikeCount') || 0;

// 1. FILTRO DE SALTOS GPS (GPS Doppler Spike Clamp)
// Quando o GPS perde satélites dentro de casa/túneis, ocorrem saltos irreais de velocidade sem aceleração IMU
let accelY = Number(d.accelY) || 0;
let speedDelta = rawSpeed - lastValidSpeed;
let isGlitch = false;

if (lastValidSpeed > 0) {
    isGlitch = (speedDelta > 15.0 && Math.abs(accelY) < 1.0);
} else {
    isGlitch = (rawSpeed > 25.0 && Math.abs(accelY) < 0.3);
}

if (isGlitch) {
    spikeCount++;
    if (spikeCount < 5) {
        // Rejeita o salto espúrio e segura a velocidade física plausível
        rawSpeed = lastValidSpeed;
    } else {
        spikeCount = 0;
    }
} else {
    spikeCount = 0;
}
context.set('spikeCount', spikeCount);

let filteredSpeed = rawSpeed;

// 2. GATEWAY DE PARAGEM (300 ms - suporta apenas 1 pacote perdido a 5 Hz)
if (rawSpeed <= 0.5) {
    if (lastValidSpeed > 2.0) {
        if (zeroStartTime === 0) {
            zeroStartTime = now;
        }
        let elapsedMs = now - zeroStartTime;
        // Tolera apenas 1 pacote perdido (~200 ms). Ao 2º pacote (~400 ms), corta logo para zero
        if (elapsedMs < 300) {
            filteredSpeed = lastValidSpeed;
        } else {
            // Paragem real confirmada
            filteredSpeed = 0;
            lastValidSpeed = 0;
        }
    } else {
        filteredSpeed = 0;
    }
} else {
    // Velocidade positiva normal: faz reset do timer de paragem
    zeroStartTime = 0;
    lastValidSpeed = rawSpeed;
    filteredSpeed = rawSpeed;
}

context.set('lastValidSpeed', lastValidSpeed);
context.set('zeroStartTime', zeroStartTime);

// Para a base de dados: com todas as casas decimais, e vazia quando e desconhecida.
// Depois de um tunel continua desconhecida enquanto o filtro acima rejeitar o valor.
let isWaiting = isSpeedUnknown || (Boolean(context.get('isWaiting')) && isGlitch && spikeCount > 0);
context.set('isWaiting', isWaiting);
msg.speedRecorded = isWaiting ? null : Number(filteredSpeed.toFixed(3));

// Sobrescreve payload.speed com o valor filtrado
msg.payload.speed = Number(filteredSpeed.toFixed(1));

return msg;

// ============================================================================
// Parse & Transform Ingress (GPS & Accel)
// ============================================================================
// 1. Parse JSON string if coming directly from MQTT In
if (typeof msg.payload === "string") {
    try {
        msg.payload = JSON.parse(msg.payload);
    } catch (e) {
        node.error("Invalid JSON: " + e.message, msg);
        return null;
    }
}

// Helper: Transforma e valida coordenadas NMEA (ddmm.mmmmm) em Graus Decimais (WGS84)
function parseAndValidateCoord(val, hemi, maxBound) {
    if (val === undefined || val === null || val === "-" || val === "" || val === "0.0" || val === 0) return null;
    let num = Number(val);
    if (isNaN(num) || !isFinite(num) || num === 0) return null;

    // Se estiver no formato NMEA ddmm.mmmmm (ex: 4110.56968):
    if (Math.abs(num) > 180.0 || (typeof val === 'string' && val.indexOf('.') === 4)) {
        let degrees = Math.floor(Math.abs(num) / 100);
        let minutes = Math.abs(num) - (degrees * 100);
        num = degrees + (minutes / 60.0);
    }
    if (hemi === "S" || hemi === "W" || Number(val) < 0) {
        num = -Math.abs(num);
    }
    if (Math.abs(num) > maxBound) return null;
    return Number(num.toFixed(7));
}

if (msg.payload && typeof msg.payload === "object") {
    //Passar de MG para G
    if (msg.payload.accelX !== undefined && msg.payload.accelX !== null) {
    msg.payload.accelX = Number(msg.payload.accelX) / 1000.0;
    }
    if (msg.payload.accelY !== undefined && msg.payload.accelY !== null) {
    msg.payload.accelY = Number(msg.payload.accelY) / 1000.0;
    }
    if (msg.payload.accelZ !== undefined && msg.payload.accelZ !== null) {
    msg.payload.accelZ = Number(msg.payload.accelZ) / 1000.0;
    }
    // Picos verticais do firmware 12, tambem em mg
    for (const key of ['azMin', 'azMax']) {
        if (msg.payload[key] !== undefined && msg.payload[key] !== null && msg.payload[key] !== '') {
            msg.payload[key] = Number(msg.payload[key]) / 1000.0;
        }
    }

    // 3. Transpor coordenadas NMEA para Graus Decimais limpos
    if (String(msg.payload.status || '').toUpperCase() === 'A') {
        msg.payload.lat = parseAndValidateCoord(msg.payload.lat, msg.payload.ns, 90);
        msg.payload.lon = parseAndValidateCoord(msg.payload.lon, msg.payload.ew, 180);
    } else {
        msg.payload.lat = null;
        msg.payload.lon = null;
    }

    // 4. Sanitizar timestamp
    let ts = String(msg.payload.timestamp || '').trim();
    if (!ts || ts === '-' || ts.includes('Searching')) {
        // Hora local, como a do GPS. Em UTC haveria uma hora de diferenca no verao
        msg.payload.timestamp = (() => { let t = new Date(); return new Date(t.getTime() - t.getTimezoneOffset() * 60000).toISOString().replace('T', ' ').replace('Z', ''); })();
    }
}

return msg;

// ============================================================================
// Smooth Slide (30 FPS Optimized)
// ============================================================================
// ============================================================================
// CONFIGURAÇÃO DOS EIXOS
// ============================================================================
const FORWARD_AXIS = 'Y'; 
const FORWARD_SIGN = 1;   
const YAW_SIGN = -1;      

const DT_30HZ = 1.0 / 30.0; // 33.3 ms (30 FPS - ideal para Leaflet/Worldmap)
const G_TO_MS2 = 9.80665;

function parseAndValidateCoord(val, hemi, maxBound) {
    if (val === undefined || val === null || val === "-" || val === "") return NaN;
    let num = Number(val);
    if (isNaN(num) || !isFinite(num)) return NaN;

    if (Math.abs(num) > 180.0 || (typeof val === 'string' && val.indexOf('.') === 4)) {
        let degrees = Math.floor(Math.abs(num) / 100);
        let minutes = Math.abs(num) - (degrees * 100);
        num = degrees + (minutes / 60.0);
    }
    if (hemi === "S" || hemi === "W" || Number(val) < 0) {
        num = -Math.abs(num);
    }
    if (Math.abs(num) > maxBound) return NaN;
    return num;
}

function angleDiff(target, current) {
    return ((target - current + 540.0) % 360.0) - 180.0;
}

let current = msg.payload;
if (typeof current === 'string') {
    try { current = JSON.parse(current); } catch (e) { return null; }
}
if (!current || typeof current !== 'object') return null;

let lat = parseAndValidateCoord(current.lat, current.ns, 90);
let lon = parseAndValidateCoord(current.lon, current.ew, 180);
if (isNaN(lat) || isNaN(lon) || (lat === 0 && lon === 0)) return null;

let state = context.get("fusionState") || {
    initialized: false,
    estLat: lat,
    estLon: lon,
    errLat: 0.0,
    errLon: 0.0,
    velMs: 0.0,
    lastGpsVelMs: 0.0,
    headingDeg: 0.0,
    accelForwardG: 0.0,
    accelBiasG: 0.0,
    gyroYawDegS: 0.0,
    lastPacketTime: Date.now(),
    baseMsg: null
};

state.baseMsg = msg;

// 1. Leituras IMU com amortecimento de solavancos
let rawAccelLon = (FORWARD_AXIS === 'Y') ? Number(current.accelY || 0) : Number(current.accelX || 0);
state.accelForwardG = Math.max(-1.5, Math.min(1.5, (isNaN(rawAccelLon) ? 0.0 : rawAccelLon) * FORWARD_SIGN));

let rawGyroZ = Number(current.gyroZ || 0);
state.gyroYawDegS = (isNaN(rawGyroZ) ? 0.0 : rawGyroZ) * YAW_SIGN;

let gpsSpeedKmh = Number(current.speed || 0);
let gpsVelMs = (isNaN(gpsSpeedKmh) || gpsSpeedKmh < 0.5) ? 0.0 : (gpsSpeedKmh / 3.6);

let now = Date.now();
let dtGps = Math.min(Math.max((now - state.lastPacketTime) / 1000.0, 0.05), 1.0);
state.lastPacketTime = now;

if (!state.initialized) {
    state.estLat = lat;
    state.estLon = lon;
    state.velMs = gpsVelMs;
    state.lastGpsVelMs = gpsVelMs;
    state.headingDeg = Number(current.course || 0);
    state.initialized = true;
} else {
    // 2. Rumo: Usa course do GPS se velocidade > 1 m/s (~3.6 km/h)
    if (current.course && current.course !== "" && gpsVelMs > 1.0) {
        let gpsCourse = Number(current.course);
        if (!isNaN(gpsCourse)) {
            let diff = angleDiff(gpsCourse, state.headingDeg);
            state.headingDeg = (state.headingDeg + 0.4 * diff + 360.0) % 360.0;
        }
    }

    // 3. Estimação de Bias / Inclinação com taxa de convergência estável
    let gpsAccelMs2 = (gpsVelMs - state.lastGpsVelMs) / dtGps;
    let imuAccelMs2 = state.accelForwardG * G_TO_MS2;
    let instantBiasG = (imuAccelMs2 - gpsAccelMs2) / G_TO_MS2;
    state.accelBiasG = 0.90 * state.accelBiasG + 0.10 * instantBiasG;
    state.lastGpsVelMs = gpsVelMs;

    // 4. Velocidade: Âncora no GPS Doppler
    if (gpsVelMs < 0.3) {
        state.velMs = 0.0;
    } else {
        state.velMs = 0.85 * gpsVelMs + 0.15 * state.velMs;
    }

    // 5. Erro residual com amortecimento suave
    state.errLat = lat - state.estLat;
    state.errLon = lon - state.estLon;

    if (Math.abs(state.errLat) > 0.0003 || Math.abs(state.errLon) > 0.0003) {
        state.estLat = lat;
        state.estLon = lon;
        state.errLat = 0.0;
        state.errLon = 0.0;
    }
}

context.set("fusionState", state);

// 6. Timer 30 Hz (33 ms)
let timer = context.get("loop30Hz");
if (!timer) {
    timer = setInterval(function() {
        let st = context.get("fusionState");
        if (!st || !st.initialized || !st.baseMsg) return;
        if (Date.now() - st.lastPacketTime > 1500) return;

        // Se o veículo estiver parado, trava a velocidade e dissipa o erro sem translação (evita drift fantasma)
        if (st.velMs < 0.25) {
            st.velMs = 0.0;
            let stepErrLat = st.errLat * 0.15;
            let stepErrLon = st.errLon * 0.15;
            st.estLat += stepErrLat;
            st.estLon += stepErrLon;
            st.errLat -= stepErrLat;
            st.errLon -= stepErrLon;
        } else {
            // Em movimento: Dead Reckoning inercial
            let netAccelG = Math.max(-0.8, Math.min(0.8, st.accelForwardG - st.accelBiasG));
            let netAccelMs2 = netAccelG * G_TO_MS2;
            st.velMs = Math.max(0.0, st.velMs + netAccelMs2 * DT_30HZ);

            if (st.velMs > 0.8) {
                st.headingDeg = (st.headingDeg + st.gyroYawDegS * DT_30HZ + 360.0) % 360.0;
            }

            let headingRad = st.headingDeg * (Math.PI / 180.0);
            let dNorthMeters = st.velMs * Math.cos(headingRad) * DT_30HZ;
            let dEastMeters  = st.velMs * Math.sin(headingRad) * DT_30HZ;

            let dLat = dNorthMeters / 111320.0;
            let cosLat = Math.cos(st.estLat * (Math.PI / 180.0));
            let dLon = (cosLat > 0.0001) ? (dEastMeters / (111320.0 * cosLat)) : 0.0;

            let stepErrLat = st.errLat * 0.12;
            let stepErrLon = st.errLon * 0.12;

            st.estLat += dLat + stepErrLat;
            st.estLon += dLon + stepErrLon;
            st.errLat -= stepErrLat;
            st.errLon -= stepErrLon;
        }

        context.set("fusionState", st);

        if (!context.get("polygonCleared")) {
            node.send({ payload: { name: "Carro", deleted: true } });
            context.set("polygonCleared", true);
        }

        let outMsg = RED.util.cloneMessage(st.baseMsg);
        outMsg.payload.name = outMsg.payload.name || "Carro";
        outMsg.payload.icon = "car";
        outMsg.payload.iconColor = "#251f20b4";
        outMsg.payload.lat = Number(st.estLat.toFixed(7));
        outMsg.payload.lon = Number(st.estLon.toFixed(7));
        delete outMsg.payload.speed;
        outMsg.payload.speed_kmh = (st.velMs * 3.6).toFixed(1) + " km/h";
        outMsg.payload.bearing = Number(st.headingDeg.toFixed(1));

        node.send(outMsg);
    }, 33);

    context.set("loop30Hz", timer);
}

return null;

// ============================================================================
// Add New Columns
// ============================================================================
// Adds the columns of newer firmware to telemetry_points, one per round, and remembers which exist.
// CREATE TABLE IF NOT EXISTS never changes a table that is already there. Existing rows are not touched.
// The recorder only writes to columns in this list, so a failure here can never stop a recording.
const WANTED = {
    lux: 'REAL', azMin: 'REAL', azMax: 'REAL', gxPk: 'REAL', gyPk: 'REAL',
    imuN: 'INTEGER', gpsAge: 'INTEGER', csErr: 'INTEGER'
};

if (msg._columns !== 'list') {
    return { topic: 'PRAGMA table_info(telemetry_points);', _columns: 'list', _tried: msg._tried };
}

let names = (Array.isArray(msg.payload) ? msg.payload : []).map(row => row.name);
flow.set('pointColumns', names);
let missing = names.length > 0 ? Object.keys(WANTED).find(name => !names.includes(name)) : undefined;

if (!missing) {
    node.status({ fill: 'green', shape: 'dot', text: names.length + ' columns' });
    return null;
}
if (missing === msg._tried) {
    node.warn('Column ' + missing + ' could not be added to telemetry_points. Its values are not recorded.');
    return null;
}
return { topic: `ALTER TABLE telemetry_points ADD COLUMN ${missing} ${WANTED[missing]};`, _columns: 'altered', _tried: missing };

// ============================================================================
// Request Car Limits (0.8s Debounce)
// ============================================================================
// Asks the debrief script for the limits of the selected car, 0.8 s after the last change.
let waiting = context.get('waiting');
if (waiting) clearTimeout(waiting);

context.set('waiting', setTimeout(() => {
    let vehicle = flow.get('selectedVehicle') || '';
    if (!vehicle) return;
    let request = {
        vehicle: vehicle,
        pilotWeightKg: flow.get('pilotWeight') ?? 75,
        passengerWeightKg: flow.get('passengerWeight') ?? 0
    };
    // Base64, so that no character of a car name can reach the command line
    node.send({ payload: Buffer.from(JSON.stringify(request), 'utf8').toString('base64') });
}, 800));
return null;

// ============================================================================
// Store Car Limits
// ============================================================================
// Without limits, the live card falls back to its fixed values.
let limits = null;
try {
    let out = String(msg.payload || '');
    let marker = '--- RESULT JSON ---';
    limits = JSON.parse(out.substring(out.indexOf(marker) + marker.length).trim());
} catch (e) {
    node.warn('The limits of the car could not be calculated. The live warnings use fixed values.');
}

let isUsable = limits && limits.success && [limits.latLimit, limits.accelLimit, limits.brakeLimit].every(v => Number(v) > 0);
if (isUsable && limits.vehicle !== flow.get('selectedVehicle')) return null; // Another car was chosen meanwhile

flow.set('carLimits', isUsable ? limits : null);
node.status(isUsable
    ? { fill: 'green', shape: 'dot', text: `lat ${limits.latLimit} | accel ${limits.accelLimit} | brake ${limits.brakeLimit} G` }
    : { fill: 'yellow', shape: 'ring', text: 'fixed values' });
return null;
