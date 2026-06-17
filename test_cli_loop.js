/**
 * Test CLI Loop (Mock / Offline Mode) — Fase 1
 *
 * Menguji logic flow CLI loop, rules engine integration, dan state_changes
 * tanpa memanggil API real Gemini, agar bisa dites kapan saja.
 */

const { rollD20, checkDC } = require("./rules_engine");

// Mocking the game state
let mockState = {
  character: {
    name: "Thorin",
    class: "Petarung",
    level: 1,
    stats: { str: 16, dex: 12, con: 14, int: 10, wis: 13, cha: 8 },
    hp: { current: 12, max: 12 },
    inventory: ["pedang panjang", "perisai", "obor"]
  },
  current_scene: "Anda berdiri di depan pintu masuk Gua Berbisik.",
  history_summary: "Thorin tiba di pintu masuk Gua Berbisik.",
  last_roll: null
};

function getModifier(statValue) {
  return Math.floor((statValue - 10) / 2);
}

// Mock AI response generator based on player actions
function mockCallAI(gameState, playerAction) {
  console.log(`\n[MOCK AI] Menerima Aksi: "${playerAction}"`);
  console.log(`[MOCK AI] Status Lemparan Terakhir:`, gameState.last_roll);

  if (playerAction.startsWith("/roll perception")) {
    const success = gameState.last_roll && gameState.last_roll.result >= gameState.last_roll.dc_or_target;
    if (success) {
      return {
        narration: "Dengan indra Anda yang tajam, Anda menyadari adanya jejak kaki humanoid kecil yang samar menuju lebih dalam ke dalam gua, diselimuti oleh lendir hijau.",
        state_changes: {
          history_addition: "Thorin berhasil memeriksa pintu masuk gua dan menemukan jejak goblin.",
          add_items: ["sampel lendir hijau aneh"]
        }
      };
    } else {
      return {
        narration: "Anda menyipitkan mata ke dalam kegelapan, tetapi cahaya obor Anda yang berkedip-kedip menimbulkan bayangan panjang yang mempermainkan mata Anda. Anda tidak melihat hal penting.",
        state_changes: {
          history_addition: "Thorin gagal menemukan sesuatu yang berguna di pintu masuk gua."
        }
      };
    }
  }

  if (playerAction.includes("jebakan") || playerAction.includes("sentuh") || playerAction.includes("trap") || playerAction.includes("touch")) {
    return {
      narration: "Saat Anda melangkah maju, Anda memicu tali tersembunyi! Sebuah panah meluncur keluar dari dinding dan mengenai bahu Anda.",
      state_changes: {
        hp_change: -3,
        history_addition: "Thorin memicu jebakan panah."
      }
    };
  }

  // Default response
  return {
    narration: "Udara lembap terasa dingin di kulit Anda. Gua menanti langkah Anda selanjutnya.",
    state_changes: {}
  };
}

function applyStateChanges(changes) {
  if (!changes) return;

  if (typeof changes.hp_change === "number" && changes.hp_change !== 0) {
    const hp = mockState.character.hp;
    hp.current = Math.max(0, Math.min(hp.max, hp.current + changes.hp_change));
    console.log(`-> PERUBAHAN STATE DITERAPKAN: HP diubah sebesar ${changes.hp_change}. Saat ini: ${hp.current}/${hp.max}`);
  }

  if (Array.isArray(changes.add_items)) {
    changes.add_items.forEach(item => {
      mockState.character.inventory.push(item);
      console.log(`-> PERUBAHAN STATE DITERAPKAN: Ditambahkan ke inventaris: ${item}`);
    });
  }

  if (changes.history_addition) {
    mockState.history_summary += ". " + changes.history_addition;
    console.log(`-> PERUBAHAN STATE DITERAPKAN: Riwayat diperbarui.`);
  }
}

// Run through a simulated sequence
async function runSimulation() {
  console.log("=== MEMULAI SIMULASI DND CLI (MOCK) ===");
  console.log("State Awal:");
  console.log(`- HP: ${mockState.character.hp.current}/${mockState.character.hp.max}`);
  console.log(`- Inventaris: ${mockState.character.inventory.join(", ")}`);
  console.log(`- Scene: ${mockState.current_scene}`);

  // Scenario 1: ordinary action
  console.log("\n--- LANGKAH 1: Aksi Biasa ---");
  const action1 = "Saya melihat ke langit.";
  mockState.last_roll = null; // reset
  let aiResp1 = mockCallAI(mockState, action1);
  applyStateChanges(aiResp1.state_changes);

  // Scenario 2: Action with Roll (Perception check, WIS modifier = +1)
  console.log("\n--- LANGKAH 2: Lemparan Pemeriksaan Skill (Perception) ---");
  const action2 = "/roll perception";
  
  // Calculate roll through rules engine
  const wisMod = getModifier(mockState.character.stats.wis); // WIS 13 -> Mod +1
  const roll = rollD20(wisMod);
  const dc = 12;
  const checkResult = checkDC(roll.total, dc);
  
  console.log(`[Rules Engine] Roll: d20(${roll.roll}) + ${roll.modifier} = ${roll.total} vs DC ${dc} (${checkResult.success ? "Berhasil" : "Gagal"})`);
  
  mockState.last_roll = {
    type: "perception",
    result: roll.total,
    dc_or_target: dc
  };

  let aiResp2 = mockCallAI(mockState, action2);
  console.log("Narasi DM:", aiResp2.narration);
  applyStateChanges(aiResp2.state_changes);

  // Scenario 3: Action triggering state change (taking damage)
  console.log("\n--- LANGKAH 3: Aksi dengan Perubahan State Damage ---");
  const action3 = "Saya berlari membabi buta ke dalam tanpa memeriksa jebakan.";
  mockState.last_roll = null;
  let aiResp3 = mockCallAI(mockState, action3);
  console.log("Narasi DM:", aiResp3.narration);
  applyStateChanges(aiResp3.state_changes);

  console.log("\n=== SIMULASI SELESAI ===");
  console.log("State Akhir:");
  console.log(`- HP: ${mockState.character.hp.current}/${mockState.character.hp.max}`);
  console.log(`- Inventaris: ${mockState.character.inventory.join(", ")}`);
  console.log(`- Riwayat: ${mockState.history_summary}`);
}

runSimulation();
