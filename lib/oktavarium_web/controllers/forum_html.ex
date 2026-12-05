defmodule OktavariumWeb.ForumHTML do
  @moduledoc false
  use OktavariumWeb, :html

  import OktavariumWeb.CliHelp
  import OktavariumWeb.PublicComponents, only: [masthead: 1]

  alias Oktavarium.Forum

  def index(assigns) do
    assigns = Map.put(assigns, :overview?, is_nil(assigns.category) && assigns.page == 1)

    ~H"""
    <div class="forum">
      <.masthead :if={@overview?} id="forum-title" variant="forum">
        <:kicker>Rozmowy twórców</:kicker>
        <:title>Forum</:title>
        <:description>
          Pokaż, nad czym pracujesz, znajdź kogoś do projektu lub zapytaj o warsztat.
        </:description>
        <:actions>
          <a class="btn primary" href={new_path(@category)}>
            <span aria-hidden="true">+</span> Nowy wątek
          </a>
        </:actions>
      </.masthead>

      <header :if={!@overview?} class="section-intro intro-with-action">
        <div>
          <a class="back-link" href={~p"/forum"}><span aria-hidden="true">←</span> Forum</a>
          <h1 id="forum-title">{category_label(@category) || "Wątki na forum"}</h1>
        </div>
        <a class="btn primary" href={new_path(@category)}>
          <span aria-hidden="true">+</span> Nowy wątek
        </a>
      </header>

      <div class="forum-grid">
        <nav class="forum-categories" aria-labelledby="forum-categories-title">
          <h2 id="forum-categories-title" class="eyebrow">Kategorie</h2>
          <a href={~p"/forum"} aria-current={if is_nil(@category), do: "page"}>
            <span class="category-mark" data-category="all" aria-hidden="true"></span> Wszystkie
          </a>
          <a
            :for={{category, label} <- Forum.categories()}
            href={forum_path(category, 1)}
            aria-current={if @category == category, do: "page"}
          >
            <span class="category-mark" data-category={category} aria-hidden="true"></span>
            {label}
          </a>
        </nav>

        <section class="forum-feed" aria-labelledby="forum-list-title">
          <div class="section-heading">
            <h2 id="forum-list-title">{if @overview?, do: "Najnowsze wątki", else: "Wątki"}</h2>
            <span :if={@page > 1} class="section-note">Strona {@page}</span>
          </div>
          <ol :if={@topics != []} id="forum-topics" class="forum-list">
            <li :for={{topic, count} <- @topics} id={"watek-#{topic.id}"} class="forum-topic-row">
              <div class="forum-topic-copy">
                <p :if={!@category} class="forum-tag" data-category={topic.category}>
                  {category_label(topic.category)}
                </p>
                <h3>
                  <a href={~p"/forum/#{topic.id}"}>{topic.title}</a>
                </h3>
                <p class="forum-preview">{preview(topic.body)}</p>
                <.byline author={topic.author} author_id={topic.author_id} at={topic.inserted_at} />
              </div>
              <a class="forum-reply-count" href={~p"/forum/#{topic.id}" <> "#replies-title"}>
                {plural(count, "odpowiedź", "odpowiedzi", "odpowiedzi")}
                <span class="arrow-out" aria-hidden="true"></span>
              </a>
            </li>
          </ol>
          <div :if={@topics == []} id="forum-empty" class="forum-empty">
            <span class="empty-phase" aria-hidden="true"></span>
            <div>
              <h3>
                {if @page == 1, do: "Nie ma jeszcze wątków", else: "Brak wątków na tej stronie"}
              </h3>
              <p :if={@page == 1 && !@category}>Otwórz nowy wątek, aby zacząć rozmowę.</p>
              <a :if={@page == 1 && @category} class="text-link" href={~p"/forum"}>
                Zobacz wszystkie wątki <span class="arrow-out" aria-hidden="true"></span>
              </a>
            </div>
          </div>
          <.pager
            page={@page}
            previous={if @page > 1, do: forum_path(@category, @page - 1)}
            next={if @more?, do: forum_path(@category, @page + 1)}
          />
        </section>
      </div>
    </div>
    """
  end

  def new(assigns) do
    assigns = Map.put(assigns, :category, Forum.category(assigns.form[:category].value))

    ~H"""
    <section class="forum-thread forum-new" aria-labelledby="new-topic-title">
      <nav class="crumbs" aria-label="Ścieżka">
        <a href={~p"/forum"}>Forum</a>
        <span :if={@category} aria-hidden="true">/</span>
        <a :if={@category} href={forum_path(@category, 1)}>{category_label(@category)}</a>
      </nav>
      <header class="thread-heading">
        <h1 id="new-topic-title">Nowy wątek</h1>
        <p class="lead">Wątek i odpowiedzi będą widoczne publicznie.</p>
      </header>
      <.sign_in :if={!@csrf} />
      <section :if={@csrf} class="forum-composer" aria-label="Formularz wątku">
        <.no_author :if={@authors == []} />
        <.form
          :if={@authors != []}
          for={@form}
          id="forum-topic-form"
          action={~p"/forum" <> "#forum-topic-form"}
          csrf_token={@csrf}
          class="stack"
        >
          <div class="grid2">
            <.author_field field={@form[:author_id]} authors={@authors} />
            <div class="field">
              <label class="field-label" for={@form[:category].id}>Kategoria</label>
              <select
                id={@form[:category].id}
                name={@form[:category].name}
                aria-invalid={if @form[:category].errors != [], do: "true"}
                aria-describedby={error_id(@form[:category])}
                required
              >
                <option value="">Wybierz kategorię</option>
                <option
                  :for={{category, label} <- Forum.categories()}
                  value={category}
                  selected={category == @category}
                >
                  {label}
                </option>
              </select>
              <.field_errors field={@form[:category]} />
            </div>
          </div>
          <div class="field">
            <label class="field-label" for={@form[:title].id}>Tytuł</label>
            <input
              id={@form[:title].id}
              name={@form[:title].name}
              value={field_text(@form[:title])}
              aria-invalid={if @form[:title].errors != [], do: "true"}
              aria-describedby={field_description(@form[:title])}
              required
            />
            <span class="hint" id={hint_id(@form[:title])}>Do 120 znaków.</span>
            <.field_errors field={@form[:title]} />
          </div>
          <.body_field field={@form[:body]} label="Treść" rows={8} limit={5000} />
          <div class="actions">
            <button class="btn primary" type="submit">Opublikuj wątek</button>
            <a class="text-link" href={forum_path(@category, 1)}>Anuluj</a>
          </div>
        </.form>
        <.sign_out csrf={@csrf} />
      </section>
    </section>
    """
  end

  def show(assigns) do
    ~H"""
    <div class="forum-thread">
      <nav class="crumbs" aria-label="Ścieżka">
        <a href={~p"/forum"}>Forum</a><span aria-hidden="true">/</span>
        <a href={forum_path(@topic.category, 1)}>{category_label(@topic.category)}</a>
      </nav>

      <article class="thread-original" aria-labelledby="topic-title">
        <header class="thread-heading">
          <h1 id="topic-title">{@topic.title}</h1>
          <div class="thread-context">
            <.byline author={@topic.author} author_id={@topic.author_id} at={@topic.inserted_at} />
            <a class="text-link" href="#odpowiedz">Dodaj odpowiedź <span aria-hidden="true">↓</span></a>
          </div>
        </header>
        <p class="forum-body">{@topic.body}</p>
      </article>

      <section class="forum-discussion" aria-labelledby="replies-title">
        <div class="section-heading">
          <h2 id="replies-title" tabindex="-1">Odpowiedzi</h2>
          <span :if={@page > 1} class="section-note">Strona {@page}</span>
        </div>
        <p :if={@replies == []} id="forum-empty-replies" class="muted">
          {if @page == 1,
            do: "Możesz napisać pierwszą odpowiedź.",
            else: "Brak odpowiedzi na tej stronie."}
        </p>
        <ol :if={@replies != []} id="forum-replies" class="forum-list">
          <li :for={reply <- @replies} id={"odpowiedz-#{reply.id}"} class="forum-post" tabindex="-1">
            <.byline author={reply.author} author_id={reply.author_id} at={reply.inserted_at} />
            <p class="forum-body">{reply.body}</p>
          </li>
        </ol>
        <.pager
          page={@page}
          previous={if @page > 1, do: replies_path(@topic.id, @page - 1)}
          next={if @more?, do: replies_path(@topic.id, @page + 1)}
        />
      </section>

      <section id="odpowiedz" class="forum-composer" aria-labelledby="reply-title" tabindex="-1">
        <h2 id="reply-title">Napisz odpowiedź</h2>
        <.sign_in :if={!@csrf} />
        <div :if={@csrf}>
          <.no_author :if={@authors == []} />
          <.form
            :if={@authors != []}
            for={@form}
            id="forum-reply-form"
            action={~p"/forum/#{@topic.id}/odpowiedzi?#{[page: @page]}" <> "#odpowiedz"}
            csrf_token={@csrf}
            class="stack"
          >
            <.author_field field={@form[:author_id]} authors={@authors} />
            <.body_field field={@form[:body]} label="Odpowiedź" rows={6} limit={3000} />
            <div><button class="btn primary" type="submit">Opublikuj odpowiedź</button></div>
          </.form>
          <.sign_out csrf={@csrf} />
        </div>
      </section>
    </div>
    """
  end

  def post_error(assigns) do
    ~H"""
    <section class="forum-thread" aria-labelledby="forum-error-title">
      <header class="thread-heading">
        <h1 id="forum-error-title">Publikacja na forum</h1>
      </header>
      <p class="lead" role="alert">{@message}</p>
      <p class="forum-error-back"><a class="btn" href={@back}>Wróć do formularza</a></p>
    </section>
    """
  end

  attr :author, :map, required: true
  attr :author_id, :string, required: true
  attr :at, :any, required: true

  defp byline(assigns) do
    ~H"""
    <p class="forum-meta">
      <a :if={@author} href={~p"/i/#{@author.handle || @author.id}"}>
        {author_label(@author, @author.profile["display_name"])}
      </a>
      <span :if={!@author}>{short(@author_id)}</span>
      <.time_tag at={@at} />
    </p>
    """
  end

  attr :page, :integer, required: true
  attr :previous, :string, required: true
  attr :next, :string, required: true

  defp pager(assigns) do
    ~H"""
    <nav :if={@previous || @next} class="forum-pager" aria-label="Strony">
      <a :if={@previous} class="btn" href={@previous} rel="prev">← Poprzednia</a>
      <span>Strona {@page}</span>
      <a :if={@next} class="btn" href={@next} rel="next">Następna →</a>
    </nav>
    """
  end

  defp sign_in(assigns) do
    ~H"""
    <div class="forum-sign-in" id="forum-sign-in">
      <p>Do pisania na forum potrzebujesz klucza autoryzacji.</p>
      <div class="actions">
        <button type="button" class="btn primary" id="forum-login" disabled>Zaloguj kluczem</button>
        <a class="text-link" href={~p"/login?restore=1"}>Przywróć kopię kluczy</a>
        <a class="text-link" href={~p"/join"}>Załóż tożsamość</a>
      </div>
      <div id="forum-login-error" role="alert"></div>
      <noscript>Do zalogowania kluczem włącz JavaScript.</noscript>
      <.cli_help recipe={:forum} />
    </div>
    <script type="module" src={~p"/assets/js/pages/forum.js"}>
    </script>
    """
  end

  defp no_author(assigns) do
    ~H"""
    <p class="notice warn">
      Ten klucz nie jest powiązany z tożsamością. Zakończ sesję i zaloguj się innym kluczem.
    </p>
    """
  end

  attr :csrf, :string, required: true

  defp sign_out(assigns) do
    ~H"""
    <.form for={%{}} id="forum-logout" action={~p"/forum/wyloguj"} csrf_token={@csrf}>
      <button type="submit" class="link">Zakończ sesję</button>
    </.form>
    """
  end

  attr :field, Phoenix.HTML.FormField, required: true
  attr :authors, :list, required: true

  defp author_field(assigns) do
    ~H"""
    <div class="field">
      <label class="field-label" for={@field.id}>Publikujesz jako</label>
      <select
        id={@field.id}
        name={@field.name}
        aria-invalid={if @field.errors != [], do: "true"}
        aria-describedby={error_id(@field)}
        required
      >
        <option
          :for={author <- @authors}
          value={author.id}
          selected={author.id == @field.value}
        >
          {author_label(author, author.display_name)}
        </option>
      </select>
      <.field_errors field={@field} />
    </div>
    """
  end

  attr :field, Phoenix.HTML.FormField, required: true
  attr :label, :string, required: true
  attr :rows, :integer, required: true
  attr :limit, :integer, required: true

  defp body_field(assigns) do
    ~H"""
    <div class="field">
      <label class="field-label" for={@field.id}>{@label}</label>
      <textarea
        id={@field.id}
        name={@field.name}
        rows={@rows}
        aria-invalid={if @field.errors != [], do: "true"}
        aria-describedby={field_description(@field)}
        required
      ><%= field_text(@field) %></textarea>
      <span class="hint" id={hint_id(@field)}>Do {@limit} znaków.</span>
      <.field_errors field={@field} />
    </div>
    """
  end

  attr :field, Phoenix.HTML.FormField, required: true

  defp field_errors(assigns) do
    ~H"""
    <div :if={@field.errors != []} id={error_id(@field)} class="forum-field-error" role="alert">
      <p :for={{message, _opts} <- @field.errors}>
        {if message == "is invalid", do: "Wprowadź poprawną wartość.", else: message}
      </p>
    </div>
    """
  end

  defp error_id(%{errors: []}), do: nil
  defp error_id(field), do: field.id <> "-errors"
  defp hint_id(field), do: field.id <> "-hint"

  defp field_description(field),
    do: [hint_id(field), error_id(field)] |> Enum.reject(&is_nil/1) |> Enum.join(" ")

  defp field_text(%{value: value}) when is_binary(value), do: value
  defp field_text(_field), do: ""

  defp category_label(category), do: Forum.categories()[category]

  defp author_label(%{handle: handle}, name) when is_binary(handle) and is_binary(name),
    do: "#{name} (@#{handle})"

  defp author_label(%{handle: handle}, _name) when is_binary(handle), do: "@" <> handle
  defp author_label(%{id: id}, name), do: name || short(id)

  defp new_path(nil), do: ~p"/forum/nowy"
  defp new_path(category), do: ~p"/forum/nowy?#{[category: category]}"

  defp forum_path(nil, 1), do: ~p"/forum"
  defp forum_path(nil, page), do: ~p"/forum?#{[page: page]}"
  defp forum_path(category, 1), do: ~p"/forum?#{[category: category]}"
  defp forum_path(category, page), do: ~p"/forum?#{[category: category, page: page]}"

  defp replies_path(id, page), do: ~p"/forum/#{id}?#{[page: page]}" <> "#replies-title"

  defp preview(body) do
    text = String.replace(body, ~r/\s+/u, " ")
    if String.length(text) > 160, do: String.slice(text, 0, 159) <> "…", else: text
  end
end
