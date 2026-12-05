defmodule Oktavarium.Forum.Reply do
  @moduledoc false
  use Ecto.Schema
  import Ecto.Changeset

  alias Oktavarium.Forum.Topic
  alias Oktavarium.Identities.Identity

  schema "forum_replies" do
    belongs_to :topic, Topic
    belongs_to :author, Identity, type: :string
    field :body, :string
    timestamps(updated_at: false)
  end

  def changeset(reply, attrs) do
    reply
    |> cast(attrs, [:body])
    |> update_change(:body, &String.trim/1)
    |> validate_required([:body], message: "Wpisz odpowiedź.")
    |> validate_required([:author_id], message: "Wybierz tożsamość dostępną w tej sesji.")
    |> validate_length(:body, max: 3000, message: "Odpowiedź może mieć najwyżej 3000 znaków.")
    |> foreign_key_constraint(:topic_id)
  end
end
