defmodule OktavariumWeb.AppHTML do
  @moduledoc false
  use OktavariumWeb, :html

  import OktavariumWeb.CliHelp

  attr :page, :string, required: true
  attr :heading, :string, required: true
  attr :registration, :atom, required: true

  def app(assigns) do
    ~H"""
    <section class="app" id="app" data-page={@page} data-registration={@registration}>
      <header class="auth-heading">
        <h1>{@heading}</h1>
      </header>
      <noscript>
        <p class="notice warn">
          Do obsługi kluczy włącz JavaScript. Katalog i forum możesz czytać od razu.
        </p>
      </noscript>
      <p class="muted app-loading" id="app-loading" role="status">Wczytywanie interfejsu…</p>
    </section>
    <aside class="app-cli-help" aria-label="Pomoc w terminalu">
      <div :if={@page != "studio"} class="account-cli-help">
        <.cli_help
          recipe={if @page == "join", do: :identity, else: :access}
          registration={@registration}
        />
      </div>
      <div class="studio-cli-help">
        <.cli_help recipe={:profile} />
      </div>
    </aside>
    <script defer src={~p"/assets/js/app-boot-guard.js"}>
    </script>
    <script type="module" src={"/assets/js/pages/" <> @page <> ".js"}>
    </script>
    """
  end
end
