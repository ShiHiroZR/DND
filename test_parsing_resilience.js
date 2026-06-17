/**
 * Test Validasi Ketahanan Parsing — Fase 1
 *
 * Menguji fungsi parseAIResponse dari ai_caller.js terhadap
 * 4 skenario ketahanan parsing yang ditentukan.
 */

const { parseAIResponse } = require("./ai_caller");

let allPassed = true;

function runTest(scenarioNumber, scenarioName, rawInput, expectedSuccess) {
  console.log(`\n=======================================================`);
  console.log(`Skenario ${scenarioNumber}: ${scenarioName}`);
  console.log(`Raw Input:\n--------------------\n${rawInput}\n--------------------`);

  let result;
  try {
    result = parseAIResponse(rawInput);
  } catch (err) {
    console.error(`\x1b[31m[CRITICAL FAILURE] Exception thrown: ${err.stack}\x1b[0m`);
    allPassed = false;
    return;
  }

  console.log("Parsed Result:", JSON.stringify(result, null, 2));

  if (expectedSuccess) {
    // Skenario 1 harus mengembalikan narration dan state_changes valid
    const hasNarration = typeof result.narration === "string" && result.narration.trim() !== "";
    const hasStateChanges = typeof result.state_changes === "object" && result.state_changes !== null;
    
    if (hasNarration && hasStateChanges && !result.error) {
      console.log(`\x1b[32m✔ Skenario ${scenarioNumber} PASSED: Berhasil diekstraksi & dipetakan sesuai skema.\x1b[0m`);
    } else {
      console.log(`\x1b[31m❌ Skenario ${scenarioNumber} FAILED: Hasil tidak valid sesuai skema.\x1b[0m`);
      allPassed = false;
    }
  } else {
    // Skenario 2-4 harus mengembalikan objek error yang jelas
    const isErrorObj = typeof result === "object" && result !== null && typeof result.error === "string" && result.raw === rawInput;
    
    if (isErrorObj) {
      console.log(`\x1b[32m✔ Skenario ${scenarioNumber} PASSED: Mengembalikan error object dengan rapi (tanpa crash).\x1b[0m`);
    } else {
      console.log(`\x1b[31m❌ Skenario ${scenarioNumber} FAILED: Tidak mengembalikan object error yang jelas.\x1b[0m`);
      allPassed = false;
    }
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// 1. Teks pembuka sebelum JSON
const input1 = `Tentu, ini hasilnya:
{ "narration": "Kamu masuk ke goa.", "state_changes": { "hp_delta": 0, "items_gained": [], "items_lost": [] } }`;
runTest(1, "Teks pembuka sebelum JSON", input1, true);

// 2. JSON terpotong
const input2 = `{ "narration": "Kamu masuk ke goa.", "state_changes": { "hp_delta"`;
runTest(2, "JSON terpotong", input2, false);

// 3. Field wajib hilang
const input3 = `{ "narration": "Kamu masuk ke goa." }`;
runTest(3, "Field wajib hilang (state_changes tidak ada)", input3, false);

// 4. Bukan JSON sama sekali
const input4 = `Maaf, saya tidak mengerti maksud Anda.`;
runTest(4, "Bukan JSON sama sekali", input4, false);

console.log(`\n=======================================================`);
if (allPassed) {
  console.log(`\x1b[32m✔ SEMUA SKENARIO VALIDASI KETAHANAN PARSING LOLOS!\x1b[0m`);
  process.exit(0);
} else {
  console.log(`\x1b[31m❌ BEBERAPA SKENARIO VALIDASI GAGAL! Periksa kembali.\x1b[0m`);
  process.exit(1);
}
