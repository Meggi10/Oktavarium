defmodule OktavariumWeb.CliHelp do
  @moduledoc false
  use OktavariumWeb, :html

  attr :recipe, :atom, required: true, values: [:identity, :access, :forum, :profile]
  attr :registration, :atom, default: nil

  def cli_help(assigns) do
    {title, intro, commands} = recipe(assigns.recipe)
    assigns = assign(assigns, title: title, intro: intro, commands: commands)

    ~H"""
    <details class="cli-help">
      <summary>{@title}</summary>
      <p>{@intro}</p>
      <pre class="code"><code>{@commands}</code></pre>
      <%= if @recipe == :identity do %>
        <p :if={@registration != :closed}>Wyślij podpisaną kopertę do lokalnego serwera.</p>
        <pre :if={@registration != :closed} class="code"><code>mix oktavarium.submit events/cli-founder.json</code></pre>
        <p>
          Jeśli rejestracja jest zamknięta, przekaż operatorowi podpisaną kopertę <code>events/cli-founder.json</code>. Operator może wczytać ją przez
          <code>mix oktavarium.ingest</code>
          w środowisku instancji.
        </p>
      <% end %>
      <%= if @recipe in [:identity, :access, :forum] do %>
        <p>
          <a class="text-link" href={~p"/login?import=1"}>Importuj pliki kluczy CLI</a>.
          Klucz sygnowania przydaje się w Pracowni, a aktywny klucz autoryzacji służy do logowania na forum.
        </p>
      <% end %>
      <p :if={@recipe in [:access, :forum]}>
        Jeśli masz klucz założycielski, możesz w Pracowni dodać klucz logowania w sekcji Klucze.
      </p>
    </details>
    """
  end

  defp recipe(:identity) do
    {
      "Utwórz tożsamość w terminalu",
      "W katalogu projektu wybierz wolny uchwyt i osobne nazwy plików dla nowych kluczy.",
      ~S"""
      mkdir -p keys events
      mix oktavarium.key.gen --out keys/cli-founder.key
      mix oktavarium.key.gen --kind auth --out keys/cli-auth.key

      auth_id=$(mix oktavarium.key.show keys/cli-auth.key | awk '$1 == "auth" {print $2}')
      mix oktavarium.identity.create --key keys/cli-founder.key --kind person \
        --handle cli-tworca --auth-key "$auth_id" --out events/cli-founder.json
      """
    }
  end

  defp recipe(:access) do
    {
      "Sprawdź i wczytaj klucze z terminala",
      "Wskaż swoje istniejące pliki. Polecenie wypisze rodzaj klucza i jego publiczny identyfikator.",
      key_commands()
    }
  end

  defp recipe(:forum) do
    {
      "Zaloguj się kluczem utworzonym w CLI",
      "Sprawdź rodzaj posiadanego pliku. Do zalogowania użyjesz klucza auth powiązanego z tożsamością na tej instancji.",
      key_commands()
    }
  end

  defp recipe(:profile) do
    {
      "Zaktualizuj profil w terminalu",
      "Użyj uprawnionego klucza sygnowania i pliku z ostatnią zaakceptowaną kopertą profilu.",
      ~S"""
      mix oktavarium.profile --key keys/cli-founder.key --after events/ostatnia.json \
        --set 'display_name=Pracownia Testowa' --out events/profil.json
      mix oktavarium.submit events/profil.json
      """
    }
  end

  defp key_commands do
    """
    mix oktavarium.key.show keys/cli-founder.key
    mix oktavarium.key.show keys/cli-auth.key
    """
  end
end
