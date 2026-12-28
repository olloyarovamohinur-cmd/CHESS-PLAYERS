import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import assert from "node:assert/strict";

const root = process.cwd();
const read = file => fs.readFileSync(path.join(root, file), "utf8");
const html = read("index.html");
const requiredScripts = ["config.js", "api-client.js", "auth.js", "java.js", "video.js"];
const ids = [...html.matchAll(/\\bid=["']([^"']+)["']/g)].map(match => match[1]);
const idSet = new Set(ids);
assert.equal(idSet.size, ids.length, "HTML ichida takrorlangan id bor.");

for (const file of requiredScripts) {
  assert.ok(fs.existsSync(path.join(root, file)), file + " topilmadi.");
  assert.match(html, new RegExp('src=["\\\\.]' + file.replace(".", "\\\\.") + '["]'), file + " index.html ichida yuklanmagan.");
  new vm.Script(read(file), { filename: file });
}

for (const file of ["java.js", "api-client.js", "auth.js", "video.js"]) {
  const source = read(file);
  for (const match of source.matchAll(/\\$\\(["']([^"']+)["']\\)/g)) {
    assert.ok(idSet.has(match[1]), file + " yo‘q HTML ID ga murojaat qilmoqda: " + match[1]);
  }
}

const worker = read("worker.js").replace(/export\\s+default\\s*\\{/, "const workerHandler = {");
new vm.Script(worker, { filename: "worker.js" });
new vm.Script(read("google-sheets/Code.gs"), { filename: "google-sheets/Code.gs" });

assert.match(worker, /activeGrant\\(db, user\\.id\\)/, "Video endpoint tarif huquqini tekshirmaydi.");
assert.match(worker, /WHERE kling_task_id=\\? AND user_id=\\? AND task_type=\\?/, "Video task egasi tekshirilmaydi.");
assert.match(worker, /PAYME_CALLBACK_PASSWORD/, "Payme callback autentifikatsiyasi topilmadi.");
assert.match(worker, /INSERT OR IGNORE INTO plan_grants/, "Payme to‘lovidan tarif huquqi yaratilmaydi.");

const config = read("config.js");
assert.doesNotMatch(config, /service_role|KLING_API_KEY|PAYME_MERCHANT_SECRET|GOOGLE_SHEETS_WEBHOOK_SECRET/i, "Maxfiy kalit brauzer konfiguratsiyasida bo‘lishi mumkin.");

console.log("Video Studio static checks: PASS");
console.log("HTML IDs:", ids.length, "| frontend JS:", requiredScripts.length, "| Worker/Sheets syntax: PASS");
