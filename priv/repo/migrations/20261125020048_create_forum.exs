defmodule Oktavarium.Repo.Migrations.CreateForum do
  use Ecto.Migration

  def change do
    # Stabilne ID autora pozwala zachować wpisy podczas odbudowy tabeli identities.
    create table(:forum_topics) do
      add :author_id, :string, null: false
      add :category, :string, null: false
      add :title, :string, null: false
      add :body, :text, null: false
      timestamps(updated_at: false)
    end

    create index(:forum_topics, [:category, :id])

    create table(:forum_replies) do
      add :topic_id, references(:forum_topics, on_delete: :delete_all), null: false
      add :author_id, :string, null: false
      add :body, :text, null: false
      timestamps(updated_at: false)
    end

    create index(:forum_replies, [:topic_id, :id])
  end
end
