/**
 * D&D AI Dungeon Master — Main CLI Game Loop (Fase 2)
 *
 * Menggabungkan rules_engine, ai_caller, dan database layer ke
 * dalam CLI loop interaktif dengan persistence MySQL.
 */

require("dotenv").config();

const readline = require("readline");
const { rollD20, rollDamage, checkDC } = require("./rules_engine");
const { initAI, callAI } = require("./ai_caller");
const db = require("./database");

let gameState = null;
let activeCharId = null;

// ── Helpers ─────────────────────────────────────────────────────────────

/**
 * Mendapatkan modifier berdasarkan score stat (D&D 5e rule: floor((stat - 10)/2))
 */
function getModifier(statValue) {
  return Math.floor((statValue - 10) / 2);
}

/**
 * Mencari apakah aksi player mengandung perintah roll dadu.
 * Contoh trigger: "/roll perception", "/roll attack", atau "/roll dex"
 */
function parseActionRoll(action) {
  const parts = action.trim().split(/\s+/);
  if (parts[0].toLowerCase() === "/roll") {
    const rollType = parts[1] ? parts[1].toLowerCase() : "action";
    return rollType;
  }
  return null;
}

/**
 * Prompt helper — membungkus rl.question dalam Promise.
 */
function ask(rl, prompt) {
  return new Promise((resolve) => {
    rl.question(prompt, (answer) => resolve(answer.trim()));
  });
}

/**
 * Generate ability score: 4d6 drop lowest.
 */
function rollAbilityScore() {
  const rolls = [];
  for (let i = 0; i < 4; i++) {
    rolls.push(rollDamage("1d6").total);
  }
  rolls.sort((a, b) => a - b);
  return rolls[1] + rolls[2] + rolls[3]; // drop lowest
}

// ── State Change Applicator ─────────────────────────────────────────────
/**
 * Menerapkan state_changes dari AI ke dalam gameState in-memory secara aman.
 * Sesuai aturan: AI tidak pernah mengubah state secara langsung.
 */
function applyStateChanges(changes) {
  if (!changes) return;

  // 1. HP change
  if (typeof changes.hp_change === "number" && changes.hp_change !== 0) {
    const hp = gameState.character.hp;
    const oldHp = hp.current;
    hp.current = Math.max(0, Math.min(hp.max, hp.current + changes.hp_change));
    const diff = hp.current - oldHp;
    if (diff > 0) {
      console.log(`\n\x1b[32m[HP +${diff} (Saat ini: ${hp.current}/${hp.max})]\x1b[0m`);
    } else if (diff < 0) {
      console.log(`\n\x1b[31m[HP ${diff} (Saat ini: ${hp.current}/${hp.max})]\x1b[0m`);
    }
  }

  // 2. Add Items
  if (Array.isArray(changes.add_items) && changes.add_items.length > 0) {
    changes.add_items.forEach(item => {
      gameState.character.inventory.push(item);
      console.log(`\x1b[32m[Ditambahkan ke inventaris: ${item}]\x1b[0m`);
    });
  }

  // 3. Remove Items
  if (Array.isArray(changes.remove_items) && changes.remove_items.length > 0) {
    changes.remove_items.forEach(item => {
      const index = gameState.character.inventory.findIndex(
        i => i.toLowerCase() === item.toLowerCase()
      );
      if (index !== -1) {
        gameState.character.inventory.splice(index, 1);
        console.log(`\x1b[31m[Dihapus dari inventaris: ${item}]\x1b[0m`);
      }
    });
  }

  // 4. New Scene
  if (changes.new_scene && typeof changes.new_scene === "string") {
    gameState.current_scene = changes.new_scene;
  }

  // 5. History Addition
  if (changes.history_addition && typeof changes.history_addition === "string") {
    const separator = gameState.history_summary ? ". " : "";
    gameState.history_summary += separator + changes.history_addition;
  }
}

// ── Character Creation ──────────────────────────────────────────────────

const CLASS_CONFIG = {
  Fighter: { hitDie: 10, inventory: ["pedang panjang", "perisai", "baju besi rantai", "obor"] },
  Wizard:  { hitDie: 6,  inventory: ["tongkat sihir", "buku mantra", "jubah", "komponen sihir"] },
  Rogue:   { hitDie: 8,  inventory: ["belati", "peralatan pencuri", "baju kulit", "tali (50 kaki)"] },
  Cleric:  { hitDie: 8,  inventory: ["gada", "perisai", "simbol suci", "baju besi sisik"] },
};

async function createNewCharacter(rl) {
  console.log("\n\x1b[36m── Buat Karakter Baru ──\x1b[0m\n");

  // Nama
  let name = "";
  while (!name) {
    name = await ask(rl, "Nama karakter: ");
  }

  // Class
  const classNames = Object.keys(CLASS_CONFIG);
  console.log("\nPilih class:");
  classNames.forEach((c, i) => console.log(`  ${i + 1}. ${c}`));

  let selectedClass = null;
  while (!selectedClass) {
    const choice = await ask(rl, "Nomor class: ");
    const idx = parseInt(choice, 10) - 1;
    if (idx >= 0 && idx < classNames.length) {
      selectedClass = classNames[idx];
    } else {
      console.log("Pilihan tidak valid, coba lagi.");
    }
  }

  // Stats (4d6 drop lowest)
  console.log("\nMenggulirkan stats (4d6 drop lowest)...");
  const stats = {
    str: rollAbilityScore(),
    dex: rollAbilityScore(),
    con: rollAbilityScore(),
    int: rollAbilityScore(),
    wis: rollAbilityScore(),
    cha: rollAbilityScore(),
  };
  console.log(`  STR: ${stats.str}  DEX: ${stats.dex}  CON: ${stats.con}`);
  console.log(`  INT: ${stats.int}  WIS: ${stats.wis}  CHA: ${stats.cha}`);

  // HP
  const config = CLASS_CONFIG[selectedClass];
  const conMod = getModifier(stats.con);
  const hpMax = config.hitDie + conMod;
  console.log(`\nHP Max: ${config.hitDie} (hit die) + ${conMod} (CON mod) = ${hpMax}`);

  const characterData = {
    name,
    class: selectedClass,
    level: 1,
    stats,
    hp: { current: hpMax, max: hpMax },
    inventory: [...config.inventory],
  };

  // Simpan ke DB
  const id = await db.createCharacter(characterData);
  console.log(`\n\x1b[32m✓ Karakter "${name}" (${selectedClass}) tersimpan! ID: ${id}\x1b[0m`);

  // Buat scene pembuka dan simpan
  const openingScene = `${name} berdiri di persimpangan jalan di tepi hutan gelap. Dari arah utara terdengar suara raungan jauh, sementara jalan ke timur mengarah ke desa kecil yang lampunya berkedip samar di kejauhan. Apa yang ingin Anda lakukan?`;
  const initialState = {
    current_scene: openingScene,
    history_summary: `${name} memulai petualangannya di tepi hutan gelap.`,
  };
  await db.saveGameState(id, initialState);

  return { id, character: characterData, ...initialState };
}

// ── Character Selection ─────────────────────────────────────────────────

async function selectCharacter(rl) {
  const characters = await db.listCharacters();

  console.log("\n\x1b[36m── Pilih Karakter ──\x1b[0m\n");

  if (characters.length === 0) {
    console.log("Belum ada karakter tersimpan.\n");
    return createNewCharacter(rl);
  }

  characters.forEach((c, i) => {
    const hpColor = c.hp_current <= 0 ? "\x1b[31m" : (c.hp_current < c.hp_max ? "\x1b[33m" : "\x1b[32m");
    console.log(`  ${i + 1}. ${c.name} — ${c.class} Lvl ${c.level}  ${hpColor}HP ${c.hp_current}/${c.hp_max}\x1b[0m`);
  });
  console.log(`  ${characters.length + 1}. ✦ Buat karakter baru`);

  let selection = null;
  while (selection === null) {
    const input = await ask(rl, "\nPilih nomor: ");
    const idx = parseInt(input, 10) - 1;

    if (idx === characters.length) {
      // Buat baru
      return createNewCharacter(rl);
    }

    if (idx >= 0 && idx < characters.length) {
      selection = characters[idx];
    } else {
      console.log("Pilihan tidak valid, coba lagi.");
    }
  }

  // Load karakter lengkap + game state
  const character = await db.getCharacter(selection.id);
  const session = await db.loadGameState(selection.id);

  const result = {
    id: selection.id,
    character,
    current_scene: session ? session.current_scene : `${character.name} melanjutkan petualangannya.`,
    history_summary: session ? session.history_summary : "",
  };

  console.log(`\n\x1b[32m✓ Melanjutkan sebagai ${character.name}\x1b[0m`);
  return result;
}

// ── Main Game Loop ──────────────────────────────────────────────────────

async function main() {
  // Ambil API Key dari env
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    console.error("\x1b[31mError: Variabel lingkungan GEMINI_API_KEY belum diatur.\x1b[0m");
    console.error("Atur terlebih dahulu: $env:GEMINI_API_KEY=\"kunci_anda\"");
    process.exit(1);
  }

  // Init AI dan Database
  initAI(apiKey);
  await db.initDB();

  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  console.log("\n=======================================================");
  console.log("       ⚔️  AI DUNGEON MASTER - CLI (Fase 2)  ⚔️");
  console.log("=======================================================");

  // Pilih atau buat karakter
  const selected = await selectCharacter(rl);
  activeCharId = selected.id;

  // Bangun gameState in-memory sesuai skema inti
  gameState = {
    character: {
      name: selected.character.name,
      class: selected.character.class,
      level: selected.character.level,
      stats: selected.character.stats,
      hp: selected.character.hp,
      inventory: selected.character.inventory,
    },
    current_scene: selected.current_scene,
    history_summary: selected.history_summary,
    last_roll: null,
  };

  console.log("\n=======================================================");
  console.log(`Karakter: ${gameState.character.name} (${gameState.character.class} Lvl ${gameState.character.level})`);
  console.log(`HP: ${gameState.character.hp.current}/${gameState.character.hp.max}`);
  console.log(`Inventaris: ${gameState.character.inventory.join(", ")}`);
  console.log("=======================================================\n");

  console.log(`\x1b[36mDM:\x1b[0m\n${gameState.current_scene}\n`);

  const promptPlayer = () => {
    rl.question("\x1b[33mAnda:\x1b[0m ", async (input) => {
      const action = input.trim();
      if (!action) {
        promptPlayer();
        return;
      }

      if (action.toLowerCase() === "exit" || action.toLowerCase() === "quit" || action.toLowerCase() === "keluar") {
        console.log("\nMenyimpan dan keluar...");
        try {
          await db.saveGameState(activeCharId, gameState);
          await db.closeDB();
        } catch (e) {
          console.error("Gagal menyimpan saat keluar:", e.message);
        }
        console.log("Sampai jumpa, petualang!");
        rl.close();
        return;
      }

      // Tampilkan status loading mini
      console.log("\x1b[2mSedang berpikir...\x1b[0m");

      try {
        // Cek apakah aksi mengandung roll dadu
        const rollType = parseActionRoll(action);
        if (rollType) {
          // Rules Engine: Tentukan modifier
          let modifier = 0;
          let statName = "str";

          const statMap = {
            athletics: "str", str: "str",
            acrobatics: "dex", sleight: "dex", stealth: "dex", dex: "dex",
            con: "con",
            arcana: "int", history: "int", investigation: "int", nature: "int", religion: "int", int: "int",
            animal: "wis", insight: "wis", medicine: "wis", perception: "wis", survival: "wis", wis: "wis",
            deception: "cha", intimidation: "cha", performance: "cha", persuasion: "cha", cha: "cha",
          };

          if (statMap[rollType]) {
            statName = statMap[rollType];
            modifier = getModifier(gameState.character.stats[statName]);
          }

          // Lakukan roll d20 di Rules Engine
          const rollData = rollD20(modifier);
          const dc = 12;
          const checkResult = checkDC(rollData.total, dc);

          gameState.last_roll = {
            type: rollType,
            result: rollData.total,
            dc_or_target: dc,
          };

          console.log(`\n\x1b[35m[Lemparan Dadu - ${rollType.toUpperCase()}: d20(${rollData.roll}) + ${rollData.modifier} = ${rollData.total} vs DC ${dc} -> ${checkResult.success ? "BERHASIL" : "GAGAL"}]\x1b[0m`);
        } else {
          gameState.last_roll = null;
        }

        // Panggil AI
        const response = await callAI(gameState, action);

        if (response.error) {
          console.error(`\n\x1b[31m[Gagal memproses jawaban AI]: ${response.error}\x1b[0m`);
          console.log(`\x1b[2mRaw Response:\n${response.raw}\x1b[0m\n`);
          promptPlayer();
          return;
        }

        // Tampilkan Narasi dari AI DM
        console.log(`\n\x1b[36mDM:\x1b[0m\n${response.narration}\n`);

        // Terapkan perubahan state in-memory
        applyStateChanges(response.state_changes);

        // Persist ke database
        await db.updateCharacterState(activeCharId, response.state_changes);
        await db.saveGameState(activeCharId, gameState);

      } catch (err) {
        console.error(`\n\x1b[31mError: ${err.message}\x1b[0m\n`);
      }

      promptPlayer();
    });
  };

  promptPlayer();
}

if (require.main === module) {
  main().catch(async (err) => {
    console.error("Fatal error:", err);
    await db.closeDB();
    process.exit(1);
  });
}
