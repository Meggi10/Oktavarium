defmodule OktavariumWeb.ForumTest do
  use OktavariumWeb.ConnCase

  import Ecto.Query, only: [from: 2]
  import Oktavarium.Fixtures

  alias Oktavarium.{Crypto, Forum, Replay}
  alias Oktavarium.Forum.{Reply, Topic}
  alias Oktavarium.Identities.Identity

  test "gość może czytać forum i zobaczyć, jak się zalogować", %{conn: conn} do
    index = get(conn, ~p"/forum")
    assert html_response(index, 200) =~ ~s(id="forum-empty")
    assert [csp] = get_resp_header(index, "content-security-policy")
    assert csp =~ "form-action 'self'"

    form = conn |> get(~p"/forum/nowy") |> html_response(200)
    assert form =~ ~s(id="forum-login")
    refute form =~ ~s(id="forum-topic-form")

    assert_error_sent 404, fn -> get(conn, ~p"/forum/nieznany") end
  end

  test "twórcy mogą założyć wątek i odpowiedzieć, a goście filtrować wątki", %{conn: conn} do
    creator = found!(handle: "ola")
    respondent = found!(handle: "marta")
    {creator_conn, creator_csrf} = login(conn, creator)
    {reply_conn, reply_csrf} = login(conn, respondent)

    topic_path =
      creator_conn
      |> submit(~p"/forum", %{
        "_csrf_token" => creator_csrf,
        "topic" => topic_attrs(creator.id)
      })
      |> redirected_to(303)

    reply_path =
      reply_conn
      |> submit(topic_path <> "/odpowiedzi", %{
        "_csrf_token" => reply_csrf,
        "reply" => %{"author_id" => respondent.id, "body" => "  Podbij kontrast w tle.  "}
      })
      |> redirected_to(303)

    assert reply_path =~ topic_path <> "?page=1#odpowiedz-"

    thread = conn |> get(topic_path) |> html_response(200)
    assert thread =~ "Mój pierwszy plakat"
    assert thread =~ "Pokażę &lt;szkic&gt; i poproszę o opinię."
    assert thread =~ "Podbij kontrast w tle."
    assert thread =~ ~s(href="/i/ola")
    assert thread =~ ~s(href="/i/marta")

    feedback = conn |> get(~p"/forum?#{[category: "feedback"]}") |> html_response(200)
    assert feedback =~ topic_path
    assert feedback =~ "1 odpowiedź"

    workshop = conn |> get(~p"/forum?#{[category: "workshop"]}") |> html_response(200)
    refute workshop =~ "Mój pierwszy plakat"

    logout =
      reply_conn
      |> submit(~p"/forum/wyloguj", %{"_csrf_token" => reply_csrf})

    assert redirected_to(logout, 303) == ~p"/forum"
    assert logout |> recycle() |> get(~p"/api/me") |> json_response(401)
  end

  test "zapis sprawdza sesję, CSRF, autora i treść", %{conn: conn} do
    author = found!()
    other = found!()
    {session, csrf} = login(conn, author)

    assert conn
           |> submit(~p"/forum", %{"topic" => topic_attrs(author.id)})
           |> response(401)

    assert session
           |> submit(~p"/forum", %{"topic" => topic_attrs(author.id)})
           |> response(403)

    assert session
           |> submit(~p"/forum", %{"_csrf_token" => csrf, "topic" => topic_attrs(other.id)})
           |> html_response(403) =~ "Wybierz tożsamość dostępną w tej sesji."

    attrs = %{topic_attrs(author.id) | "category" => "nieznana", "title" => "   "}

    assert session
           |> submit(~p"/forum", %{"_csrf_token" => csrf, "topic" => attrs})
           |> html_response(422) =~ "Uzupełnij to pole."

    assert Repo.aggregate(Topic, :count) == 0
    {:ok, topic} = Forum.create_topic(author.id, topic_attrs(author.id))

    assert session
           |> submit(~p"/forum/#{topic.id}/odpowiedzi", %{
             "_csrf_token" => csrf,
             "reply" => %{"author_id" => author.id, "body" => "   "}
           })
           |> html_response(422) =~ "Wpisz odpowiedź."

    assert Repo.aggregate(Reply, :count) == 0
  end

  test "odbudowa projekcji tożsamości zachowuje dyskusje i powiązania z autorami", %{conn: conn} do
    author = found!(handle: "gala")
    {:ok, topic} = Forum.create_topic(author.id, topic_attrs(author.id))
    {:ok, _reply} = Forum.create_reply(topic, author.id, %{"body" => "Odpowiedź na forum."})

    Repo.update_all(from(i in Identity, where: i.id == ^author.id), set: [handle: "przeklamanie"])
    assert {:ok, %{applied?: true}} = Replay.run(apply: true)

    thread = conn |> get(~p"/forum/#{topic.id}") |> html_response(200)
    assert thread =~ ~s(href="/i/gala")
    assert thread =~ "Odpowiedź na forum."
  end

  defp topic_attrs(author_id) do
    %{
      "author_id" => author_id,
      "category" => "feedback",
      "title" => "Mój pierwszy plakat",
      "body" => "Pokażę <szkic> i poproszę o opinię."
    }
  end

  defp login(conn, state) do
    challenge = conn |> post(~p"/api/session/challenge") |> json_response(200)
    signature = Crypto.sign(:login, challenge["message"], state.auth.private)

    session =
      post(build_conn(), ~p"/api/session", %{
        nonce: challenge["nonce"],
        key: key_id(state.auth),
        signature: Crypto.encode(signature)
      })

    {recycle(session), json_response(session, 200)["csrf"]}
  end

  defp submit(conn, path, params) do
    conn
    |> put_req_header("content-type", "application/x-www-form-urlencoded")
    |> post(path, Plug.Conn.Query.encode(params))
  end
end
