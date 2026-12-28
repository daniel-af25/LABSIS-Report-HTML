/**
 * Adds a corrected trip CSV to the database as a new trip. The recorded trips are only read.
 *
 *   node import_corrected_trip.js <corrected.csv> <new trip id> <recorded trip id> [<second recorded trip id>]
 *
 * Driver and car come from the first recorded trip, and the temperature from the rows with the same time.
 */
const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');

const ID_PATTERN = /^[A-Za-z0-9_-]+$/;
/** Columns that only newer databases have. */
const EXTRA_COLUMNS = { lux: 'REAL', gpsEst: 'INTEGER', boardMoving: 'INTEGER' };

function readCsv(file) {
    const [head, ...lines] = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '').trim().split(/\r?\n/);
    const names = head.split(',');
    return lines.map((line, i) => {
        // The car name may contain a comma, inside quotes
        const cells = line.match(/("([^"]|"")*"|[^,]*)(,|$)/g).map(c => c.replace(/,$/, '').replace(/^"|"$/g, ''));
        if (cells.length > names.length) cells.length = names.length;
        if (cells.length !== names.length) throw new Error(`Row ${i + 2} has ${cells.length} cells instead of ${names.length}.`);
        return Object.fromEntries(names.map((name, k) => [name, cells[k]]));
    });
}

/** An empty cell is unknown, never 0. */
const number = text => (text === undefined || text === '' || !Number.isFinite(Number(text)) ? null : Number(text));

function importTrip(csvFile, newId, recordedIds) {
    if (![newId, ...recordedIds].every(id => ID_PATTERN.test(id))) throw new Error('A trip id has invalid characters.');
    const rows = readCsv(csvFile);
    if (rows.length === 0) throw new Error('The CSV has no rows.');

    const db = new DatabaseSync(process.env.LABSIS_DB_PATH || path.join(__dirname, 'labsis_telemetry.db'));
    try {
        const recorded = recordedIds.map(id => {
            const session = db.prepare('SELECT * FROM sessions WHERE id = ?').get(id);
            if (!session) throw new Error(`The recorded trip ${id} is not in the database.`);
            return session;
        });
        if (db.prepare('SELECT 1 FROM sessions WHERE id = ?').get(newId)) {
            throw new Error(`The trip ${newId} already exists. Choose another id.`);
        }

        const temperatures = new Map();
        for (const id of recordedIds) {
            for (const p of db.prepare('SELECT timestamp, temp FROM telemetry_points WHERE session_id = ? ORDER BY id').all(id)) {
                if (p.temp !== null) temperatures.set(p.timestamp, p.temp);
            }
        }

        db.exec('BEGIN');
        const existing = new Set(db.prepare('PRAGMA table_info(telemetry_points)').all().map(c => c.name));
        for (const [name, type] of Object.entries(EXTRA_COLUMNS)) {
            if (!existing.has(name)) db.exec(`ALTER TABLE telemetry_points ADD COLUMN ${name} ${type}`);
        }

        const first = rows[0];
        const last = rows[rows.length - 1];
        const values = rows.map(r => number(r.speed_kmh)).filter(v => v !== null);
        const peakG = rows.filter(r => r.board_moving !== '1').reduce((max, r) => Math.max(max, Math.hypot(number(r.accel_x_raw_g) ?? 0, number(r.accel_y_raw_g) ?? 0)), 0);
        const session = {
            ...recorded[0],
            id: newId,
            start_time: first.timestamp.slice(0, 19),
            end_time: last.timestamp.slice(0, 19),
            top_speed: Math.round(values.reduce((a, b) => Math.max(a, b), 0) * 10) / 10,
            peak_g: Math.round(peakG * 100) / 100,
            points_count: rows.length,
            duration_sec: Math.round((Number(last.timestamp_ms) - Number(first.timestamp_ms)) / 1000),
            efficiency_score: null,
            gross_mass_kg: number(first.gross_mass_kg),
            payload_kg: number(first.payload_kg),
            curb_weight_kg: number(first.curb_weight_kg),
            pilot_weight_kg: number(first.pilot_weight_kg),
            passenger_weight_kg: number(first.passenger_weight_kg)
        };
        const names = Object.keys(session);
        db.prepare(`INSERT INTO sessions (${names.join(', ')}) VALUES (${names.map(() => '?').join(', ')})`).run(...Object.values(session));

        const insert = db.prepare(`INSERT INTO telemetry_points
            (session_id, timestamp, speed, temp, lat, lon, accelX, accelY, accelZ, gyroX, gyroY, gyroZ, lux, gpsEst, boardMoving)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
        let temp = null;
        for (const r of rows) {
            temp = temperatures.get(r.timestamp) ?? temp;
            insert.run(newId, r.timestamp, number(r.speed_kmh), temp, number(r.lat), number(r.lon),
                number(r.accel_x_raw_g), number(r.accel_y_raw_g), number(r.accel_z_raw_g),
                number(r.gyro_x_dps), number(r.gyro_y_dps), number(r.gyro_z_dps), number(r.lux), number(r.gps_estimated), number(r.board_moving));
        }
        db.exec('COMMIT');
        return rows.length;
    } catch (err) {
        if (db.isTransaction) db.exec('ROLLBACK');
        throw err;
    } finally {
        db.close();
    }
}

const [csvFile, newId, ...recordedIds] = process.argv.slice(2);
if (!csvFile || !newId || recordedIds.length === 0) {
    console.error('Usage: node import_corrected_trip.js <corrected.csv> <new trip id> <recorded trip id> [<second recorded trip id>]');
    process.exitCode = 1;
} else {
    try {
        console.log(`[IMPORT] ${newId}: ${importTrip(csvFile, newId, recordedIds)} rows added. Now run generate_trip_debrief.js ${newId}`);
    } catch (err) {
        console.error(`[IMPORT ERROR] Nothing was changed: ${err.message}`);
        process.exitCode = 1;
    }
}
