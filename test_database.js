/**
 * Test Database Layer — Fase 2
 *
 * Menguji semua fungsi CRUD di database.js.
 * Pastikan Laragon MySQL sedang berjalan sebelum menjalankan test ini.
 *
 * Jalankan: node test_database.js
 */

require("dotenv").config();

const {
  initDB,
  createCharacter,
  getCharacter,
  listCharacters,
  updateCharacterState,
  saveGameState,
  loadGameState,
  closeDB,
  getPool,
} = require("./database");

let testCharId = null;

async function run() {
  console.log("=== TEST DATABASE LAYER ===\n");

  // 1. Koneksi + buat tabel
  console.log("1. initDB (koneksi + buat database/tabel)...");
  try {
    await initDB();
    console.log("   ✓ initDB berhasil\n");
  } catch (e) {
    console.error("   ✗ initDB GAGAL:", e.message);
    process.exit(1);
  }

  // 2. createCharacter
  console.log("2. createCharacter...");
  try {
    testCharId = await createCharacter({
      name: "Test_Rina",
      class: "Wizard",
      level: 1,
      stats: { str: 8, dex: 14, con: 12, int: 17, wis: 13, cha: 10 },
      hp: { current: 8, max: 8 },
      inventory: ["tongkat sihir", "buku mantra", "jubah"],
    });
    console.log(`   ✓ Karakter dibuat dengan ID: ${testCharId}\n`);
  } catch (e) {
    console.error("   ✗ createCharacter GAGAL:", e.message);
    await cleanup();
    process.exit(1);
  }

  // 3. getCharacter
  console.log("3. getCharacter...");
  try {
    const char = await getCharacter(testCharId);
    console.log("   Data:", JSON.stringify(char, null, 2));

    // Validasi mapping
    const ok =
      char.name === "Test_Rina" &&
      char.class === "Wizard" &&
      char.stats.int === 17 &&
      char.hp.current === 8 &&
      char.hp.max === 8 &&
      Array.isArray(char.inventory) &&
      char.inventory.length === 3;

    if (ok) {
      console.log("   ✓ Data konsisten dengan yang disimpan\n");
    } else {
      console.log("   ✗ Data TIDAK konsisten!\n");
    }
  } catch (e) {
    console.error("   ✗ getCharacter GAGAL:", e.message);
  }

  // 4. listCharacters
  console.log("4. listCharacters...");
  try {
    const list = await listCharacters();
    const found = list.find((c) => c.id === testCharId);
    if (found) {
      console.log(`   ✓ Karakter ditemukan di list: ${found.name} (${found.class} Lvl ${found.level}) HP ${found.hp_current}/${found.hp_max}\n`);
    } else {
      console.log("   ✗ Karakter TIDAK ditemukan di list!\n");
    }
  } catch (e) {
    console.error("   ✗ listCharacters GAGAL:", e.message);
  }

  // 5. updateCharacterState (hp_change + add_items + remove_items)
  console.log("5. updateCharacterState (hp_change: -3, add_items: ['ramuan'], remove_items: ['jubah'])...");
  try {
    await updateCharacterState(testCharId, {
      hp_change: -3,
      add_items: ["ramuan penyembuh"],
      remove_items: ["jubah"],
    });
    const updated = await getCharacter(testCharId);
    const hpOk = updated.hp.current === 5; // 8 - 3 = 5
    const hasPotion = updated.inventory.includes("ramuan penyembuh");
    const noRobe = !updated.inventory.includes("jubah");

    if (hpOk && hasPotion && noRobe) {
      console.log(`   ✓ HP: ${updated.hp.current}/${updated.hp.max}, Inventory: [${updated.inventory.join(", ")}]\n`);
    } else {
      console.log(`   ✗ State update TIDAK konsisten! HP: ${updated.hp.current}, Inv: ${JSON.stringify(updated.inventory)}\n`);
    }
  } catch (e) {
    console.error("   ✗ updateCharacterState GAGAL:", e.message);
  }

  // 6. saveGameState + loadGameState
  console.log("6. saveGameState + loadGameState (round-trip)...");
  try {
    const testState = {
      current_scene: "Rina berdiri di dalam perpustakaan kuno yang gelap.",
      history_summary: "Rina memasuki menara penyihir dan menemukan perpustakaan rahasia.",
    };
    await saveGameState(testCharId, testState);

    const loaded = await loadGameState(testCharId);
    if (
      loaded &&
      loaded.current_scene === testState.current_scene &&
      loaded.history_summary === testState.history_summary
    ) {
      console.log("   ✓ Round-trip berhasil:");
      console.log(`     Scene: "${loaded.current_scene.substring(0, 50)}..."`);
      console.log(`     History: "${loaded.history_summary.substring(0, 50)}..."\n`);
    } else {
      console.log("   ✗ Round-trip GAGAL!", JSON.stringify(loaded), "\n");
    }
  } catch (e) {
    console.error("   ✗ saveGameState/loadGameState GAGAL:", e.message);
  }

  // 7. saveGameState upsert (update, bukan insert baru)
  console.log("7. saveGameState upsert (update scene yang sama)...");
  try {
    const updatedState = {
      current_scene: "Rina kini berada di ruang bawah tanah.",
      history_summary: "Rina memasuki menara penyihir dan menemukan ruang bawah tanah.",
    };
    await saveGameState(testCharId, updatedState);
    const loaded = await loadGameState(testCharId);
    if (loaded && loaded.current_scene === updatedState.current_scene) {
      console.log(`   ✓ Upsert berhasil: "${loaded.current_scene}"\n`);
    } else {
      console.log("   ✗ Upsert GAGAL!\n");
    }
  } catch (e) {
    console.error("   ✗ Upsert GAGAL:", e.message);
  }

  // Cleanup
  await cleanup();
  console.log("=== SEMUA TEST SELESAI ===");
}

async function cleanup() {
  if (testCharId) {
    console.log("Cleanup: menghapus data test...");
    const pool = getPool();
    if (pool) {
      await pool.execute("DELETE FROM game_sessions WHERE character_id = ?", [testCharId]);
      await pool.execute("DELETE FROM characters WHERE id = ?", [testCharId]);
    }
  }
  await closeDB();
}

run().catch(async (err) => {
  console.error("Fatal:", err);
  await cleanup();
  process.exit(1);
});
