defmodule OktavariumWeb.ForumController do
  @moduledoc false
  use OktavariumWeb, :controller
  import Phoenix.Component, only: [to_form: 2]

  alias Oktavarium.{Forum, Sessions}
  alias Oktavarium.Forum.{Reply, Topic}
  alias OktavariumWeb.{Auth, NotFoundError}

  plug :prevent_caching
  plug :authorize_post when action in [:create, :reply, :logout]

  def index(conn, params) do
    category = Forum.category(params["category"])
    page = Forum.page(params["page"])
    {topics, more?} = Forum.list_topics(category, page)

    conn
    |> assign(:page_title, "Forum")
    |> render(:index, topics: topics, category: category, page: page, more?: more?)
  end

  def new(conn, params) do
    topic = %Topic{category: Forum.category(params["category"])}
    render_new(conn, Topic.changeset(topic, %{}))
  end

  def show(conn, %{"id" => id} = params) do
    render_topic(conn, topic!(id), Forum.page(params["page"]), Reply.changeset(%Reply{}, %{}))
  end

  def create(conn, _params) do
    attrs = form_params(conn, "topic")
    author = author_id(conn, attrs)

    case Forum.create_topic(author, attrs) do
      {:ok, topic} ->
        conn |> put_status(:see_other) |> redirect(to: ~p"/forum/#{topic.id}")

      {:error, changeset} ->
        conn |> put_status(invalid_status(author)) |> render_new(changeset)
    end
  end

  def reply(conn, %{"id" => id} = params) do
    topic = topic!(id)
    attrs = form_params(conn, "reply")
    author = author_id(conn, attrs)

    case Forum.create_reply(topic, author, attrs) do
      {:ok, reply} ->
        page = Forum.reply_page(reply)
        path = ~p"/forum/#{topic.id}?#{[page: page]}" <> "#odpowiedz-#{reply.id}"
        conn |> put_status(:see_other) |> redirect(to: path)

      {:error, changeset} ->
        conn
        |> put_status(invalid_status(author))
        |> render_topic(topic, Forum.page(params["page"]), changeset)
    end
  end

  def logout(conn, _params) do
    conn |> Auth.end_session() |> put_status(:see_other) |> redirect(to: ~p"/forum")
  end

  defp render_new(conn, changeset) do
    conn
    |> assign(:page_title, "Nowy wątek")
    |> render(:new,
      form: to_form(changeset, as: :topic),
      authors: authors(conn),
      csrf: csrf(conn)
    )
  end

  defp render_topic(conn, topic, page, changeset) do
    {replies, more?} = Forum.list_replies(topic, page)

    conn
    |> assign(:page_title, topic.title)
    |> render(:show,
      topic: topic,
      replies: replies,
      page: page,
      more?: more?,
      form: to_form(changeset, as: :reply),
      authors: authors(conn),
      csrf: csrf(conn)
    )
  end

  defp topic!(id), do: Forum.get_topic(id) || raise(NotFoundError)

  defp authors(%{assigns: %{session: nil}}), do: []
  defp authors(%{assigns: %{session: session}}), do: Sessions.identities(session.key_id)

  defp author_id(conn, %{"author_id" => id}) do
    if Enum.any?(authors(conn), &(&1.id == id)), do: id
  end

  defp author_id(_conn, _attrs), do: nil

  defp invalid_status(nil), do: :forbidden
  defp invalid_status(_author), do: :unprocessable_entity

  defp csrf(conn), do: conn.assigns.session && conn.assigns.session.csrf

  defp form_params(conn, name) do
    case conn.body_params do
      %{^name => attrs} when is_map(attrs) -> attrs
      _ -> %{}
    end
  end

  defp prevent_caching(conn, _opts),
    do: put_resp_header(conn, "cache-control", "private, no-store")

  defp authorize_post(conn, _opts) do
    session = conn.assigns.session
    token = Map.get(conn.body_params, "_csrf_token")

    cond do
      is_nil(session) ->
        post_error(conn, :unauthorized, "Zaloguj się kluczem, aby publikować na forum.")

      Auth.valid_csrf?(session, token) ->
        conn

      true ->
        post_error(conn, :forbidden, "Otwórz formularz ponownie, aby pobrać aktualną sesję.")
    end
  end

  defp post_error(conn, status, message) do
    back =
      case action_name(conn) do
        :create -> ~p"/forum/nowy"
        :reply -> ~p"/forum/#{conn.path_params["id"]}" <> "#odpowiedz"
        :logout -> ~p"/forum"
      end

    conn
    |> put_status(status)
    |> render(:post_error, message: message, back: back)
    |> halt()
  end
end
