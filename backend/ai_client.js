/**
 * AI Caller — Fase 1
 *
 * Mengirim game_state + aksi player ke Gemini, menerima kembali
 * { narration, state_changes }. AI bersifat stateless: seluruh
 * konteks dikirim ulang setiap pemanggilan.
 *
 * AI TIDAK menentukan hasil dadu — angka sudah dihitung oleh
 * rules_engine sebelum dipanggil ke sini.
 */

const { GoogleGenerativeAI } = require("@google/generative-ai");

// ── System prompt: instruksi permanen untuk AI DM ──────────────────────

const SYSTEM_PROMPT = `You are a Dungeon Master (DM) for a text-based D&D game.

STRICT RULES — you must follow these without exception:
1. You NEVER decide dice results. All dice rolls are provided to you as data
   in the game state (field "last_roll"). You narrate the outcome based on
   those numbers, but you never invent or override them.
2. You must respond ONLY with a valid JSON object containing exactly two keys:
   - "narration": a string with your narrative text (2-4 paragraphs, vivid
     and atmospheric, written in Indonesian using the second person "Anda").
   - "state_changes": an object describing mechanical changes to apply.
     Allowed keys inside state_changes:
       "hp_change": number (negative = damage, positive = healing),
       "add_items": string[] (items gained, written in Indonesian),
       "remove_items": string[] (items lost or consumed, written in Indonesian),
       "new_scene": string (if the scene/location changes, written in Indonesian),
       "history_addition": string (one-sentence summary of what just happened, written in Indonesian).
     Omit any key that has no change.
3. Do NOT add any text outside the JSON object. No markdown fences, no
   explanations, just the raw JSON.
4. Be fair and impartial. If the dice say the player fails, narrate failure.
   Do not soften bad outcomes to please the player.
5. Keep the world internally consistent. Reference earlier events from the
   history_summary when relevant.
6. Crucial: All text in the "narration", "new_scene", "history_addition", and items inside "add_items"/"remove_items" must be in Indonesian.`;

// ── Fungsi utama ───────────────────────────────────────────────────────

let model = null;

/**
 * Inisialisasi koneksi ke Gemini. Harus dipanggil sekali sebelum callAI.
 * @param {string} apiKey - Google AI Studio API key.
 */
function initAI(apiKey) {
  const genAI = new GoogleGenerativeAI(apiKey);
  model = genAI.getGenerativeModel({
    model: "gemini-2.5-flash",
    generationConfig: {
      temperature: 0.8,
      topP: 0.95,
      maxOutputTokens: 1024,
      responseMimeType: "application/json",
    },
    systemInstruction: SYSTEM_PROMPT,
  });
}

/**
 * Kirim game state + aksi player ke AI, terima { narration, state_changes }.
 *
 * @param {object} gameState - Objek game_state.json (character, current_scene, dll.)
 * @param {string} playerAction - Teks bebas yang diketik player.
 * @returns {Promise<{ narration: string, state_changes: object }>}
 * @throws {Error} Jika respons AI tidak sesuai skema.
 */
async function callAI(gameState, playerAction) {
  if (!model) {
    throw new Error("AI belum diinisialisasi. Panggil initAI(apiKey) dulu.");
  }

  const userMessage = buildPrompt(gameState, playerAction);

  const result = await model.generateContent(userMessage);
  const responseText = result.response.text();

  // Parse dan validasi
  const parsed = parseAIResponse(responseText);
  return parsed;
}

/**
 * Bangun prompt user-turn dari game state dan aksi player.
 */
function buildPrompt(gameState, playerAction) {
  const lines = [
    "=== CURRENT GAME STATE ===",
    JSON.stringify(gameState, null, 2),
    "",
    "=== PLAYER ACTION ===",
    playerAction,
    "",
    "Respond with a JSON object containing 'narration' and 'state_changes'. All narrative text must be in Indonesian.",
  ];
  return lines.join("\n");
}

function parseAIResponse(raw) {
  try {
    // 1. Extract outer-most JSON object from the raw response to tolerate conversational prefix/suffix text
    const firstBrace = raw.indexOf('{');
    const lastBrace = raw.lastIndexOf('}');
    
    if (firstBrace === -1 || lastBrace === -1 || lastBrace < firstBrace) {
      return {
        error: "No JSON object found in the AI response.",
        raw
      };
    }
    
    const jsonString = raw.slice(firstBrace, lastBrace + 1);
    const parsed = JSON.parse(jsonString);

    // 2. Validate mandatory root keys
    if (typeof parsed.narration !== "string" || parsed.narration.trim() === "") {
      return {
        error: 'AI response missing or empty "narration" field.',
        raw
      };
    }

    if (parsed.state_changes === undefined) {
      return {
        error: 'AI response missing "state_changes" field.',
        raw
      };
    }

    if (typeof parsed.state_changes !== "object" || parsed.state_changes === null || Array.isArray(parsed.state_changes)) {
      return {
        error: '"state_changes" must be a valid JSON object.',
        raw
      };
    }

    const sc = parsed.state_changes;

    // 3. Resilience: map alternative/historical key formats to standard schema keys
    if (sc.hp_delta !== undefined && sc.hp_change === undefined) {
      sc.hp_change = sc.hp_delta;
    }
    if (sc.items_gained !== undefined && sc.add_items === undefined) {
      sc.add_items = sc.items_gained;
    }
    if (sc.items_lost !== undefined && sc.remove_items === undefined) {
      sc.remove_items = sc.items_lost;
    }

    // 4. Validate allowed keys in state_changes
    const allowedKeys = new Set([
      "hp_change",
      "hp_delta",      // Allowed temporarily for mapping
      "add_items",
      "items_gained",  // Allowed temporarily for mapping
      "remove_items",
      "items_lost",    // Allowed temporarily for mapping
      "new_scene",
      "history_addition"
    ]);

    for (const key of Object.keys(sc)) {
      if (!allowedKeys.has(key)) {
        return {
          error: `AI response contains unknown key in state_changes: "${key}".`,
          raw
        };
      }
    }

    // 5. Validate types of values
    if (sc.hp_change !== undefined && typeof sc.hp_change !== "number") {
      return {
        error: `state_changes.hp_change must be a number, got: ${typeof sc.hp_change}`,
        raw
      };
    }
    if (sc.add_items !== undefined) {
      if (!Array.isArray(sc.add_items) || !sc.add_items.every((i) => typeof i === "string")) {
        return {
          error: `state_changes.add_items must be an array of strings.`,
          raw
        };
      }
    }
    if (sc.remove_items !== undefined) {
      if (!Array.isArray(sc.remove_items) || !sc.remove_items.every((i) => typeof i === "string")) {
        return {
          error: `state_changes.remove_items must be an array of strings.`,
          raw
        };
      }
    }
    if (sc.new_scene !== undefined && typeof sc.new_scene !== "string") {
      return {
        error: `state_changes.new_scene must be a string, got: ${typeof sc.new_scene}`,
        raw
      };
    }
    if (sc.history_addition !== undefined && typeof sc.history_addition !== "string") {
      return {
        error: `state_changes.history_addition must be a string, got: ${typeof sc.history_addition}`,
        raw
      };
    }

    // Return the sanitized and correctly mapped result matching the core schema
    const cleanStateChanges = {};
    if (sc.hp_change !== undefined) cleanStateChanges.hp_change = sc.hp_change;
    if (sc.add_items !== undefined) cleanStateChanges.add_items = sc.add_items;
    if (sc.remove_items !== undefined) cleanStateChanges.remove_items = sc.remove_items;
    if (sc.new_scene !== undefined) cleanStateChanges.new_scene = sc.new_scene;
    if (sc.history_addition !== undefined) cleanStateChanges.history_addition = sc.history_addition;

    return {
      narration: parsed.narration,
      state_changes: cleanStateChanges
    };

  } catch (e) {
    return {
      error: `Failed to parse AI response as JSON. Error: ${e.message}`,
      raw
    };
  }
}

module.exports = { initAI, callAI, parseAIResponse };
