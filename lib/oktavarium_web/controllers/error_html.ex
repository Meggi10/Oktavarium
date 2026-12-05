defmodule OktavariumWeb.ErrorHTML do
  @moduledoc false
  use OktavariumWeb, :html

  alias OktavariumWeb.Layouts

  def render("404.html", assigns),
    do:
      page(
        assigns,
        "Nie ma takiej strony",
        "Sprawdź adres lub wróć do katalogu i znajdź publikację, profil albo projekt."
      )

  def render("500.html", assigns),
    do:
      page(
        assigns,
        "Coś poszło nie tak po stronie serwera",
        "Spróbuj za chwilę. Jeśli błąd wraca, zgłoś go operatorowi instancji."
      )

  def render(template, assigns),
    do:
      page(
        assigns,
        Phoenix.Controller.status_message_from_template(template),
        "Tego żądania nie da się obsłużyć."
      )

  defp page(assigns, title, text) do
    assigns = Map.merge(assigns, %{title: title, text: text})

    ~H"""
    <Layouts.document page_title={@title}>
      <Layouts.shell>
        <section class="error-page">
          <span class="empty-phase" aria-hidden="true"></span>
          <h1>{@title}</h1>
          <p class="lead">{@text}</p>
          <div class="actions">
            <a class="btn primary" href={~p"/"}>Odkrywaj
            <span class="arrow-out" aria-hidden="true"></span></a>
            <a class="text-link" href={~p"/forum"}>Forum
            <span class="arrow-out" aria-hidden="true"></span></a>
          </div>
        </section>
      </Layouts.shell>
    </Layouts.document>
    """
  end
end
