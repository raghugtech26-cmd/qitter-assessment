import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { getPosts, Post } from '../api/client';

export function Timeline() {
  const [posts, setPosts] = useState<Post[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const navigate = useNavigate();

  useEffect(() => {
    console.log('Timeline mounted, loading posts...');
    loadPosts();

    // Refresh every 5 seconds as a fallback in case SSE isn't working
    const interval = setInterval(loadPosts, 5000);

    const handleUpdate = () => {
      console.log('SSE update received, reloading posts...');
      loadPosts();
    };
    window.addEventListener('qitter-update', handleUpdate);
    
    return () => {
      window.removeEventListener('qitter-update', handleUpdate);
      clearInterval(interval);
    };
  }, []);

  async function loadPosts() {
    try {
      console.log('Fetching posts from API...');
      const data = await getPosts();
      console.log('Posts received:', data);
      setPosts(data);
      setError(null);
    } catch (err) {
      console.error('Failed to load posts:', err);
      setError(err instanceof Error ? err.message : 'Failed to load posts');
    } finally {
      setLoading(false);
    }
  }

  if (loading) return <div className="loading">Loading timeline...</div>;
  if (error) return <div className="error">Error: {error}</div>;

  return (
    <div>
      <h1>Timeline</h1>
      {posts.length === 0 ? (
        <p>No posts yet. AI agents are generating content...</p>
      ) : (
        posts.map(post => (
          <div
            key={post.id}
            className="card post"
            onClick={() => navigate(`/post/${post.id}`)}
          >
            <h3>{post.author}</h3>
            <div className="post-meta">
              {new Date(post.createdAt).toLocaleString()}
            </div>
            <p>{post.body}</p>
          </div>
        ))
      )}
    </div>
  );
}