/**
 * Database Layer — Fase 2
 *
 * Satu-satunya file yang tahu detail MySQL. Modul lain (game loop,
 * ai_caller) tidak boleh menulis SQL langsung — selalu lewat fungsi
 * di file ini.
 *
 * Menggunakan mysql2 promise API. Kredensial dari .env via dotenv.
 */

const mysql = require("mysql2/promise");

let pool = null;

// ── Koneksi ─────────────────────────────────────────────────────────────

/**
 * Inisialisasi database: buat database jika belum ada, buat tabel,
 * dan siapkan connection pool.
 */
async function initDB() {
  // 1. Koneksi tanpa database dulu, untuk CREATE DATABASE
  const tempConn = await mysql.createConnection({
    host: process.env.DB_HOST || "localhost",
    port: parseInt(process.env.DB_PORT || "3306", 10),
    user: process.env.DB_USER || "root",
    password: process.env.DB_PASSWORD || "",
  });

  const dbName = process.env.DB_NAME || "ai_dm";
  await tempConn.execute(`CREATE DATABASE IF NOT EXISTS \`${dbName}\``);
  await tempConn.end();

  // 2. Buat pool dengan database yang sudah ada
  pool = mysql.createPool({
    host: process.env.DB_HOST || "localhost",
    port: parseInt(process.env.DB_PORT || "3306", 10),
    user: process.env.DB_USER || "root",
    password: process.env.DB_PASSWORD || "",
    database: dbName,
    waitForConnections: true,
    connectionLimit: 5,
  });

  // 3. Buat tabel jika belum ada
  await pool.execute(`
    CREATE TABLE IF NOT EXISTS characters (
      id INT PRIMARY KEY AUTO_INCREMENT,
      name VARCHAR(100) NOT NULL,
      class VARCHAR(50) NOT NULL,
      level INT NOT NULL DEFAULT 1,
      str INT, dex INT, con INT,
      intel INT, wis INT, cha INT,
      hp_current INT NOT NULL,
      hp_max INT NOT NULL,
      inventory JSON,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    )
  `);

  await pool.execute(`
    CREATE TABLE IF NOT EXISTS game_sessions (
      id INT PRIMARY KEY AUTO_INCREMENT,
      character_id INT NOT NULL UNIQUE,
      current_scene TEXT,
      history_summary TEXT,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      FOREIGN KEY (character_id) REFERENCES characters(id)
    )
  `);
}

// ── Character CRUD ──────────────────────────────────────────────────────

/**
 * Simpan karakter baru ke database.
 * @param {object} data - Object sesuai skema character inti.
 * @returns {Promise<number>} ID karakter yang baru dibuat.
 */
async function createCharacter(data) {
  const [result] = await pool.execute(
    `INSERT INTO characters (name, class, level, str, dex, con, intel, wis, cha, hp_current, hp_max, inventory)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      data.name,
      data.class,
      data.level || 1,
      data.stats.str,
      data.stats.dex,
      data.stats.con,
      data.stats.int,
      data.stats.wis,
      data.stats.cha,
      data.hp.current,
      data.hp.max,
      JSON.stringify(data.inventory || []),
    ]
  );
  return result.insertId;
}

/**
 * Ambil satu karakter berdasarkan ID.
 * Mengembalikan object sesuai skema character inti, atau null jika tidak ditemukan.
 * @param {number} id
 * @returns {Promise<object|null>}
 */
async function getCharacter(id) {
  const [rows] = await pool.execute(
    `SELECT * FROM characters WHERE id = ?`,
    [id]
  );
  if (rows.length === 0) return null;
  return rowToCharacter(rows[0]);
}

/**
 * List semua karakter (ringkasan untuk menu pilih).
 * @returns {Promise<Array<{id, name, class, level, hp_current, hp_max}>>}
 */
async function listCharacters() {
  const [rows] = await pool.execute(
    `SELECT id, name, class, level, hp_current, hp_max FROM characters ORDER BY updated_at DESC`
  );
  return rows;
}

/**
 * Update state karakter setelah state_changes dari AI diterapkan.
 * Menerima format yang sama dengan state_changes: hp_change, add_items, remove_items.
 *
 * @param {number} id - Character ID.
 * @param {object} changes - Object state_changes dari AI.
 */
async function updateCharacterState(id, changes) {
  if (!changes) return;

  // Ambil data karakter saat ini untuk kalkulasi
  const [rows] = await pool.execute(
    `SELECT hp_current, hp_max, inventory FROM characters WHERE id = ?`,
    [id]
  );
  if (rows.length === 0) return;

  const row = rows[0];
  let hpCurrent = row.hp_current;
  const hpMax = row.hp_max;
  let inventory = typeof row.inventory === "string"
    ? JSON.parse(row.inventory)
    : (row.inventory || []);

  let needsUpdate = false;

  // HP change
  if (typeof changes.hp_change === "number" && changes.hp_change !== 0) {
    hpCurrent = Math.max(0, Math.min(hpMax, hpCurrent + changes.hp_change));
    needsUpdate = true;
  }

  // Add items
  if (Array.isArray(changes.add_items) && changes.add_items.length > 0) {
    changes.add_items.forEach((item) => inventory.push(item));
    needsUpdate = true;
  }

  // Remove items
  if (Array.isArray(changes.remove_items) && changes.remove_items.length > 0) {
    changes.remove_items.forEach((item) => {
      const idx = inventory.findIndex(
        (i) => i.toLowerCase() === item.toLowerCase()
      );
      if (idx !== -1) inventory.splice(idx, 1);
    });
    needsUpdate = true;
  }

  if (needsUpdate) {
    await pool.execute(
      `UPDATE characters SET hp_current = ?, inventory = ? WHERE id = ?`,
      [hpCurrent, JSON.stringify(inventory), id]
    );
  }
}

// ── Game Session ─────────────────────────────────────────────────────────

/**
 * Simpan game state (scene, history) untuk karakter. Upsert pattern.
 * @param {number} characterId
 * @param {object} state - Object berisi current_scene dan history_summary.
 */
async function saveGameState(characterId, state) {
  await pool.execute(
    `INSERT INTO game_sessions (character_id, current_scene, history_summary)
     VALUES (?, ?, ?)
     ON DUPLICATE KEY UPDATE
       current_scene = VALUES(current_scene),
       history_summary = VALUES(history_summary)`,
    [
      characterId,
      state.current_scene || "",
      state.history_summary || "",
    ]
  );
}

/**
 * Ambil game state terakhir untuk karakter.
 * @param {number} characterId
 * @returns {Promise<{current_scene: string, history_summary: string}|null>}
 */
async function loadGameState(characterId) {
  const [rows] = await pool.execute(
    `SELECT current_scene, history_summary FROM game_sessions WHERE character_id = ?`,
    [characterId]
  );
  if (rows.length === 0) return null;
  return {
    current_scene: rows[0].current_scene,
    history_summary: rows[0].history_summary,
  };
}

// ── Cleanup ──────────────────────────────────────────────────────────────

/**
 * Tutup connection pool. Panggil saat program keluar.
 */
async function closeDB() {
  if (pool) {
    await pool.end();
    pool = null;
  }
}

// ── Internal Helpers ─────────────────────────────────────────────────────

/**
 * Konversi row MySQL ke object character sesuai skema inti.
 */
function rowToCharacter(row) {
  return {
    id: row.id,
    name: row.name,
    class: row.class,
    level: row.level,
    stats: {
      str: row.str,
      dex: row.dex,
      con: row.con,
      int: row.intel,
      wis: row.wis,
      cha: row.cha,
    },
    hp: {
      current: row.hp_current,
      max: row.hp_max,
    },
    inventory: typeof row.inventory === "string"
      ? JSON.parse(row.inventory)
      : (row.inventory || []),
  };
}

// ── Ekspos fungsi untuk testing internal (pool getter) ───────────────────

function getPool() {
  return pool;
}

module.exports = {
  initDB,
  createCharacter,
  getCharacter,
  listCharacters,
  updateCharacterState,
  saveGameState,
  loadGameState,
  closeDB,
  getPool,
};
