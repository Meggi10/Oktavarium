defmodule OktavariumWeb.ProjectHTML do
  @moduledoc false
  use OktavariumWeb, :html
  import OktavariumWeb.PublicComponents

  def show(assigns) do
    assigns = Map.put(assigns, :ref, assigns.identity.handle || assigns.identity.id)

    ~H"""
    <article class="public-project" id="public-project">
      <a class="back-link" href={~p"/?view=projects"}>
        <span aria-hidden="true">←</span> Katalog projektów
      </a>
      <header class="project-heading">
        <div>
          <p class="eyebrow">Projekt</p>
          <h1>{@project.meta["title"] || String.replace_prefix(@project.path, "projects/", "")}</h1>
          <p :if={@project.meta["description"]} class="lead">{@project.meta["description"]}</p>
          <p :if={@identity.visibility == :unlisted} class="visibility-note">
            Nieindeksowana tożsamość · dostępna przez adres
          </p>
        </div>
        <aside class="project-context" aria-label="Właściciel i odnośniki">
          <div>
            <p class="eyebrow">Prowadzi</p>
            <a class="project-author" href={~p"/i/#{@ref}"}>
              {@identity.profile["display_name"] || @identity.handle || short(@identity.id)}
            </a>
          </div>
          <a
            class="btn"
            href={~p"/studio?#{[ref: @identity.id, project: @project.id, view: "resources"]}"}
          >Otwórz w Pracowni <span class="arrow-out" aria-hidden="true"></span></a>
          <a
            :if={@site_url}
            class="text-link"
            href={@site_url}
            target="_blank"
            rel="noopener noreferrer"
          >
            Własna strona <span class="arrow-out" aria-hidden="true"></span>
            <span class="sr">(otwiera się w nowej karcie)</span>
          </a>
        </aside>
      </header>
      <p :if={@integrity != :ok} class="notice bad" role="alert">
        Nie udało się zweryfikować dziennika właściciela. Dane mogą być niespójne.
      </p>
      <section aria-labelledby="project-files-h">
        <div class="section-heading">
          <h2 id="project-files-h">Materiały</h2><span class="section-note">{plural(
            length(@resources),
            "plik",
            "pliki",
            "plików"
          )}</span>
        </div>
        <div :if={@resources == []} class="feed-empty">
          <h3>Projekt jest jeszcze pusty</h3><p>Autor może dodać materiały w Pracowni.</p>
        </div>
        <div :if={@resources != []} class="project-files">
          <.file_card :for={r <- @resources} resource={r} identity={@identity} />
        </div>
      </section>
      <details class="technical">
        <summary>Identyfikator i dane projektu</summary>
        <div class="panel">
          <p>Stałe ID: <.key_id id={@project.id} /></p><a href={
            ~p"/api/identities/#{@identity.id}/projects/#{@project.id}"
          }>Projekt i zasoby (JSON)</a>
        </div>
      </details>
    </article>
    """
  end
end
