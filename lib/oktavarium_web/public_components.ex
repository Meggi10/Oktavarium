defmodule OktavariumWeb.PublicComponents do
  @moduledoc false
  use OktavariumWeb, :html

  attr :id, :string, required: true
  attr :variant, :string, values: ~w(discover forum), required: true
  slot :kicker, required: true
  slot :title, required: true
  slot :description, required: true
  slot :actions, required: true

  def masthead(assigns) do
    ~H"""
    <header class={["masthead", "masthead-#{@variant}"]} aria-labelledby={@id}>
      <div class="masthead-art" aria-hidden="true">
        <span class="lunar-body"></span>
        <span class="lunar-orbit"></span>
        <span class="tideline"></span>
        <span class="moonflower"></span>
      </div>
      <div class="masthead-copy">
        <p class="eyebrow">{render_slot(@kicker)}</p>
        <h1 id={@id}>{render_slot(@title)}</h1>
        <p class="lead">{render_slot(@description)}</p>
        <div class="actions">{render_slot(@actions)}</div>
      </div>
    </header>
    """
  end

  attr :project, :map, required: true
  attr :identity, :map, required: true

  def project_card(assigns) do
    ~H"""
    <a class="project-card" href={~p"/i/#{@identity.handle || @identity.id}/projects/#{@project.id}"}>
      <h3>{@project.meta["title"] || String.replace_prefix(@project.path, "projects/", "")}</h3>
      <p :if={@project.meta["description"]}>{@project.meta["description"]}</p>
      <span class="project-owner">
        {@identity.profile["display_name"] || @identity.handle || short(@identity.id)}
        <span class="arrow-out" aria-hidden="true"></span>
      </span>
    </a>
    """
  end

  attr :resource, :map, required: true
  attr :identity, :map, required: true

  def file_card(assigns) do
    assigns = assign(assigns, :available, Oktavarium.Blobs.exists?(assigns.resource.hash))

    ~H"""
    <article class="public-file" data-resource-id={@resource.id}>
      <div :if={!@available} class="notice warn">
        <strong>Treść niedostępna.</strong> Pliku brakuje w magazynie.
      </div>
      <a
        :if={@available && @resource.kind == :image}
        class="media-link"
        href={~p"/blobs/#{@resource.hash}"}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={"Otwórz obraz w nowej karcie: " <> (@resource.meta["title"] || @resource.path)}
      >
        <img
          src={~p"/blobs/#{@resource.hash}"}
          alt={@resource.meta["alt"] || @resource.meta["title"] || @resource.path}
          loading="lazy"
        />
      </a>
      <audio
        :if={@available && @resource.kind == :audio}
        controls
        preload="none"
        src={~p"/blobs/#{@resource.hash}"}
        aria-label={@resource.meta["title"] || @resource.path}
      ></audio>
      <h3>{@resource.meta["title"] || @resource.path}</h3>
      <p :if={@resource.meta["description"]}>{@resource.meta["description"]}</p>
      <code>{@resource.path}</code>
      <a
        :if={@available}
        class="btn small"
        href={~p"/api/identities/#{@identity.id}/resources/#{@resource.id}/download"}
        download
      >Pobierz plik</a>
    </article>
    """
  end
end
