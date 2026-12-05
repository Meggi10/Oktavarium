defmodule OktavariumWeb.Layouts do
  @moduledoc false
  use OktavariumWeb, :html

  attr :page_title, :string, default: nil
  slot :inner_block, required: true

  @doc "Dokument wspólny dla stron publicznych, Pracowni i błędów."
  def document(assigns) do
    ~H"""
    <!DOCTYPE html>
    <html lang="pl">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="color-scheme" content="dark" />
        <meta name="theme-color" content="#10151d" />
        <title>{if @page_title, do: @page_title <> " | Oktavarium", else: "Oktavarium"}</title>
        <link rel="icon" href={~p"/favicon.svg"} type="image/svg+xml" />
        <link rel="stylesheet" href={~p"/assets/app.css"} />
        <script type="module" src={~p"/assets/js/lib/copy-id.js"}>
        </script>
      </head>
      <body>
        <a class="skip" href="#main">Przejdź do treści</a>
        {render_slot(@inner_block)}
      </body>
    </html>
    """
  end

  attr :active, :string, default: nil
  slot :inner_block, required: true

  @doc "Nawigacja nie wymaga sesji. Pracownia sama obsługuje logowanie."
  def shell(assigns) do
    ~H"""
    <header class="top" id="top">
      <div class="top-inner">
        <a class="wordmark" href={~p"/"} aria-label="Oktavarium — strona główna">
          <span class="brand-mark" aria-hidden="true"></span>
          <span>Oktavarium</span>
        </a>
        <nav class="main-nav" aria-label="Główna">
          <a href={~p"/"} aria-current={if @active == "/", do: "page"}>Odkrywaj</a>
          <a
            href={~p"/forum"}
            aria-current={forum_current(@active)}
          >Forum</a>
          <a href={~p"/studio"} aria-current={if @active == "/studio", do: "page"}>Pracownia</a>
        </nav>
        <div class="nav-actions">
          <a class="nav-login" href={~p"/login"} aria-current={if @active == "/login", do: "page"}>
            Odblokuj klucze
          </a>
          <a class="btn nav-join" href={~p"/join"} aria-current={if @active == "/join", do: "page"}>
            Dołącz <span class="arrow-out" aria-hidden="true"></span>
          </a>
        </div>
      </div>
    </header>
    <main id="main" tabindex="-1">{render_slot(@inner_block)}</main>
    <footer class="site-footer">
      <div class="site-footer-inner">
        <span>Oktavarium</span>
        <a href="#top">Wróć na górę <span aria-hidden="true">↑</span></a>
      </div>
    </footer>
    """
  end

  defp forum_current("/forum"), do: "page"
  defp forum_current("/forum/" <> _path), do: "location"
  defp forum_current(_active), do: nil

  def app(assigns) do
    assigns = Map.put(assigns, :active, if(assigns[:conn], do: assigns.conn.request_path))

    ~H"""
    <.shell active={@active}>{@inner_content}</.shell>
    """
  end

  def root(assigns) do
    ~H"""
    <.document page_title={assigns[:page_title]}>{@inner_content}</.document>
    """
  end
end
