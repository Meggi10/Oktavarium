defmodule OktavariumWeb.Endpoint do
  use Phoenix.Endpoint, otp_app: :oktavarium

  # strony tożsamości na subdomenach
  plug OktavariumWeb.SitePlug

  plug Plug.Static,
    at: "/",
    from: {:oktavarium, "priv/static"},
    gzip: false,
    only: OktavariumWeb.static_paths()

  plug Plug.RequestId
  plug Plug.Telemetry, event_prefix: [:phoenix, :endpoint]

  # Koperty i tekstowe formularze mieszczą się w 64 KiB. Pliki są czytane osobno.
  plug Plug.Parsers,
    parsers: [:urlencoded, :json],
    pass: ["*/*"],
    length: 65_536,
    json_decoder: Phoenix.json_library()

  plug Plug.Head
  plug OktavariumWeb.Router
end
