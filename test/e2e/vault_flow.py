"""Local vault and CLI recovery flow on a running development instance.

Creates an unlisted test identity via Mix. Run from the project root with
Playwright and Chromium available. BROWSER_EXECUTABLE may point to Chromium.

    python3 test/e2e/vault_flow.py http://localhost:4000
"""

import argparse
import json
import os
from pathlib import Path
import subprocess
import tempfile
import uuid

from playwright.sync_api import expect, sync_playwright


OLD_PASSWORD = "haslo kopii testowej"
NEW_PASSWORD = "nowe haslo lokalnego testu"


def cli(*args):
    return subprocess.check_output(["mix", *map(str, args)], text=True)


def create_identity(directory, base):
    founder, auth = directory / "founder.key", directory / "auth.key"
    genesis = directory / "genesis.json"
    cli("oktavarium.key.gen", "--out", founder)
    cli("oktavarium.key.gen", "--kind", "auth", "--out", auth)
    founder_id = json.loads(founder.read_text())["public"]
    auth_id = json.loads(auth.read_text())["public"]
    handle = "vault-" + uuid.uuid4().hex[:12]
    cli(
        "oktavarium.identity.create",
        "--key", founder,
        "--kind", "person",
        "--visibility", "unlisted",
        "--handle", handle,
        "--auth-key", auth_id,
        "--out", genesis,
    )
    cli("oktavarium.submit", "--url", base, genesis)
    return handle, founder_id, [str(founder), str(auth)]


def vault_exists(page):
    return page.evaluate("""async () => {
      const { hasVault } = await import('/assets/js/lib/keystore.js');
      return hasVault();
    }""")


def check_password(page, password):
    return page.evaluate("""async (password) => {
      const { Vault, WrongPassphrase } = await import('/assets/js/lib/keystore.js');
      try {
        const vault = await Vault.unlock(password);
        return vault.keys.map(key => key.kind).sort();
      } catch (error) {
        if (error instanceof WrongPassphrase) return false;
        throw error;
      }
    }""", password)


def snapshot(page, password):
    page.evaluate("""async (password) => {
      const { Vault } = await import('/assets/js/lib/keystore.js');
      window.staleVault = await Vault.unlock(password);
    }""", password)


def stale_save_is_rejected(page):
    assert page.evaluate("""async () => {
      const { VaultChanged } = await import('/assets/js/lib/keystore.js');
      try {
        await window.staleVault.save();
        return false;
      } catch (error) {
        return error instanceof VaultChanged;
      }
    }""")


def run(base, directory):
    handle, founder_id, sources = create_identity(directory, base)
    bad_file = directory / "invalid.key"
    bad_file.write_text('{"v":1,"kind":"auth"}')
    backup = directory / "vault-backup.json"
    with sync_playwright() as pw:
        executable = os.environ.get("BROWSER_EXECUTABLE")
        browser = pw.chromium.launch(
            executable_path=executable,
            headless=True,
            downloads_path=directory.resolve(),
        )
        context = browser.new_context(accept_downloads=True)
        studio = context.new_page()
        local_requests = []
        studio.on("request", lambda req: local_requests.append(req.url) if "/api/" in req.url else None)
        studio.goto(base + "/login?import=1")

        studio.set_input_files("#cli-keys", [sources[0], str(bad_file)])
        studio.fill("#import-pass", OLD_PASSWORD)
        studio.fill("#import-repeat", OLD_PASSWORD)
        studio.get_by_role("button", name="Dodaj klucze do skarbca").click()
        expect(studio.locator(".notice.bad")).to_contain_text("invalid.key")
        assert not vault_exists(studio)

        studio.set_input_files("#cli-keys", sources)
        studio.fill("#import-ref", "@" + handle)
        studio.fill("#import-pass", OLD_PASSWORD)
        studio.fill("#import-repeat", OLD_PASSWORD)
        studio.get_by_role("button", name="Dodaj klucze do skarbca").click()
        expect(studio.locator(".notice.ok")).to_contain_text("zapisano")
        assert not local_requests
        assert check_password(studio, OLD_PASSWORD) == ["auth", "signing"]
        snapshot(studio, OLD_PASSWORD)
        studio.get_by_role("button", name="Otwórz w Pracowni").click()
        expect(studio.locator(".studio-owner")).to_contain_text("@" + handle)
        expect(studio.locator("#signer")).to_have_value(founder_id)

        manager = context.new_page()
        manager.goto(base + "/login?manage=1&ref=" + handle)
        with manager.expect_download() as downloaded:
            manager.locator("#download-current-vault").click()
        downloaded.value.save_as(backup)
        saved = json.loads(backup.read_text())
        assert saved["oktavarium"] == "vault-backup"
        assert saved["vault"]["kdf"] == "pbkdf2-sha256"
        for source in sources:
            assert json.loads(Path(source).read_text())["private"] not in backup.read_text()

        manager.locator("#change-vault-password").click()
        manager.fill("#old-vault-pass", OLD_PASSWORD)
        manager.fill("#new-vault-pass", NEW_PASSWORD)
        manager.fill("#repeat-vault-pass", NEW_PASSWORD)
        manager.get_by_role("button", name="Zapisz nowe hasło").click()
        expect(manager.locator(".notice.ok")).to_contain_text("Hasło zmienione")
        expect(studio.locator("#signer")).to_have_count(0)
        stale_save_is_rejected(studio)
        assert check_password(manager, OLD_PASSWORD) is False
        assert check_password(manager, NEW_PASSWORD) == ["auth", "signing"]

        forum = context.new_page()
        forum.goto(base + "/forum/nowy")
        forum.locator("#forum-login").click()
        forum.fill("#unlock-pass", NEW_PASSWORD)
        forum.get_by_role("button", name="Odblokuj", exact=True).click()
        expect(forum.locator("#forum-topic-form")).to_be_visible()
        expect(forum.locator("#topic_author_id option")).to_have_text("@" + handle)
        assert forum.request.get(base + "/api/me").ok

        snapshot(studio, NEW_PASSWORD)
        manager.get_by_text("Zapomniane hasło i nowy skarbiec", exact=True).click()
        manager.locator("#remove-local-vault").click()
        expect(manager.locator("#vault-remove-submit")).to_be_disabled()
        manager.fill("#vault-remove-confirm", "USUN")
        expect(manager.locator("#vault-remove-submit")).to_be_disabled()
        manager.get_by_role("button", name="Anuluj", exact=True).click()
        assert vault_exists(manager)

        disclosure = manager.get_by_text("Zapomniane hasło i nowy skarbiec", exact=True)
        if disclosure.locator("..").get_attribute("open") is None:
            disclosure.click()
        manager.locator("#remove-local-vault").click()
        manager.fill("#vault-remove-confirm", "USUŃ")
        manager.locator("#vault-remove-submit").click()
        expect(manager.locator("#import-cli-keys")).to_be_visible()
        assert not vault_exists(manager)
        stale_save_is_rejected(studio)
        assert forum.request.get(base + "/api/me").ok

        manager.locator("#mode-manage").click()
        manager.locator("#end-vault-session").click()
        expect(manager.locator(".notice.ok")).to_contain_text("zakończona")
        assert forum.request.get(base + "/api/me").status == 401

        manager.locator("#mode-restore").click()
        manager.set_input_files("#backup", str(backup))
        manager.fill("#pass", OLD_PASSWORD)
        manager.get_by_role("button", name="Sprawdź kopię bez zastępowania").click()
        expect(manager.get_by_text("Kopia została sprawdzona")).to_be_visible()
        manager.locator("#restore-save").click()
        expect(manager.locator(".studio-owner")).to_contain_text("@" + handle)
        expect(manager.locator("#signer")).to_have_value(founder_id)
        assert check_password(manager, OLD_PASSWORD) == ["auth", "signing"]
        browser.close()

    print("OK: import z CLI, kopia, zmiana hasła, współbieżność kart, forum, reset i przywrócenie")


if __name__ == "__main__":
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument("base", nargs="?", default="http://localhost:4000")
    with tempfile.TemporaryDirectory(prefix="oktavarium-vault-") as temp:
        run(args.parse_args().base.rstrip("/"), Path(temp))
