import Link from 'next/link';
import { formatDistanceToNow } from 'date-fns';

export default function StoryCard({ story }) {
  const formattedDate = formatDistanceToNow(new Date(story.createdAt), { addSuffix: true });

  return (
    <div className="card story-card h-100 border-0 shadow-sm">
      <div className="story-image">
        <img
          src={story.coverImage}
          className="card-img-top"
          alt={story.title}
          width="100%"
          height="200"
        />
      </div>
      <div className="card-body">
        <h3 className="card-title h5 mb-2">
          <Link href={`/stories/${story._id}`} className="text-decoration-none stretched-link">
            {story.title}
          </Link>
        </h3>
        <p className="card-text text-muted small mb-2">
          By {story.author.name} · {formattedDate} · {story.readTime} read
        </p>
        <p className="card-text">{story.excerpt}</p>
      </div>
    </div>
  );
}