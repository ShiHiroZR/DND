/**
 * D&D AI Dungeon Master — Express Server (Fase 3)
 *
 * REST API untuk diakses oleh frontend React.
 */

require("dotenv").config();

const express = require("express");
const cors = require("cors");
const db = require("./database");
const { initAI } = require("./ai_client");
const { CLASS_CONFIG, rollAbilityScore, processAction, getModifier } = require("./game_master");

const app = express();
const PORT = process.env.PORT || 3001;

// Middleware
app.use(cors());
app.use(express.json());

// Startup Initialization
async function bootstrap() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    console.error("Error: GEMINI_API_KEY is missing in backend/.env!");
    process.exit(1);
  }

  try {
    initAI(apiKey);
    await db.initDB();
    console.log("✓ AI Client and Database initialized successfully.");
  } catch (err) {
    console.error("Initialization Failed:", err.message);
    process.exit(1);
  }
}

// ── REST API Endpoints ──────────────────────────────────────────────────

/**
 * GET /api/characters
 * Mengambil seluruh karakter tersimpan (ringkasan untuk save slots).
 */
app.get("/api/characters", async (req, res) => {
  try {
    const list = await db.listCharacters();
    res.json(list);
  } catch (err) {
    console.error("GET /api/characters error:", err.message);
    res.status(500).json({ error: "Gagal mengambil daftar karakter." });
  }
});

/**
 * POST /api/characters
 * Membuat karakter baru.
 * Menerima JSON body: { name, class, stats? }
 */
app.post("/api/characters", async (req, res) => {
  const { name, class: className, stats } = req.body;

  if (!name || !name.trim()) {
    return res.status(400).json({ error: "Nama karakter harus diisi." });
  }

  const config = CLASS_CONFIG[className];
  if (!config) {
    return res.status(400).json({ error: `Kelas tidak valid. Pilih salah satu dari: ${Object.keys(CLASS_CONFIG).join(", ")}` });
  }

  try {
    // Generate stats jika tidak disuplai
    const finalStats = stats || {
      str: rollAbilityScore(),
      dex: rollAbilityScore(),
      con: rollAbilityScore(),
      int: rollAbilityScore(),
      wis: rollAbilityScore(),
      cha: rollAbilityScore(),
    };

    // Hitung HP Max berdasarkan CON modifier
    const conMod = getModifier(finalStats.con);
    const hpMax = config.hitDie + conMod;

    const characterData = {
      name: name.trim(),
      class: className,
      level: 1,
      stats: finalStats,
      hp: { current: hpMax, max: hpMax },
      inventory: [...config.inventory],
    };

    // Simpan karakter ke DB
    const characterId = await db.createCharacter(characterData);

    // Tulis Scene pembuka awal
    const openingScene = `${characterData.name} berdiri di persimpangan jalan di tepi hutan gelap. Dari arah utara terdengar suara raungan jauh, sementara jalan ke timur mengarah ke desa kecil yang lampunya berkedip samar di kejauhan. Apa yang ingin Anda lakukan?`;
    const initialState = {
      current_scene: openingScene,
      history_summary: `${characterData.name} memulai petualangannya di tepi hutan gelap.`,
    };

    await db.saveGameState(characterId, initialState);

    // Return character info lengkap beserta ID
    res.status(201).json({
      id: characterId,
      character: characterData,
      current_scene: openingScene,
      history_summary: initialState.history_summary,
    });
  } catch (err) {
    console.error("POST /api/characters error:", err.message);
    res.status(500).json({ error: "Gagal membuat karakter baru." });
  }
});

/**
 * GET /api/characters/:id
 * Mengambil data detail satu karakter beserta sesi game terakhir.
 */
app.get("/api/characters/:id", async (req, res) => {
  const charId = parseInt(req.params.id, 10);
  if (isNaN(charId)) {
    return res.status(400).json({ error: "ID karakter tidak valid." });
  }

  try {
    const character = await db.getCharacter(charId);
    if (!character) {
      return res.status(404).json({ error: "Karakter tidak ditemukan." });
    }

    const session = await db.loadGameState(charId);
    res.json({
      character,
      current_scene: session ? session.current_scene : `${character.name} melanjutkan petualangannya.`,
      history_summary: session ? session.history_summary : "",
    });
  } catch (err) {
    console.error("GET /api/characters/:id error:", err.message);
    res.status(500).json({ error: "Gagal mengambil data karakter." });
  }
});

/**
 * POST /api/characters/:id/action
 * Mengirim aksi player, memproses di engine, memanggil AI DM, dan mengembalikan narasi baru.
 * Menerima JSON body: { action }
 */
app.post("/api/characters/:id/action", async (req, res) => {
  const charId = parseInt(req.params.id, 10);
  const { action } = req.body;

  if (isNaN(charId)) {
    return res.status(400).json({ error: "ID karakter tidak valid." });
  }
  if (!action || !action.trim()) {
    return res.status(400).json({ error: "Aksi tidak boleh kosong." });
  }

  try {
    const result = await processAction(charId, action.trim());

    if (result.error) {
      // Teruskan error dari AI DM sebagai 502 Bad Gateway
      return res.status(502).json({
        error: `AI Dungeon Master error: ${result.error}`,
        raw: result.raw,
      });
    }

    res.json(result);
  } catch (err) {
    console.error(`POST /api/characters/${charId}/action error:`, err.stack);
    res.status(500).json({ error: err.message || "Gagal memproses aksi petualangan." });
  }
});

// Start listening
bootstrap().then(() => {
  app.listen(PORT, () => {
    console.log(`=======================================================`);
    console.log(`⚔️  AI Dungeon Master Backend running on http://localhost:${PORT}`);
    console.log(`=======================================================`);
  });
});
