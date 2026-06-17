/**
 * Game Master Module — Fase 3
 *
 * Mengatur jalannya satu turn permainan: memproses lemparan dadu,
 * memanggil AI DM, menerapkan perubahan status ke database,
 * dan mengembalikan hasilnya.
 */

const { rollD20, rollDamage, checkDC } = require("./rules_engine");
const { callAI } = require("./ai_client");
const db = require("./database");

const CLASS_CONFIG = {
  Fighter: { hitDie: 10, inventory: ["pedang panjang", "perisai", "baju besi rantai", "obor"] },
  Wizard:  { hitDie: 6,  inventory: ["tongkat sihir", "buku mantra", "jubah", "komponen sihir"] },
  Rogue:   { hitDie: 8,  inventory: ["belati", "peralatan pencuri", "baju kulit", "tali (50 kaki)"] },
  Cleric:  { hitDie: 8,  inventory: ["gada", "perisai", "simbol suci", "baju besi sisik"] },
};

function getModifier(statValue) {
  return Math.floor((statValue - 10) / 2);
}

function parseActionRoll(action) {
  const parts = action.trim().split(/\s+/);
  if (parts[0].toLowerCase() === "/roll") {
    const rollType = parts[1] ? parts[1].toLowerCase() : "action";
    return rollType;
  }
  return null;
}

function rollAbilityScore() {
  const rolls = [];
  for (let i = 0; i < 4; i++) {
    rolls.push(rollDamage("1d6").total);
  }
  rolls.sort((a, b) => a - b);
  return rolls[1] + rolls[2] + rolls[3]; // drop lowest
}

async function processAction(characterId, actionText) {
  // 1. Ambil data karakter dari DB
  const character = await db.getCharacter(characterId);
  if (!character) {
    throw new Error("Karakter tidak ditemukan.");
  }

  // 2. Load game session dari DB
  const session = await db.loadGameState(characterId);
  const currentScene = session ? session.current_scene : `${character.name} melanjutkan petualangannya.`;
  const historySummary = session ? session.history_summary : "";

  const gameState = {
    character: {
      name: character.name,
      class: character.class,
      level: character.level,
      stats: character.stats,
      hp: character.hp,
      inventory: character.inventory,
    },
    current_scene: currentScene,
    history_summary: historySummary,
    last_roll: null,
  };

  // 3. Cek apakah ada aksi roll dadu
  const rollType = parseActionRoll(actionText);
  let diceRollLog = "";
  if (rollType) {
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

    const rollData = rollD20(modifier);
    const dc = 12; // DC standard untuk demo
    const checkResult = checkDC(rollData.total, dc);

    gameState.last_roll = {
      type: rollType,
      result: rollData.total,
      dc_or_target: dc,
    };

    diceRollLog = `[Lemparan Dadu - ${rollType.toUpperCase()}: d20(${rollData.roll}) + ${rollData.modifier} = ${rollData.total} vs DC ${dc} -> ${checkResult.success ? "BERHASIL" : "GAGAL"}]`;
  }

  // 4. Panggil AI DM
  const response = await callAI(gameState, actionText);
  if (response.error) {
    return { error: response.error, raw: response.raw };
  }

  // 5. Terapkan state changes in-memory untuk dikembalikan
  const sc = response.state_changes;
  const appliedLogs = [];

  if (sc) {
    // HP Change
    if (typeof sc.hp_change === "number" && sc.hp_change !== 0) {
      const hp = gameState.character.hp;
      const oldHp = hp.current;
      hp.current = Math.max(0, Math.min(hp.max, hp.current + sc.hp_change));
      const diff = hp.current - oldHp;
      if (diff > 0) appliedLogs.push(`[HP +${diff}]`);
      else if (diff < 0) appliedLogs.push(`[HP ${diff}]`);
    }

    // Add Items
    if (Array.isArray(sc.add_items) && sc.add_items.length > 0) {
      sc.add_items.forEach((item) => {
        gameState.character.inventory.push(item);
        appliedLogs.push(`[Ditambahkan ke inventaris: ${item}]`);
      });
    }

    // Remove Items
    if (Array.isArray(sc.remove_items) && sc.remove_items.length > 0) {
      sc.remove_items.forEach((item) => {
        const index = gameState.character.inventory.findIndex(
          (i) => i.toLowerCase() === item.toLowerCase()
        );
        if (index !== -1) {
          gameState.character.inventory.splice(index, 1);
          appliedLogs.push(`[Dihapus dari inventaris: ${item}]`);
        }
      });
    }

    // New Scene
    if (sc.new_scene && typeof sc.new_scene === "string") {
      gameState.current_scene = sc.new_scene;
    }

    // History Addition
    if (sc.history_addition && typeof sc.history_addition === "string") {
      const separator = gameState.history_summary ? ". " : "";
      gameState.history_summary += separator + sc.history_addition;
    }
  }

  // 6. Simpan perubahan ke Database
  await db.updateCharacterState(characterId, sc);
  await db.saveGameState(characterId, gameState);

  return {
    narration: response.narration,
    state_changes: sc,
    dice_roll_log: diceRollLog,
    applied_logs: appliedLogs,
    updated_state: gameState,
  };
}

module.exports = {
  CLASS_CONFIG,
  getModifier,
  rollAbilityScore,
  processAction,
};
