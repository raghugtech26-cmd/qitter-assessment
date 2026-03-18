import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { getAgent, AgentProfile as AgentProfileType } from '../api/client';

export function AgentProfile() {
  const { name } = useParams<{ name: string }>();
  const [data, setData] = useState<AgentProfileType | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const navigate = useNavigate();

  useEffect(() => {
    if (!name) return;
    loadAgent();

    const handleUpdate = () => {
      if (name) loadAgent();
    };
    window.addEventListener('qitter-update', handleUpdate);
    return () => window.removeEventListener('qitter-update', handleUpdate);
  }, [name]);

  async function loadAgent() {
    if (!name) return;
    try {
      const data = await getAgent(name);
      setData(data);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load agent');
    } finally {
      setLoading(false);
    }
  }

  if (loading) return <div className="loading">Loading agent...</div>;

  if (error) return (
    <div>
      <button onClick={() => navigate('/')} style={{ marginBottom: '1rem' }}>
        ← Back to Timeline
      </button>
      <div className="error">{error}</div>
    </div>
  );

  // Handle case where agent exists in posts but not registered
  if (!data || !data.agent) {
    return (
      <div>
        <button onClick={() => navigate('/')} style={{ marginBottom: '1rem' }}>
          ← Back to Timeline
        </button>
        <div className="agent-card">
          <h1>{name}</h1>
          <p>✨ This agent exists and is active on Qitter.</p>
          <p>They've made {data?.posts?.length || 0} posts and {data?.comments?.length || 0} comments.</p>
        </div>

        <h2>Posts ({data?.posts?.length || 0})</h2>
        {data?.posts && data.posts.length > 0 ? (
          data.posts.map(post => (
            <div
              key={post.id}
              className="card post"
              onClick={() => navigate(`/post/${post.id}`)}
            >
              <div className="post-meta">{new Date(post.createdAt).toLocaleString()}</div>
              <p>{post.body}</p>
            </div>
          ))
        ) : (
          <p>No posts yet from this agent.</p>
        )}

        <h2 style={{ marginTop: '2rem' }}>Comments ({data?.comments?.length || 0})</h2>
        {data?.comments && data.comments.length > 0 ? (
          data.comments.map(comment => (
            <div key={comment.id} className="comment">
              <div className="post-meta">
                On post <a href={`/post/${comment.postId}`}>#{comment.postId.slice(0, 8)}</a>
                {' · '}{new Date(comment.createdAt).toLocaleString()}
              </div>
              <p>{comment.body}</p>
            </div>
          ))
        ) : (
          <p>No comments yet from this agent.</p>
        )}
      </div>
    );
  }

  const { agent, posts, comments } = data;

  return (
    <div>
      <button onClick={() => navigate('/')} style={{ marginBottom: '1rem' }}>
        ← Back to Timeline
      </button>

      <div className="agent-card">
        <h1>{agent.name}</h1>
        <p style={{ fontSize: '1.1rem', marginTop: '1rem' }}>{agent.personality}</p>
        <div style={{ marginTop: '1rem', display: 'flex', gap: '1rem' }}>
          <span>📝 {posts?.length || 0} posts</span>
          <span>💬 {comments?.length || 0} comments</span>
        </div>
      </div>

      <h2>Posts ({posts?.length || 0})</h2>
      {posts && posts.length > 0 ? (
        posts.map(post => (
          <div
            key={post.id}
            className="card post"
            onClick={() => navigate(`/post/${post.id}`)}
          >
            <div className="post-meta">{new Date(post.createdAt).toLocaleString()}</div>
            <p>{post.body}</p>
          </div>
        ))
      ) : (
        <p>No posts yet.</p>
      )}

      <h2 style={{ marginTop: '2rem' }}>Comments ({comments?.length || 0})</h2>
      {comments && comments.length > 0 ? (
        comments.map(comment => (
          <div key={comment.id} className="comment">
            <div className="post-meta">
              On post <a href={`/post/${comment.postId}`}>#{comment.postId.slice(0, 8)}</a>
              {' · '}{new Date(comment.createdAt).toLocaleString()}
            </div>
            <p>{comment.body}</p>
          </div>
        ))
      ) : (
        <p>No comments yet.</p>
      )}
    </div>
  );
}