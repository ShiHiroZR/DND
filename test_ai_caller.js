/**
 * Test AI Caller — Fase 1
 *
 * Bagian 1: Test parseAIResponse (offline, tanpa API key)
 * Bagian 2: Test callAI sungguhan (butuh GEMINI_API_KEY env var)
 *
 * Jalankan:
 *   node test_ai_caller.js              → hanya test parser (offline)
 *   GEMINI_API_KEY=xxx node test_ai_caller.js live   → test + live API call
 */

const { initAI, callAI, parseAIResponse } = require("./ai_caller");

// ── Bagian 1: Test parseAIResponse (offline) ───────────────────────────

console.log("========================================");
console.log(" OFFLINE TESTS: parseAIResponse");
console.log("========================================\n");

// Test 1: valid response
try {
  const result = parseAIResponse(JSON.stringify({
    narration: "You swing your sword at the goblin. The blade connects!",
    state_changes: {
      hp_change: -5,
      history_addition: "Player hit the goblin for 5 damage.",
    },
  }));
  console.log("✓ Test 1 (valid response):", result.narration.substring(0, 40) + "...");
} catch (e) {
  console.log("✗ Test 1 FAILED:", e.message);
}

// Test 2: valid response with markdown fences (AI bandel)
try {
  const raw = '```json\n{"narration":"test","state_changes":{}}\n```';
  const result = parseAIResponse(raw);
  console.log("✓ Test 2 (markdown fences stripped):", result.narration);
} catch (e) {
  console.log("✗ Test 2 FAILED:", e.message);
}

// Test 3: missing narration → should throw
try {
  parseAIResponse(JSON.stringify({ state_changes: {} }));
  console.log("✗ Test 3 FAILED: should have thrown");
} catch (e) {
  console.log("✓ Test 3 (missing narration caught):", e.message.substring(0, 50) + "...");
}

// Test 4: invalid JSON → should throw
try {
  parseAIResponse("this is not json at all");
  console.log("✗ Test 4 FAILED: should have thrown");
} catch (e) {
  console.log("✓ Test 4 (invalid JSON caught):", e.message.substring(0, 50) + "...");
}

// Test 5: unknown key in state_changes → should throw
try {
  parseAIResponse(JSON.stringify({
    narration: "test",
    state_changes: { hp_change: -3, illegal_key: true },
  }));
  console.log("✗ Test 5 FAILED: should have thrown");
} catch (e) {
  console.log("✓ Test 5 (unknown key caught):", e.message.substring(0, 60) + "...");
}

// Test 6: hp_change wrong type → should throw
try {
  parseAIResponse(JSON.stringify({
    narration: "test",
    state_changes: { hp_change: "five" },
  }));
  console.log("✗ Test 6 FAILED: should have thrown");
} catch (e) {
  console.log("✓ Test 6 (wrong type caught):", e.message.substring(0, 50) + "...");
}

// Test 7: add_items not string array → should throw
try {
  parseAIResponse(JSON.stringify({
    narration: "test",
    state_changes: { add_items: [1, 2, 3] },
  }));
  console.log("✗ Test 7 FAILED: should have thrown");
} catch (e) {
  console.log("✓ Test 7 (invalid add_items caught):", e.message.substring(0, 50) + "...");
}

// Test 8: empty state_changes (valid — nothing changed)
try {
  const result = parseAIResponse(JSON.stringify({
    narration: "You look around. Nothing happens.",
    state_changes: {},
  }));
  console.log("✓ Test 8 (empty state_changes OK):", result.narration.substring(0, 30) + "...");
} catch (e) {
  console.log("✗ Test 8 FAILED:", e.message);
}

console.log("\n--- Offline tests done ---\n");

// ── Bagian 2: Live API test (opsional) ─────────────────────────────────

async function runLiveTest() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    console.log("Skipping live test: set GEMINI_API_KEY env var to run.");
    return;
  }

  console.log("========================================");
  console.log(" LIVE TEST: callAI with Gemini");
  console.log("========================================\n");

  initAI(apiKey);

  const gameState = {
    character: {
      name: "Thorin",
      class: "Fighter",
      level: 1,
      stats: { str: 16, dex: 12, con: 14, int: 10, wis: 13, cha: 8 },
      hp: { current: 12, max: 12 },
      inventory: ["longsword", "chain mail", "torch", "50 feet of rope"],
    },
    current_scene:
      "You stand at the entrance of a dark cave. Cold air seeps out from within, carrying the faint smell of sulfur. Claw marks scar the stone around the opening.",
    history_summary: "Thorin arrived at the village of Millhaven and learned of missing livestock. Villagers suspect a creature in the northern caves.",
    last_roll: null,
  };

  const playerAction = "I light my torch and carefully step inside the cave, looking around.";

  console.log("Sending to Gemini...\n");

  try {
    const response = await callAI(gameState, playerAction);
    console.log("=== NARRATION ===");
    console.log(response.narration);
    console.log("\n=== STATE CHANGES ===");
    console.log(JSON.stringify(response.state_changes, null, 2));
    console.log("\n✓ Live test passed!");
  } catch (e) {
    console.log("✗ Live test FAILED:", e.message);
  }
}

// Jalankan live test hanya jika argumen "live" diberikan
if (process.argv.includes("live")) {
  runLiveTest();
} else {
  console.log('Tip: jalankan "node test_ai_caller.js live" dengan env var GEMINI_API_KEY untuk test API sungguhan.');
}
