defmodule OktavariumWeb.PageHTML do
  @moduledoc false
  use OktavariumWeb, :html

  import OktavariumWeb.CliHelp
  import OktavariumWeb.PublicComponents

  @views [
    {"all", "Wszystko"},
    {"images", "Obrazy"},
    {"audio", "Nagrania"},
    {"projects", "Projekty"},
    {"people", "Osoby i kolektywy"}
  ]

  attr :projects, :list, default: []
  attr :entries, :list, required: true
  attr :images, :list, default: []
  attr :tracks, :list, default: []
  attr :view, :string, default: "all"

  def home(assigns) do
    assigns =
      Map.merge(assigns, %{
        filters: @views,
        overview?: assigns.view == "all",
        title: view_title(assigns.view)
      })

    ~H"""
    <.masthead :if={@overview?} variant="discover" id="discover-h">
      <:kicker>Katalog społeczności</:kicker>
      <:title>Prace i ich <em>twórcy.</em></:title>
      <:description>Obrazy, nagrania i projekty niezależnych osób i kolektywów.</:description>
      <:actions>
        <a class="btn primary" href="#katalog">Przeglądaj katalog <span aria-hidden="true">↓</span></a>
        <a class="hero-link" href={~p"/forum"}>Forum
        <span class="arrow-out" aria-hidden="true"></span></a>
      </:actions>
    </.masthead>

    <header :if={!@overview?} class="section-intro">
      <a class="back-link" href={~p"/"}><span aria-hidden="true">←</span> Odkrywaj</a>
      <h1 id="discover-h">{@title}</h1>
    </header>

    <nav id="katalog" class="filter-nav" aria-label="Rodzaj publikacji" tabindex="-1">
      <a
        :for={{view, label} <- @filters}
        href={view_path(view)}
        aria-current={if @view == view, do: "page"}
      >
        {label}
      </a>
    </nav>

    <div class={["discover-layout", @overview? && "discover-overview"]}>
      <div :if={@view != "people"} class="discover-feed">
        <.onboarding :if={@overview? && @entries == []} />

        <section :if={@images != []} class="gallery-section" aria-labelledby="gallery-h">
          <div :if={@overview?} class="section-heading">
            <h2 id="gallery-h">Obrazy</h2>
            <a class="text-link" href={view_path("images")}>Wszystkie obrazy
            <span class="arrow-out" aria-hidden="true"></span></a>
          </div>
          <h2 :if={!@overview?} id="gallery-h" class="sr">Ostatnio opublikowane obrazy</h2>
          <ul class="gallery">
            <.image_entry :for={image <- @images} image={image} />
          </ul>
        </section>

        <section :if={@tracks != []} class="tracks-section" aria-labelledby="tracks-h">
          <div :if={@overview?} class="section-heading">
            <h2 id="tracks-h">Nagrania</h2>
            <a class="text-link" href={view_path("audio")}>Wszystkie nagrania
            <span class="arrow-out" aria-hidden="true"></span></a>
          </div>
          <h2 :if={!@overview?} id="tracks-h" class="sr">Ostatnio opublikowane nagrania</h2>
          <ul class="tracks">
            <.track_entry :for={track <- @tracks} track={track} />
          </ul>
        </section>

        <section :if={@projects != []} class="gallery-section" aria-labelledby="discover-projects-h">
          <div :if={@overview?} class="section-heading">
            <h2 id="discover-projects-h">Projekty</h2>
            <a class="text-link" href={view_path("projects")}>Wszystkie projekty
            <span class="arrow-out" aria-hidden="true"></span></a>
          </div>
          <h2 :if={!@overview?} id="discover-projects-h" class="sr">
            Ostatnio aktualizowane projekty
          </h2>
          <div class="project-grid">
            <.project_card
              :for={entry <- @projects}
              project={entry.project}
              identity={entry.identity}
            />
          </div>
        </section>

        <section
          :if={@images == [] && @tracks == [] && @projects == [] && (!@overview? || @entries != [])}
          class="feed-empty"
        >
          <h2>{empty_title(@view)}</h2>
          <p>Gdy pojawią się publikacje, znajdziesz je tutaj.</p>
          <a class="text-link" href={~p"/studio"}>Otwórz Pracownię
          <span class="arrow-out" aria-hidden="true"></span></a>
        </section>
      </div>

      <section :if={@overview? || @view == "people"} class="community" aria-labelledby="community-h">
        <div :if={@overview?} class="section-heading">
          <h2 id="community-h">Kto tu pracuje</h2>
        </div>
        <h2 :if={!@overview?} id="community-h" class="sr">Lista osób i kolektywów</h2>
        <p :if={@overview? && @entries == []} class="community-empty">
          Poznasz tu osoby i kolektywy, które udostępnią swoje profile.
        </p>
        <.onboarding :if={!@overview? && @entries == []} />
        <ul :if={@entries != []} class="directory" aria-label="Lista tożsamości">
          <.identity_entry
            :for={entry <- if(@overview?, do: Enum.take(@entries, 6), else: @entries)}
            entry={entry}
          />
        </ul>
        <a
          :if={@overview? && @entries != []}
          class="text-link community-more"
          href={view_path("people")}
        >
          Przeglądaj profile <span class="arrow-out" aria-hidden="true"></span>
        </a>
      </section>
    </div>
    """
  end

  defp onboarding(assigns) do
    ~H"""
    <section class="onboarding" aria-labelledby="empty-h">
      <div class="section-heading">
        <h2 id="empty-h">Nie ma jeszcze żadnych tożsamości</h2>
      </div>
      <p>Załóż profil, a potem opublikuj pierwszą pracę w Pracowni.</p>
      <div class="actions">
        <a class="btn primary" href={~p"/join"}>Załóż profil</a>
        <a class="text-link" href={~p"/login"}>Mam już klucze
        <span class="arrow-out" aria-hidden="true"></span></a>
      </div>
      <.cli_help recipe={:identity} />
    </section>
    """
  end

  attr :image, :map, required: true

  defp image_entry(assigns) do
    image = assigns.image

    assigns =
      assign(assigns,
        available?: Oktavarium.Blobs.exists?(image.hash),
        profile_path: ~p"/i/#{image.handle || image.identity_id}",
        publication_path: publication_path(image)
      )

    ~H"""
    <li>
      <figure>
        <a :if={@available?} class="media-link" href={@publication_path}>
          <img
            src={~p"/blobs/#{@image.hash}"}
            alt={@image.meta["alt"] || @image.meta["title"] || @image.path}
            loading="lazy"
            decoding="async"
          />
        </a>
        <p :if={!@available?} class="notice warn">Treść niedostępna</p>
        <figcaption>
          <a class="cap-title" href={@publication_path}>{@image.meta["title"] || @image.path}</a>
          <a class="cap-by" href={@profile_path}>{owner_name(@image)}</a>
        </figcaption>
      </figure>
    </li>
    """
  end

  attr :track, :map, required: true

  defp track_entry(assigns) do
    assigns = assign(assigns, :available?, Oktavarium.Blobs.exists?(assigns.track.hash))

    ~H"""
    <li>
      <div class="track-head">
        <a class="cap-title" href={publication_path(@track)}>{@track.meta["title"] || @track.path}</a>
        <a class="cap-by" href={~p"/i/#{@track.handle || @track.identity_id}"}>{owner_name(@track)}</a>
      </div>
      <p :if={!@available?} class="notice warn">Treść niedostępna</p>
      <audio
        :if={@available?}
        controls
        preload="none"
        src={~p"/blobs/#{@track.hash}"}
        aria-label={"Odtwórz: " <> (@track.meta["title"] || @track.path)}
      >
        <a href={~p"/blobs/#{@track.hash}"}>Pobierz nagranie</a>
      </audio>
    </li>
    """
  end

  attr :entry, :map, required: true

  defp identity_entry(assigns) do
    hash = assigns.entry.avatar_hash
    assigns = assign(assigns, :has_photo?, hash && Oktavarium.Blobs.exists?(hash))

    ~H"""
    <li>
      <a class="identity-card" href={~p"/i/#{@entry.identity.handle || @entry.identity.id}"}>
        <img
          :if={@has_photo?}
          class="avatar avatar-photo"
          src={~p"/blobs/#{@entry.avatar_hash}"}
          alt=""
          loading="lazy"
          decoding="async"
        />
        <span :if={!@has_photo?} class="avatar" data-kind={@entry.identity.kind} aria-hidden="true">
          {initial(@entry.identity)}
        </span>
        <span class="identity-card-copy">
          <span class="row-name">{display_name(@entry.identity)}</span>
          <span class="identity-meta">
            <span :if={@entry.identity.handle}>@{@entry.identity.handle}</span>
            <span>{kind_name(@entry.identity.kind)}</span>
          </span>
          <span :if={bio(@entry.identity)} class="row-bio">{bio(@entry.identity)}</span>
        </span>
        <span class="row-arrow arrow-out" aria-hidden="true"></span>
      </a>
    </li>
    """
  end

  defp publication_path(%{project_id: nil, handle: handle, identity_id: id}),
    do: ~p"/i/#{handle || id}"

  defp publication_path(%{project_id: project, handle: handle, identity_id: id}),
    do: ~p"/i/#{handle || id}/projects/#{project}"

  defp view_title(view), do: Enum.find_value(@views, fn {key, label} -> key == view && label end)
  defp view_path("all"), do: ~p"/"
  defp view_path(view), do: ~p"/?#{[view: view]}"

  defp empty_title("projects"), do: "Nie ma jeszcze projektów"
  defp empty_title("images"), do: "Nie ma jeszcze obrazów"
  defp empty_title("audio"), do: "Nie ma jeszcze nagrań"
  defp empty_title(_view), do: "Nie ma jeszcze publikacji"

  defp owner_name(%{profile: %{"display_name" => name}}) when is_binary(name), do: name
  defp owner_name(%{handle: handle}) when is_binary(handle), do: "@" <> handle
  defp owner_name(%{identity_id: id}), do: short(id)

  defp display_name(%{profile: %{"display_name" => name}}) when is_binary(name), do: name
  defp display_name(%{handle: handle}) when is_binary(handle), do: handle
  defp display_name(%{id: id}), do: short(id)

  defp initial(identity) do
    identity
    |> display_name()
    |> String.trim()
    |> String.first()
    |> case do
      nil -> "O"
      char -> String.upcase(char)
    end
  end

  defp bio(%{profile: %{"bio" => bio}}) when is_binary(bio) do
    bio |> String.replace(~r/\s+/u, " ") |> String.trim() |> truncate(140)
  end

  defp bio(_identity), do: nil

  defp truncate(text, max) do
    if String.length(text) > max, do: String.slice(text, 0, max - 1) <> "…", else: text
  end
end
