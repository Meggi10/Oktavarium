defmodule Oktavarium.Forum do
  @moduledoc "Publiczne dyskusje przypisane do tożsamości platformy."
  import Ecto.Query

  alias Oktavarium.Forum.{Reply, Topic}
  alias Oktavarium.Repo

  @topics_per_page 20
  @replies_per_page 30
  @max_id 9_223_372_036_854_775_807

  defdelegate categories(), to: Topic

  def category(value) do
    case Ecto.Enum.cast_value(Topic, :category, value) do
      {:ok, category} -> category
      :error -> nil
    end
  end

  def page(value) do
    case positive_integer(value) do
      page when is_integer(page) and page <= div(@max_id, @replies_per_page) -> page
      _ -> 1
    end
  end

  def list_topics(category, page) do
    query = from t in Topic, order_by: [desc: t.id], preload: [:author]
    query = if category, do: where(query, [t], t.category == ^category), else: query
    {topics, more?} = paginate(query, page, @topics_per_page)
    ids = Enum.map(topics, & &1.id)

    counts =
      Repo.all(
        from r in Reply,
          where: r.topic_id in ^ids,
          group_by: r.topic_id,
          select: {r.topic_id, count(r.id)}
      )
      |> Map.new()

    {Enum.map(topics, &{&1, Map.get(counts, &1.id, 0)}), more?}
  end

  def get_topic(id) do
    with id when is_integer(id) <- positive_integer(id),
         %Topic{} = topic <- Repo.get(Topic, id) do
      Repo.preload(topic, :author)
    else
      _ -> nil
    end
  end

  def list_replies(topic, page) do
    from(r in Reply, where: r.topic_id == ^topic.id, order_by: [asc: r.id], preload: [:author])
    |> paginate(page, @replies_per_page)
  end

  def reply_page(reply) do
    position =
      from(r in Reply, where: r.topic_id == ^reply.topic_id and r.id <= ^reply.id)
      |> Repo.aggregate(:count, :id)

    div(position - 1, @replies_per_page) + 1
  end

  def create_topic(author_id, attrs) do
    %Topic{author_id: author_id}
    |> Topic.changeset(attrs)
    |> Repo.insert()
  end

  def create_reply(topic, author_id, attrs) do
    %Reply{topic_id: topic.id, author_id: author_id}
    |> Reply.changeset(attrs)
    |> Repo.insert()
  end

  defp paginate(query, page, size) do
    entries = Repo.all(from row in query, limit: ^(size + 1), offset: ^((page - 1) * size))
    {entries, extra} = Enum.split(entries, size)
    {entries, extra != []}
  end

  defp positive_integer(value) when is_binary(value) and byte_size(value) <= 19 do
    case Integer.parse(value) do
      {number, ""} when number in 1..@max_id -> number
      _ -> nil
    end
  end

  defp positive_integer(_other), do: nil
end
