import { login } from "../lib/api.js";
import { short } from "../lib/bytes.js";
import { failure } from "../lib/failure.js";
import type { VaultKey } from "../lib/keystore.js";
import { field, h, modal } from "../lib/ui.js";
import { unlockDialog } from "../lib/vault-ui.js";

const button = document.querySelector<HTMLButtonElement>("#forum-login");
const error = document.getElementById("forum-login-error");

if (button && error) {
  button.disabled = false;
  button.addEventListener("click", () => signIn(button, error));
}

async function signIn(button: HTMLButtonElement, error: HTMLElement) {
  button.disabled = true;
  error.className = "";
  error.textContent = "";

  try {
    const vault = await unlockDialog();
    if (!vault) return;

    const keys = vault.ofKind("auth");
    if (!keys.length) {
      throw new Error(
        "Przywróć kopię z kluczem autoryzacji lub dodaj klucz w Pracowni.",
      );
    }

    const key = keys.length === 1 ? keys[0] : await chooseKey(keys);
    if (!key) return;

    await login(key);
    location.reload();
  } catch (cause) {
    error.className = "notice bad";
    error.textContent = failure(cause).message;
  } finally {
    button.disabled = false;
    button.focus();
  }
}

function chooseKey(keys: VaultKey[]) {
  return modal<VaultKey>("Wybierz klucz autoryzacji", (box, done) => {
    const select: HTMLSelectElement = h(
      "select",
      {},
      keys.map((key) =>
        h(
          "option",
          { value: key.id },
          [key.label, short(key.id)].filter(Boolean).join(" · "),
        ),
      ),
    );

    box.append(
      h(
        "form",
        {
          class: "stack",
          onsubmit: (event: SubmitEvent) => {
            event.preventDefault();
            done(keys.find((key) => key.id === select.value) || false);
          },
        },
        field("Klucz", select),
        h("button", { type: "submit", class: "btn primary" }, "Zaloguj"),
      ),
    );
  });
}
