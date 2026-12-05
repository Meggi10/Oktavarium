defmodule Oktavarium.Forum.Topic do
  @moduledoc false
  use Ecto.Schema
  import Ecto.Changeset

  alias Oktavarium.Identities.Identity

  @categories [
    feedback: "Opinie o pracach",
    collaboration: "Współpraca",
    workshop: "Warsztat"
  ]

  schema "forum_topics" do
    belongs_to :author, Identity, type: :string
    field :category, Ecto.Enum, values: Keyword.keys(@categories)
    field :title, :string
    field :body, :string
    timestamps(updated_at: false)
  end

  def categories, do: @categories

  def changeset(topic, attrs) do
    topic
    |> cast(attrs, [:category, :title, :body])
    |> update_change(:title, &String.trim/1)
    |> update_change(:body, &String.trim/1)
    |> validate_required([:category, :title, :body], message: "Uzupełnij to pole.")
    |> validate_required([:author_id], message: "Wybierz tożsamość dostępną w tej sesji.")
    |> validate_length(:title, max: 120, message: "Tytuł może mieć najwyżej 120 znaków.")
    |> validate_length(:body, max: 5000, message: "Treść może mieć najwyżej 5000 znaków.")
  end
end
