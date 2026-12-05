import { login } from "../lib/api.js";
import { short } from "../lib/bytes.js";
import { failure } from "../lib/failure.js";
import { field, h, modal } from "../lib/ui.js";
import { unlockDialog } from "../lib/vault-ui.js";
const button = document.querySelector("#forum-login");
const error = document.getElementById("forum-login-error");
if (button && error) {
  button.disabled = false;
  button.addEventListener("click", () => signIn(button, error));
}
async function signIn(button2, error2) {
  button2.disabled = true;
  error2.className = "";
  error2.textContent = "";
  try {
    const vault = await unlockDialog();
    if (!vault) return;
    const keys = vault.ofKind("auth");
    if (!keys.length) {
      throw new Error(
        "Przywr\xF3\u0107 kopi\u0119 z kluczem autoryzacji lub dodaj klucz w Pracowni.",
      );
    }
    const key = keys.length === 1 ? keys[0] : await chooseKey(keys);
    if (!key) return;
    await login(key);
    location.reload();
  } catch (cause) {
    error2.className = "notice bad";
    error2.textContent = failure(cause).message;
  } finally {
    button2.disabled = false;
    button2.focus();
  }
}
function chooseKey(keys) {
  return modal("Wybierz klucz autoryzacji", (box, done) => {
    const select = h(
      "select",
      {},
      keys.map((key) =>
        h(
          "option",
          { value: key.id },
          [key.label, short(key.id)].filter(Boolean).join(" \xB7 "),
        ),
      ),
    );
    box.append(
      h(
        "form",
        {
          class: "stack",
          onsubmit: (event) => {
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
