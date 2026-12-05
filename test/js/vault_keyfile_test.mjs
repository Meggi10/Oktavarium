import test from "node:test";
import assert from "node:assert/strict";
import { generateKey } from "../../priv/static/assets/js/lib/crypto.js";
import { cliKeyfile, fromCliKeyfile, Vault } from "../../priv/static/assets/js/lib/keystore.js";

test("CLI keyfiles import both key roles and retain the actual Ed25519 pair", async () => {
  const vault = Vault.empty("local-test-password");
  for (const kind of ["signing", "auth"]) {
    const key = await generateKey(kind);
    const imported = await fromCliKeyfile(await cliKeyfile(key));
    assert.deepEqual(imported, { id: key.id, kind, private: key.private });
    assert.equal(vault.add(imported), true);
    assert.equal(vault.add({ ...imported, label: "duplicate" }), false);
  }
  assert.equal(vault.keys.length, 2);
  assert.equal(vault.keys[0].label, undefined);
});

test("CLI keyfiles reject a mismatched secret, unknown formats, and a conflicting key role", async () => {
  const first = await generateKey("signing");
  const second = await generateKey("signing");
  const file = await cliKeyfile(first);
  await assert.rejects(fromCliKeyfile({ ...file, private: second.private }), /tworzą pary/);
  await assert.rejects(fromCliKeyfile({ ...file, algo: "unknown" }), /formacie CLI/);
  await assert.rejects(fromCliKeyfile({ ...file, kind: "upload" }), /formacie CLI/);
  await assert.rejects(fromCliKeyfile({ ...file, private: "" }), /formacie CLI/);
  await assert.rejects(fromCliKeyfile(null), /formacie CLI/);

  const vault = Vault.empty("local-test-password");
  vault.add(first);
  assert.throws(() => vault.add({ ...first, kind: "auth" }), /inny rodzaj/);
  assert.deepEqual(vault.keys, [first]);
});
