import { endCurrentSession } from "../lib/api.js";
import { failure } from "../lib/failure.js";
import {
  backupOf,
  clearBlob,
  fromCliKeyfile,
  loadBlob,
  MIN_PASSPHRASE,
  restoreBackup,
  Vault,
  VaultChanged,
  type SealedVault,
  type VaultKey,
} from "../lib/keystore.js";
import {
  announceVaultReplacement,
  enterStudio,
  lockVault,
} from "../lib/local-state.js";
import {
  changePasswordDialog,
  confirmVaultRemoval,
  passwordInput,
  unlockDialog,
} from "../lib/vault-ui.js";
import { h, mount, field, notice, download } from "../lib/ui.js";
import { short } from "../lib/bytes.js";

const root = document.getElementById("app")!;
const params = new URLSearchParams(location.search);
const ref = params.get("ref");
const modes = {
  unlock: "Odblokuj klucze",
  restore: "Przywróć kopię",
  import: "Importuj klucze CLI",
  manage: "Zarządzaj skarbcem",
};
type Mode = keyof typeof modes;

const requestedMode = (["import", "manage", "restore"] as const).find((mode) =>
  params.has(mode),
);
const state = {
  mode: (requestedMode || "unlock") as Mode,
  stored: undefined as SealedVault | undefined,
  busy: false,
  error: null as string | null,
  status: null as string | null,
  restored: null as Vault | null,
  old: null as Vault | null,
  backupDownloaded: false,
  restoreFiles: [] as File[],
  importFiles: [] as File[],
  importRef: ref || "",
  imported: null as Vault | null,
};
root.classList.add("auth-app");

const headings: Record<Mode, { title: string; lead: string }> = {
  unlock: {
    title: "Odblokuj klucze",
    lead: "Podaj hasło, aby odblokować klucze w tej przeglądarce. Sesję do pisania otworzysz na forum.",
  },
  restore: {
    title: "Przywróć skarbiec",
    lead: "Wybierz zaszyfrowany plik i podaj hasło użyte do zapisania kopii.",
  },
  import: {
    title: "Importuj klucze z CLI",
    lead: "Wczytaj pliki .key z terminala do szyfrowanego skarbca w tej przeglądarce.",
  },
  manage: {
    title: "Zarządzaj skarbcem",
    lead: "Pobierz kopię, zmień hasło lub rozpocznij od nowa w tej przeglądarce.",
  },
};

function header() {
  const { title, lead } = headings[state.mode];
  return h(
    "header",
    { class: "auth-heading" },
    h("p", { class: "eyebrow" }, "Skarbiec"),
    h("h1", { id: "vault-heading", tabindex: "-1" }, title),
    h("p", { class: "lead" }, lead),
  );
}

function setMode(mode: Mode) {
  state.mode = mode;
  state.error = state.status = null;
  state.restored = state.old = state.imported = null;
  state.backupDownloaded = false;
  for (const name of ["restore", "import", "manage"]) params.delete(name);
  if (mode !== "unlock") params.set(mode, "1");
  history.replaceState(null, "", "/login" + (params.size ? "?" + params : ""));
}

function chooseMode(mode: Mode) {
  if (state.busy || mode === state.mode) return;
  setMode(mode);
  render();
  document.getElementById("mode-" + mode)?.focus();
}

const btn = (label: string, fn: () => unknown, id?: string) =>
  h(
    "button",
    {
      id,
      type: "button",
      class: "btn",
      disabled: state.busy,
      onclick: () => run(fn),
    },
    label,
  );

async function run(fn: () => unknown) {
  if (state.busy) return;
  const control = document.activeElement?.id;
  const mode = state.mode;
  state.busy = true;
  state.error = state.status = null;
  root.setAttribute("aria-busy", "true");
  try {
    await fn();
  } catch (error) {
    state.error = failure(error).message;
    if (error instanceof VaultChanged) {
      state.restored = state.old = state.imported = null;
      state.backupDownloaded = false;
      await loadBlob().then(
        (blob) => {
          state.stored = blob;
        },
        () => {},
      );
    }
  } finally {
    state.busy = false;
    root.removeAttribute("aria-busy");
    if (root.dataset.page === "login") {
      render();
      if (control || mode !== state.mode) {
        const next =
          mode === state.mode && control
            ? document.getElementById(control)
            : null;
        (next || document.getElementById("vault-heading"))?.focus();
      }
    }
  }
}

function render() {
  if (root.dataset.page !== "login") return;
  if (state.restored) return review();
  if (!state.stored && state.mode === "unlock") state.mode = "restore";
  mount(
    root,
    header(),
    h(
      "div",
      { class: "auth-modes", role: "group", "aria-label": "Dostęp do skarbca" },
      (Object.keys(modes) as Mode[])
        .filter((mode) => state.stored || mode !== "unlock")
        .map((mode) =>
          h(
            "button",
            {
              id: "mode-" + mode,
              type: "button",
              "aria-pressed": String(state.mode === mode),
              onclick: () => chooseMode(mode),
            },
            modes[mode],
          ),
        ),
    ),
    state.error && notice(state.error, "bad"),
    state.status && notice(state.status, "ok"),
    {
      unlock: () => accessForm(false),
      restore: () => accessForm(true),
      import: importForm,
      manage: management,
    }[state.mode](),
    h(
      "div",
      { class: "actions auth-links" },
      h("a", { class: "text-link", href: "/studio" }, "Przeglądaj bez kluczy"),
      h("a", { class: "text-link", href: "/join" }, "Załóż tożsamość"),
    ),
  );
}

function fileInput(
  id: string,
  accept: string,
  stored: File[],
  choose: (files: File[]) => void,
  multiple = false,
): HTMLInputElement {
  const input: HTMLInputElement = h("input", {
    id,
    type: "file",
    accept,
    multiple,
    required: true,
    onchange: () => choose(Array.from(input.files || [])),
  });
  if (stored.length) {
    const transfer = new DataTransfer();
    for (const file of stored) transfer.items.add(file);
    input.files = transfer.files;
  }
  return input;
}

async function readJson(file: File, limit: number, sizeError: string) {
  if (file.size > limit) throw new Error(sizeError);
  try {
    return JSON.parse(await file.text()) as unknown;
  } catch {
    throw new Error("Plik nie jest poprawnym JSON-em.");
  }
}

function accessForm(restoring: boolean) {
  const pass = passwordInput("pass");
  const backup = restoring
    ? fileInput(
        "backup",
        "application/json,.json",
        state.restoreFiles,
        (files) => {
          state.restoreFiles = files;
        },
      )
    : null;

  return h(
    "form",
    {
      class: "stack",
      id: restoring ? "restore-check" : "unlock-vault",
      onsubmit: (event) => {
        event.preventDefault();
        run(async () => {
          const secret = pass.value;
          pass.value = "";
          if (!restoring) {
            const vault = await Vault.unlock(secret);
            await enterStudio(
              vault,
              ref || vault.keys.find((key) => key.identity)?.identity,
            );
            return;
          }

          const file = backup?.files?.[0];
          if (!file) throw new Error("Wybierz zaszyfrowaną kopię.");
          const data = await readJson(
            file,
            5 * 1024 * 1024,
            "Kopia może mieć najwyżej 5 MiB.",
          );
          state.restored = await restoreBackup(data, secret, state.stored);
        });
      },
    },
    backup && field("Zaszyfrowana kopia", backup),
    field(restoring ? "Hasło kopii" : "Hasło skarbca", pass),
    h(
      "button",
      { type: "submit", class: "btn primary", disabled: state.busy },
      restoring ? "Sprawdź kopię bez zastępowania" : "Odblokuj lokalnie",
    ),
    !restoring &&
      h(
        "a",
        {
          class: "text-link",
          href: "/login?manage=1",
          onclick: (event) => {
            if (
              event.metaKey ||
              event.ctrlKey ||
              event.shiftKey ||
              event.altKey
            )
              return;
            event.preventDefault();
            chooseMode("manage");
          },
        },
        "Nie pamiętam hasła",
      ),
  );
}

async function readCliKeys(files: File[]) {
  const keys: VaultKey[] = [];
  for (const file of files) {
    try {
      const data = await readJson(
        file,
        8192,
        "Plik klucza może mieć najwyżej 8 KiB.",
      );
      const key = await fromCliKeyfile(data);
      keys.push({ ...key, label: file.name.slice(0, 80) });
    } catch (error) {
      throw new Error(file.name + " — " + failure(error).message);
    }
  }
  return keys;
}

function importForm() {
  if (state.imported) {
    const vault = state.imported;
    return h(
      "section",
      { class: "panel vault-management" },
      h("h2", {}, "Użyj zaimportowanych kluczy"),
      h(
        "p",
        {},
        "Do podpisywania wybierz profil w Pracowni. Do pisania na forum użyj aktywnego klucza autoryzacji tej tożsamości.",
      ),
      h(
        "div",
        { class: "actions" },
        btn("Otwórz w Pracowni", () =>
          enterStudio(vault, state.importRef.trim().replace(/^@/, "") || null),
        ),
        h("a", { class: "btn", href: "/forum" }, "Przejdź do forum"),
        btn("Importuj kolejne pliki", () => {
          state.imported = null;
        }),
      ),
    );
  }

  const fresh = !state.stored;
  const files = fileInput(
    "cli-keys",
    ".key,.json,application/json",
    state.importFiles,
    (chosen) => {
      state.importFiles = chosen;
    },
    true,
  );
  const pass = passwordInput("import-pass", fresh);
  const repeat = fresh ? passwordInput("import-repeat", true) : null;
  const target = h("input", {
    id: "import-ref",
    value: state.importRef,
    autocomplete: "off",
    placeholder: "@uchwyt lub ID",
    oninput: (event) => {
      state.importRef = event.target.value;
    },
  });

  return h(
    "form",
    {
      id: "import-cli-keys",
      class: "stack",
      onsubmit: (event) => {
        event.preventDefault();
        run(async () => {
          const secret = pass.value;
          if (repeat && repeat.value !== secret)
            throw new Error("Nowe hasła się różnią.");
          pass.value = "";
          if (repeat) repeat.value = "";
          const selected = Array.from(files.files || []);
          if (!selected.length)
            throw new Error("Wybierz co najmniej jeden plik klucza.");
          const keys = await readCliKeys(selected);
          const vault = fresh
            ? Vault.empty(secret)
            : await Vault.unlock(secret);
          let added = 0;
          for (const key of keys) {
            if (vault.add(key)) added += 1;
          }
          if (added) state.stored = await vault.save();
          state.imported = vault;
          state.importFiles = [];
          state.status = added
            ? "Klucze z CLI zapisano w lokalnym skarbcu."
            : "Wybrane klucze są już w skarbcu.";
        });
      },
    },
    field(
      "Pliki kluczy CLI",
      files,
      "Możesz wybrać klucz sygnowania i klucz autoryzacji jednocześnie.",
    ),
    field("Profil do otwarcia w Pracowni (opcjonalnie)", target),
    field(
      fresh ? "Nowe hasło skarbca" : "Obecne hasło skarbca",
      pass,
      fresh ? "Co najmniej " + MIN_PASSPHRASE + " znaków." : null,
    ),
    repeat && field("Powtórz nowe hasło", repeat),
    h(
      "button",
      { type: "submit", class: "btn primary", disabled: state.busy },
      "Dodaj klucze do skarbca",
    ),
  );
}

function downloadBackup(blob: SealedVault) {
  download("oktavarium-kopia-skarbca.json", backupOf(blob));
}

function management() {
  const stored = state.stored;
  return h(
    "section",
    { class: "panel vault-management" },
    h("h2", {}, "Skarbiec w tej przeglądarce"),
    stored
      ? h(
          "div",
          { class: "stack" },
          h(
            "p",
            {},
            "Zaszyfrowaną kopię możesz pobrać także wtedy, gdy skarbiec jest zablokowany.",
          ),
          h(
            "div",
            { class: "actions" },
            btn(
              "Pobierz zaszyfrowaną kopię",
              () => downloadBackup(stored),
              "download-current-vault",
            ),
            btn(
              "Zmień hasło",
              async () => {
                const change = await changePasswordDialog();
                if (!change) return;
                const vault = await Vault.unlock(change.current);
                state.stored = await vault.changePassphrase(change.next);
                announceVaultReplacement();
                state.status =
                  "Hasło zmienione. Pobierz nową kopię. Starsze kopie otworzysz hasłami użytymi przy ich zapisie.";
              },
              "change-vault-password",
            ),
          ),
          h(
            "details",
            { class: "danger" },
            h("summary", {}, "Zapomniane hasło i nowy skarbiec"),
            h(
              "p",
              {},
              "Do odszyfrowania tych kluczy potrzebujesz hasła. Jeśli masz pliki CLI albo kopię z hasłem, które znasz, możesz użyć ich po usunięciu lokalnego skarbca.",
            ),
            btn(
              "Usuń skarbiec z tej przeglądarki",
              async () => {
                if (!(await confirmVaultRemoval())) return;
                await clearBlob(stored);
                lockVault();
                announceVaultReplacement();
                state.stored = undefined;
                setMode("import");
                state.status =
                  "Lokalny skarbiec usunięto. Wczytaj klucze z CLI, przywróć kopię albo załóż tożsamość.";
              },
              "remove-local-vault",
            ),
          ),
        )
      : h(
          "p",
          {},
          "W tej przeglądarce nie ma zapisanego skarbca. Możesz przywrócić kopię lub zaimportować pliki CLI.",
        ),
    h(
      "div",
      { class: "vault-session" },
      h("h2", {}, "Sesja serwerowa"),
      h(
        "p",
        {},
        "Sesja służy do pisania na forum i przesyłania plików. Zakończ ją tutaj, gdy chcesz zalogować się innym kluczem autoryzacji.",
      ),
      btn(
        "Zakończ sesję serwerową",
        async () => {
          state.status = (await endCurrentSession())
            ? "Sesja serwerowa zakończona."
            : "Nie ma aktywnej sesji serwerowej.";
        },
        "end-vault-session",
      ),
    ),
  );
}

function review() {
  const restored = state.restored!;
  const stored = state.stored;
  const risk = h("input", { id: "restore-risk", type: "checkbox" });
  const typed = h("input", {
    id: "restore-confirm",
    autocomplete: "off",
    required: true,
  });
  const copy = h("input", {
    id: "old-backup-saved",
    type: "checkbox",
    disabled: !state.backupDownloaded,
  });
  const lost = state.old?.keys.filter((key) => !restored.get(key.id)) || [];
  const validation = h("div", {});

  mount(
    root,
    header(),
    state.error && notice(state.error, "bad"),
    h(
      "section",
      { class: "panel" },
      h("h2", {}, "Kopia została sprawdzona"),
      h("p", {}, "Liczba kluczy w kopii " + restored.keys.length),
      h(
        "ul",
        { class: "res-list" },
        restored.keys.map((key) =>
          h(
            "li",
            {},
            key.kind === "signing" ? "Sygnowanie" : "Autoryzacja",
            h("code", {}, key.id),
          ),
        ),
      ),
      stored &&
        notice(
          state.old
            ? lost.length
              ? "Po zastąpieniu zabraknie kluczy " +
                lost.map((key) => key.label || short(key.id)).join(", ") +
                "."
              : "W kopii są wszystkie porównane klucze."
            : "Możesz odblokować obecny skarbiec, aby porównać klucze przed zastąpieniem.",
          "warn",
        ),
      stored &&
        h(
          "div",
          { class: "actions" },
          btn("Pobierz kopię obecnego skarbca", () => {
            downloadBackup(stored);
            state.backupDownloaded = true;
          }),
          !state.old &&
            btn("Odblokuj obecny skarbiec do porównania", async () => {
              state.old = (await unlockDialog()) || null;
            }),
        ),
    ),
    h(
      "form",
      {
        id: "restore-review",
        class: "stack",
        onsubmit: (event) => {
          event.preventDefault();
          if (stored && typed.value !== "ZASTĄP") {
            validation.replaceChildren(
              notice("Wpisz ZASTĄP, aby potwierdzić zastąpienie.", "bad"),
            );
            return;
          }
          if (stored && !risk.checked && !copy.checked) {
            validation.replaceChildren(
              notice("Potwierdź zapis kopii albo ryzyko utraty kluczy.", "bad"),
            );
            return;
          }
          run(async () => {
            await restored.save();
            if (stored) announceVaultReplacement();
            await enterStudio(
              restored,
              ref ||
                restored.keys.find((key) => key.identity)?.identity ||
                null,
            );
          });
        },
      },
      stored &&
        h(
          "label",
          { class: "check" },
          copy,
          " Zapisano kopię obecnego skarbca w bezpiecznym miejscu.",
        ),
      stored &&
        h(
          "label",
          { class: "check" },
          risk,
          " Rozumiem ryzyko utraty kluczy, których brakuje w przywracanej kopii.",
        ),
      stored && field("Wpisz ZASTĄP, aby potwierdzić", typed),
      validation,
      h(
        "div",
        { class: "actions" },
        h(
          "button",
          {
            id: "restore-save",
            type: "submit",
            class: stored ? "btn danger" : "btn primary",
            disabled: state.busy,
          },
          stored ? "Zastąp lokalny skarbiec" : "Zapisz skarbiec lokalnie",
        ),
        btn("Anuluj", () => {
          state.restored = state.old = null;
          state.backupDownloaded = false;
        }),
      ),
    ),
  );
}

loadBlob()
  .then((blob) => {
    state.stored = blob;
    render();
  })
  .catch((error) =>
    mount(root, header(), notice(failure(error).message, "bad")),
  );
