import { failure } from "./failure.js";
import { MIN_PASSPHRASE, Vault, hasVault } from "./keystore.js";
import { h, field, notice, modal } from "./ui.js";

export function passwordInput(id: string, fresh = false): HTMLInputElement {
  return h("input", {
    id,
    type: "password",
    required: true,
    minlength: fresh ? MIN_PASSPHRASE : undefined,
    autocomplete: fresh ? "new-password" : "current-password",
  });
}

export async function unlockDialog(): Promise<Vault | false> {
  if (!(await hasVault()))
    return modal<Vault | false>(
      "Brak skarbca w tej przeglądarce",
      (box, done) => {
        box.append(
          h(
            "p",
            {},
            "Przywróć zaszyfrowaną kopię, wczytaj pliki z CLI albo utwórz tożsamość.",
          ),
          h(
            "div",
            { class: "actions" },
            h(
              "a",
              { class: "btn", href: "/login?restore=1" },
              "Przywróć kopię",
            ),
            h(
              "a",
              { class: "btn", href: "/login?import=1" },
              "Importuj klucze CLI",
            ),
            h("a", { class: "text-link", href: "/join" }, "Załóż tożsamość"),
            h(
              "button",
              { class: "btn", type: "button", onclick: () => done(false) },
              "Wróć do odczytu",
            ),
          ),
        );
      },
    );
  return modal<Vault | false>("Odblokuj klucze lokalnie", (box, done) => {
    const pass = passwordInput("unlock-pass");
    const error = h("div", { "aria-live": "polite" });
    const submit = h(
      "button",
      { type: "submit", class: "btn primary" },
      "Odblokuj",
    );
    box.append(
      h("p", {}, "Hasło odszyfrowuje skarbiec na tym urządzeniu."),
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
        field("Hasło skarbca", pass),
        error,
        submit,
      ),
      h(
        "div",
        { class: "actions" },
        h(
          "a",
          { class: "text-link", href: "/login?restore=1" },
          "Przywróć kopię",
        ),
        h(
          "a",
          { class: "text-link", href: "/login?manage=1" },
          "Problemy z hasłem",
        ),
      ),
    );
  });
}

export function changePasswordDialog() {
  return modal<{ current: string; next: string }>(
    "Zmień hasło skarbca",
    (box, done) => {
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
                error.replaceChildren(notice("Nowe hasła się różnią.", "bad"));
                return;
              }
              const change = { current: current.value, next: next.value };
              current.value = next.value = repeat.value = "";
              done(change);
            },
          },
          field("Obecne hasło", current),
          field(
            "Nowe hasło",
            next,
            "Co najmniej " + MIN_PASSPHRASE + " znaków.",
          ),
          field("Powtórz nowe hasło", repeat),
          error,
          h(
            "button",
            { type: "submit", class: "btn primary" },
            "Zapisz nowe hasło",
          ),
        ),
      );
    },
  );
}

export function confirmVaultRemoval() {
  return modal<boolean>("Usunąć lokalny skarbiec?", (box, done) => {
    const confirmation = h("input", {
      id: "vault-remove-confirm",
      autocomplete: "off",
      required: true,
      oninput: () => {
        remove.disabled = confirmation.value.trim() !== "USUŃ";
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
      "Usuń skarbiec",
    );
    box.append(
      h(
        "p",
        {},
        "Stracisz klucze zapisane tylko w tym skarbcu. Dostęp odzyskasz z posiadanych plików kluczy lub z kopii, do której znasz hasło.",
      ),
      h(
        "form",
        {
          class: "stack",
          onsubmit: (event) => {
            event.preventDefault();
            if (confirmation.value.trim() === "USUŃ") done(true);
          },
        },
        field("Wpisz USUŃ, aby potwierdzić", confirmation),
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
