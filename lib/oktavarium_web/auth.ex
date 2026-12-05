defmodule OktavariumWeb.Auth do
  @moduledoc false
  import Plug.Conn

  alias Oktavarium.Sessions
  alias Oktavarium.Sessions.Session
  alias OktavariumWeb.ApiError

  @cookie "oktavarium_session"

  def cookie_name, do: @cookie

  def load_session(conn, _opts) do
    conn = fetch_cookies(conn)
    assign(conn, :session, Sessions.get(conn.cookies[@cookie]))
  end

  def require_session(%{assigns: %{session: %{}}} = conn, _opts), do: conn

  def require_session(conn, _opts), do: conn |> ApiError.send(:unauthenticated) |> halt()

  def verify_csrf(%{assigns: %{session: %Session{} = session}} = conn, _opts) do
    with [given] <- get_req_header(conn, "x-csrf-token"),
         true <- valid_csrf?(session, given) do
      conn
    else
      _ -> conn |> ApiError.send(:invalid_csrf) |> halt()
    end
  end

  def verify_csrf(conn, _opts), do: conn |> ApiError.send(:unauthenticated) |> halt()

  def valid_csrf?(%Session{csrf: expected}, given) when is_binary(given) do
    byte_size(given) == byte_size(expected) and Plug.Crypto.secure_compare(given, expected)
  end

  def valid_csrf?(_session, _given), do: false

  @doc "Ustawia ciasteczko sesji."
  def put_session_cookie(conn, token) do
    put_resp_cookie(conn, @cookie, token,
      http_only: true,
      same_site: "Strict",
      secure: Application.get_env(:oktavarium, :secure_cookies, false),
      max_age: Sessions.session_ttl(),
      path: "/"
    )
  end

  def end_session(conn) do
    Sessions.logout(conn.cookies[@cookie])
    delete_resp_cookie(conn, @cookie, path: "/")
  end
end
