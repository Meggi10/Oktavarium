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
const root = document.getElementById("app");
const params = new URLSearchParams(location.search);
const ref = params.get("ref");
const modes = {
  unlock: "Odblokuj klucze",
  restore: "Przywr\xF3\u0107 kopi\u0119",
  import: "Importuj klucze CLI",
  manage: "Zarz\u0105dzaj skarbcem",
};
const requestedMode = ["import", "manage", "restore"].find((mode) =>
  params.has(mode),
);
const state = {
  mode: requestedMode || "unlock",
  stored: void 0,
  busy: false,
  error: null,
  status: null,
  restored: null,
  old: null,
  backupDownloaded: false,
  restoreFiles: [],
  importFiles: [],
  importRef: ref || "",
  imported: null,
};
root.classList.add("auth-app");
const headings = {
  unlock: {
    title: "Odblokuj klucze",
    lead: "Podaj has\u0142o, aby odblokowa\u0107 klucze w tej przegl\u0105darce. Sesj\u0119 do pisania otworzysz na forum.",
  },
  restore: {
    title: "Przywr\xF3\u0107 skarbiec",
    lead: "Wybierz zaszyfrowany plik i podaj has\u0142o u\u017Cyte do zapisania kopii.",
  },
  import: {
    title: "Importuj klucze z CLI",
    lead: "Wczytaj pliki .key z terminala do szyfrowanego skarbca w tej przegl\u0105darce.",
  },
  manage: {
    title: "Zarz\u0105dzaj skarbcem",
    lead: "Pobierz kopi\u0119, zmie\u0144 has\u0142o lub rozpocznij od nowa w tej przegl\u0105darce.",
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
function setMode(mode) {
  state.mode = mode;
  state.error = state.status = null;
  state.restored = state.old = state.imported = null;
  state.backupDownloaded = false;
  for (const name of ["restore", "import", "manage"]) params.delete(name);
  if (mode !== "unlock") params.set(mode, "1");
  history.replaceState(null, "", "/login" + (params.size ? "?" + params : ""));
}
function chooseMode(mode) {
  if (state.busy || mode === state.mode) return;
  setMode(mode);
  render();
  document.getElementById("mode-" + mode)?.focus();
}
const btn = (label, fn, id) =>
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
async function run(fn) {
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
      {
        class: "auth-modes",
        role: "group",
        "aria-label": "Dost\u0119p do skarbca",
      },
      Object.keys(modes)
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
      h(
        "a",
        { class: "text-link", href: "/studio" },
        "Przegl\u0105daj bez kluczy",
      ),
      h(
        "a",
        { class: "text-link", href: "/join" },
        "Za\u0142\xF3\u017C to\u017Csamo\u015B\u0107",
      ),
    ),
  );
}
function fileInput(id, accept, stored, choose, multiple = false) {
  const input = h("input", {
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
async function readJson(file, limit, sizeError) {
  if (file.size > limit) throw new Error(sizeError);
  try {
    return JSON.parse(await file.text());
  } catch {
    throw new Error("Plik nie jest poprawnym JSON-em.");
  }
}
function accessForm(restoring) {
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
          if (!file) throw new Error("Wybierz zaszyfrowan\u0105 kopi\u0119.");
          const data = await readJson(
            file,
            5 * 1024 * 1024,
            "Kopia mo\u017Ce mie\u0107 najwy\u017Cej 5 MiB.",
          );
          state.restored = await restoreBackup(data, secret, state.stored);
        });
      },
    },
    backup && field("Zaszyfrowana kopia", backup),
    field(restoring ? "Has\u0142o kopii" : "Has\u0142o skarbca", pass),
    h(
      "button",
      { type: "submit", class: "btn primary", disabled: state.busy },
      restoring
        ? "Sprawd\u017A kopi\u0119 bez zast\u0119powania"
        : "Odblokuj lokalnie",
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
        "Nie pami\u0119tam has\u0142a",
      ),
  );
}
async function readCliKeys(files) {
  const keys = [];
  for (const file of files) {
    try {
      const data = await readJson(
        file,
        8192,
        "Plik klucza mo\u017Ce mie\u0107 najwy\u017Cej 8 KiB.",
      );
      const key = await fromCliKeyfile(data);
      keys.push({ ...key, label: file.name.slice(0, 80) });
    } catch (error) {
      throw new Error(file.name + " \u2014 " + failure(error).message);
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
      h("h2", {}, "U\u017Cyj zaimportowanych kluczy"),
      h(
        "p",
        {},
        "Do podpisywania wybierz profil w Pracowni. Do pisania na forum u\u017Cyj aktywnego klucza autoryzacji tej to\u017Csamo\u015Bci.",
      ),
      h(
        "div",
        { class: "actions" },
        btn("Otw\xF3rz w Pracowni", () =>
          enterStudio(vault, state.importRef.trim().replace(/^@/, "") || null),
        ),
        h("a", { class: "btn", href: "/forum" }, "Przejd\u017A do forum"),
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
            throw new Error("Nowe has\u0142a si\u0119 r\xF3\u017Cni\u0105.");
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
            : "Wybrane klucze s\u0105 ju\u017C w skarbcu.";
        });
      },
    },
    field(
      "Pliki kluczy CLI",
      files,
      "Mo\u017Cesz wybra\u0107 klucz sygnowania i klucz autoryzacji jednocze\u015Bnie.",
    ),
    field("Profil do otwarcia w Pracowni (opcjonalnie)", target),
    field(
      fresh ? "Nowe has\u0142o skarbca" : "Obecne has\u0142o skarbca",
      pass,
      fresh ? "Co najmniej " + MIN_PASSPHRASE + " znak\xF3w." : null,
    ),
    repeat && field("Powt\xF3rz nowe has\u0142o", repeat),
    h(
      "button",
      { type: "submit", class: "btn primary", disabled: state.busy },
      "Dodaj klucze do skarbca",
    ),
  );
}
function downloadBackup(blob) {
  download("oktavarium-kopia-skarbca.json", backupOf(blob));
}
function management() {
  const stored = state.stored;
  return h(
    "section",
    { class: "panel vault-management" },
    h("h2", {}, "Skarbiec w tej przegl\u0105darce"),
    stored
      ? h(
          "div",
          { class: "stack" },
          h(
            "p",
            {},
            "Zaszyfrowan\u0105 kopi\u0119 mo\u017Cesz pobra\u0107 tak\u017Ce wtedy, gdy skarbiec jest zablokowany.",
          ),
          h(
            "div",
            { class: "actions" },
            btn(
              "Pobierz zaszyfrowan\u0105 kopi\u0119",
              () => downloadBackup(stored),
              "download-current-vault",
            ),
            btn(
              "Zmie\u0144 has\u0142o",
              async () => {
                const change = await changePasswordDialog();
                if (!change) return;
                const vault = await Vault.unlock(change.current);
                state.stored = await vault.changePassphrase(change.next);
                announceVaultReplacement();
                state.status =
                  "Has\u0142o zmienione. Pobierz now\u0105 kopi\u0119. Starsze kopie otworzysz has\u0142ami u\u017Cytymi przy ich zapisie.";
              },
              "change-vault-password",
            ),
          ),
          h(
            "details",
            { class: "danger" },
            h("summary", {}, "Zapomniane has\u0142o i nowy skarbiec"),
            h(
              "p",
              {},
              "Do odszyfrowania tych kluczy potrzebujesz has\u0142a. Je\u015Bli masz pliki CLI albo kopi\u0119 z has\u0142em, kt\xF3re znasz, mo\u017Cesz u\u017Cy\u0107 ich po usuni\u0119ciu lokalnego skarbca.",
            ),
            btn(
              "Usu\u0144 skarbiec z tej przegl\u0105darki",
              async () => {
                if (!(await confirmVaultRemoval())) return;
                await clearBlob(stored);
                lockVault();
                announceVaultReplacement();
                state.stored = void 0;
                setMode("import");
                state.status =
                  "Lokalny skarbiec usuni\u0119to. Wczytaj klucze z CLI, przywr\xF3\u0107 kopi\u0119 albo za\u0142\xF3\u017C to\u017Csamo\u015B\u0107.";
              },
              "remove-local-vault",
            ),
          ),
        )
      : h(
          "p",
          {},
          "W tej przegl\u0105darce nie ma zapisanego skarbca. Mo\u017Cesz przywr\xF3ci\u0107 kopi\u0119 lub zaimportowa\u0107 pliki CLI.",
        ),
    h(
      "div",
      { class: "vault-session" },
      h("h2", {}, "Sesja serwerowa"),
      h(
        "p",
        {},
        "Sesja s\u0142u\u017Cy do pisania na forum i przesy\u0142ania plik\xF3w. Zako\u0144cz j\u0105 tutaj, gdy chcesz zalogowa\u0107 si\u0119 innym kluczem autoryzacji.",
      ),
      btn(
        "Zako\u0144cz sesj\u0119 serwerow\u0105",
        async () => {
          state.status = (await endCurrentSession())
            ? "Sesja serwerowa zako\u0144czona."
            : "Nie ma aktywnej sesji serwerowej.";
        },
        "end-vault-session",
      ),
    ),
  );
}
function review() {
  const restored = state.restored;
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
      h("h2", {}, "Kopia zosta\u0142a sprawdzona"),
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
              ? "Po zast\u0105pieniu zabraknie kluczy " +
                lost.map((key) => key.label || short(key.id)).join(", ") +
                "."
              : "W kopii s\u0105 wszystkie por\xF3wnane klucze."
            : "Mo\u017Cesz odblokowa\u0107 obecny skarbiec, aby por\xF3wna\u0107 klucze przed zast\u0105pieniem.",
          "warn",
        ),
      stored &&
        h(
          "div",
          { class: "actions" },
          btn("Pobierz kopi\u0119 obecnego skarbca", () => {
            downloadBackup(stored);
            state.backupDownloaded = true;
          }),
          !state.old &&
            btn("Odblokuj obecny skarbiec do por\xF3wnania", async () => {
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
          if (stored && typed.value !== "ZAST\u0104P") {
            validation.replaceChildren(
              notice(
                "Wpisz ZAST\u0104P, aby potwierdzi\u0107 zast\u0105pienie.",
                "bad",
              ),
            );
            return;
          }
          if (stored && !risk.checked && !copy.checked) {
            validation.replaceChildren(
              notice(
                "Potwierd\u017A zapis kopii albo ryzyko utraty kluczy.",
                "bad",
              ),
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
          " Zapisano kopi\u0119 obecnego skarbca w bezpiecznym miejscu.",
        ),
      stored &&
        h(
          "label",
          { class: "check" },
          risk,
          " Rozumiem ryzyko utraty kluczy, kt\xF3rych brakuje w przywracanej kopii.",
        ),
      stored && field("Wpisz ZAST\u0104P, aby potwierdzi\u0107", typed),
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
          stored ? "Zast\u0105p lokalny skarbiec" : "Zapisz skarbiec lokalnie",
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
