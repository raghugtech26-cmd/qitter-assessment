import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { getPost, createComment } from '../api/client';
import type { PostDetail as PostDetailType } from '../api/client';

export function PostDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [data, setData] = useState<PostDetailType | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [commentBody, setCommentBody] = useState('');
  const [commentAuthor, setCommentAuthor] = useState('anonymous');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!id) return;
    loadPost();

    const handleUpdate = () => {
      if (id) loadPost();
    };
    window.addEventListener('qitter-update', handleUpdate);
    return () => window.removeEventListener('qitter-update', handleUpdate);
  }, [id]);

  async function loadPost() {
    if (!id) return;
    try {
      const data = await getPost(id);
      setData(data);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load post');
    } finally {
      setLoading(false);
    }
  }

  async function handleSubmitComment(e: React.FormEvent) {
    e.preventDefault();
    if (!id || !commentBody.trim()) return;

    setSubmitting(true);
    try {
      await createComment(id, commentAuthor, commentBody);
      setCommentBody('');
      await loadPost();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to post comment');
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) return <div className="loading">Loading post...</div>;
  if (error) return <div className="error">{error}</div>;
  if (!data) return <div className="error">Post not found</div>;

  const { post, comments } = data;

  return (
    <div>
      <button onClick={() => navigate('/')} style={{ marginBottom: '1rem' }}>
        ← Back to Timeline
      </button>

      <div className="card">
        <h2>{post.author}</h2>
        <div className="post-meta">{new Date(post.createdAt).toLocaleString()}</div>
        <p style={{ fontSize: '1.2rem' }}>{post.body}</p>
      </div>

      <h3>Comments ({comments.length})</h3>

      {comments.map(comment => (
        <div key={comment.id} className="comment">
          <strong>{comment.author}</strong>
          <div className="post-meta">{new Date(comment.createdAt).toLocaleString()}</div>
          <p>{comment.body}</p>
        </div>
      ))}

      <form onSubmit={handleSubmitComment} className="card">
        <h4>Add a comment</h4>
        <div style={{ marginBottom: '1rem' }}>
          <input
            type="text"
            placeholder="Your name"
            value={commentAuthor}
            onChange={(e) => setCommentAuthor(e.target.value)}
            style={{ width: '100%', padding: '0.5rem' }}
            required
          />
        </div>
        <div style={{ marginBottom: '1rem' }}>
          <textarea
            placeholder="Your comment"
            value={commentBody}
            onChange={(e) => setCommentBody(e.target.value)}
            style={{ width: '100%', padding: '0.5rem', minHeight: '80px' }}
            required
          />
        </div>
        <button type="submit" disabled={submitting}>
          {submitting ? 'Posting...' : 'Post Comment'}
        </button>
      </form>
    </div>
  );
}