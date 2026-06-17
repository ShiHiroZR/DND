const { rollD20, rollDamage, checkDC } = require("./rules_engine");

console.log("=== rollD20(+3) ===");
console.log(rollD20(3));

console.log("\n=== rollD20() tanpa modifier ===");
console.log(rollD20());

console.log("\n=== rollDamage('2d8+3') ===");
console.log(rollDamage("2d8+3"));

console.log("\n=== rollDamage('1d12-1') ===");
console.log(rollDamage("1d12-1"));

console.log("\n=== rollDamage('3d6') ===");
console.log(rollDamage("3d6"));

console.log("\n=== checkDC: roll 18 vs DC 15 ===");
console.log(checkDC(18, 15));

console.log("\n=== checkDC: roll 7 vs DC 12 ===");
console.log(checkDC(7, 12));

console.log("\n=== Full flow: Perception check DC 14, WIS mod +2 ===");
const perception = rollD20(2);
const result = checkDC(perception.total, 14);
console.log("Roll:", perception);
console.log("Check:", result);
console.log(result.success ? "-> BERHASIL!" : "-> GAGAL!");

// Edge case: invalid notation
console.log("\n=== Error handling: invalid notation ===");
try {
  rollDamage("abc");
} catch (e) {
  console.log("Caught:", e.message);
}

try {
  rollDamage("0d6");
} catch (e) {
  console.log("Caught:", e.message);
}
