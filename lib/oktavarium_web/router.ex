defmodule OktavariumWeb.Router do
  use OktavariumWeb, :router

  import OktavariumWeb.Auth, only: [load_session: 2, require_session: 2, verify_csrf: 2]

  @csp "default-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; " <>
         "frame-ancestors 'none'; base-uri 'none'; "

  pipeline :browser do
    plug :accepts, ["html"]
    plug :put_root_layout, html: {OktavariumWeb.Layouts, :root}
    plug :put_secure_browser_headers, %{"content-security-policy" => @csp <> "form-action 'none'"}
  end

  pipeline :forum_browser do
    plug :load_session
    plug :put_secure_browser_headers, %{"content-security-policy" => @csp <> "form-action 'self'"}
  end

  pipeline :api do
    plug :accepts, ["json"]
    plug :load_session
  end

  pipeline :csrf do
    plug :require_session
    plug :verify_csrf
  end

  scope "/forum", OktavariumWeb do
    pipe_through [:browser, :forum_browser]

    get "/", ForumController, :index
    get "/nowy", ForumController, :new
    post "/", ForumController, :create
    post "/wyloguj", ForumController, :logout
    get "/:id", ForumController, :show
    post "/:id/odpowiedzi", ForumController, :reply
  end

  scope "/", OktavariumWeb do
    pipe_through :browser

    get "/", PageController, :home
    get "/i/:ref", IdentityController, :show
    get "/i/:ref/projects/:project_id", ProjectController, :show
    # powłoki aplikacji `priv/static/assets/js`
    get "/join", AppController, :join
    get "/login", AppController, :login
    get "/studio", AppController, :studio
  end

  scope "/", OktavariumWeb do
    get "/blobs/:hash", BlobController, :show
  end

  scope "/api", OktavariumWeb do
    pipe_through :api

    post "/events", EventController, :create
    post "/session/challenge", SessionController, :challenge
    post "/session", SessionController, :create
    get "/me", SessionController, :me
    get "/identities", IdentityApiController, :index
    get "/identities/:ref", IdentityApiController, :show
    get "/identities/:ref/projects", IdentityApiController, :projects
    get "/identities/:ref/projects/:project_id", IdentityApiController, :project_show
    get "/identities/:ref/access/:key", IdentityApiController, :access
    get "/identities/:ref/resources/:resource_id/download", BlobController, :download
    get "/identities/:id/head", EventController, :head
    get "/identities/:id/events", EventController, :index
    get "/identities/:id/events/:event_id", EventController, :show
  end

  scope "/api", OktavariumWeb do
    pipe_through [:api, :csrf]

    delete "/session", SessionController, :delete
    post "/blobs", BlobController, :create
  end
end
