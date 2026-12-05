import { failure } from "./failure.js";
import { MIN_PASSPHRASE, Vault, hasVault } from "./keystore.js";
import { h, field, notice, modal } from "./ui.js";
function passwordInput(id, fresh = false) {
  return h("input", {
    id,
    type: "password",
    required: true,
    minlength: fresh ? MIN_PASSPHRASE : void 0,
    autocomplete: fresh ? "new-password" : "current-password",
  });
}
async function unlockDialog() {
  if (!(await hasVault()))
    return modal("Brak skarbca w tej przegl\u0105darce", (box, done) => {
      box.append(
        h(
          "p",
          {},
          "Przywr\xF3\u0107 zaszyfrowan\u0105 kopi\u0119, wczytaj pliki z CLI albo utw\xF3rz to\u017Csamo\u015B\u0107.",
        ),
        h(
          "div",
          { class: "actions" },
          h(
            "a",
            { class: "btn", href: "/login?restore=1" },
            "Przywr\xF3\u0107 kopi\u0119",
          ),
          h(
            "a",
            { class: "btn", href: "/login?import=1" },
            "Importuj klucze CLI",
          ),
          h(
            "a",
            { class: "text-link", href: "/join" },
            "Za\u0142\xF3\u017C to\u017Csamo\u015B\u0107",
          ),
          h(
            "button",
            { class: "btn", type: "button", onclick: () => done(false) },
            "Wr\xF3\u0107 do odczytu",
          ),
        ),
      );
    });
  return modal("Odblokuj klucze lokalnie", (box, done) => {
    const pass = passwordInput("unlock-pass");
    const error = h("div", { "aria-live": "polite" });
    const submit = h(
      "button",
      { type: "submit", class: "btn primary" },
      "Odblokuj",
    );
    box.append(
      h("p", {}, "Has\u0142o odszyfrowuje skarbiec na tym urz\u0105dzeniu."),
      h(
        "form",
        {
          class: "stack",
          onsubmit: async (event) => {
            event.preventDefault();
            if (submit.disabled) return;
            submit.disabled = true;
            try {
              const vault = await Vault.unlock(pass.value);
              pass.value = "";
              done(vault);
            } catch (err) {
              error.replaceChildren(notice(failure(err).message, "bad"));
              submit.disabled = false;
            }
          },
        },
        field("Has\u0142o skarbca", pass),
        error,
        submit,
      ),
      h(
        "div",
        { class: "actions" },
        h(
          "a",
          { class: "text-link", href: "/login?restore=1" },
          "Przywr\xF3\u0107 kopi\u0119",
        ),
        h(
          "a",
          { class: "text-link", href: "/login?manage=1" },
          "Problemy z has\u0142em",
        ),
      ),
    );
  });
}
function changePasswordDialog() {
  return modal("Zmie\u0144 has\u0142o skarbca", (box, done) => {
    const current = passwordInput("old-vault-pass");
    const next = passwordInput("new-vault-pass", true);
    const repeat = passwordInput("repeat-vault-pass", true);
    const error = h("div", {});
    box.append(
      h(
        "form",
        {
          id: "vault-change-password",
          class: "stack",
          onsubmit: (event) => {
            event.preventDefault();
            if (next.value !== repeat.value) {
              error.replaceChildren(
                notice("Nowe has\u0142a si\u0119 r\xF3\u017Cni\u0105.", "bad"),
              );
              return;
            }
            const change = { current: current.value, next: next.value };
            current.value = next.value = repeat.value = "";
            done(change);
          },
        },
        field("Obecne has\u0142o", current),
        field(
          "Nowe has\u0142o",
          next,
          "Co najmniej " + MIN_PASSPHRASE + " znak\xF3w.",
        ),
        field("Powt\xF3rz nowe has\u0142o", repeat),
        error,
        h(
          "button",
          { type: "submit", class: "btn primary" },
          "Zapisz nowe has\u0142o",
        ),
      ),
    );
  });
}
function confirmVaultRemoval() {
  return modal("Usun\u0105\u0107 lokalny skarbiec?", (box, done) => {
    const confirmation = h("input", {
      id: "vault-remove-confirm",
      autocomplete: "off",
      required: true,
      oninput: () => {
        remove.disabled = confirmation.value.trim() !== "USU\u0143";
      },
    });
    const remove = h(
      "button",
      {
        id: "vault-remove-submit",
        type: "submit",
        class: "btn danger",
        disabled: true,
      },
      "Usu\u0144 skarbiec",
    );
    box.append(
      h(
        "p",
        {},
        "Stracisz klucze zapisane tylko w tym skarbcu. Dost\u0119p odzyskasz z posiadanych plik\xF3w kluczy lub z kopii, do kt\xF3rej znasz has\u0142o.",
      ),
      h(
        "form",
        {
          class: "stack",
          onsubmit: (event) => {
            event.preventDefault();
            if (confirmation.value.trim() === "USU\u0143") done(true);
          },
        },
        field("Wpisz USU\u0143, aby potwierdzi\u0107", confirmation),
        h(
          "div",
          { class: "actions" },
          h(
            "button",
            { type: "button", class: "btn", onclick: () => done(false) },
            "Anuluj",
          ),
          remove,
        ),
      ),
    );
  });
}
export {
  changePasswordDialog,
  confirmVaultRemoval,
  passwordInput,
  unlockDialog,
};
