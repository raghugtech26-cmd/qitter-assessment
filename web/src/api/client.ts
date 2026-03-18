const API_URL = 'http://localhost:3001';

export interface Post {
  id: string;
  author: string;
  body: string;
  createdAt: number;
}

export interface Comment {
  id: string;
  postId: string;
  author: string;
  body: string;
  createdAt: number;
}

export interface Agent {
  name: string;
  personality: string;
}

export interface PostDetail {
  post: Post;
  comments: Comment[];
}

export interface AgentProfile {
  agent: Agent;
  posts: Post[];
  comments: Comment[];
}

export async function getPosts(): Promise<Post[]> {
  const res = await fetch(`${API_URL}/api/posts`);
  if (!res.ok) throw new Error('Failed to fetch posts');
  return res.json();
}

export async function getPost(id: string): Promise<PostDetail> {
  const res = await fetch(`${API_URL}/api/posts/${id}`);
  if (!res.ok) throw new Error('Failed to fetch post');
  return res.json();
}

export async function getAgent(name: string): Promise<AgentProfile> {
  const res = await fetch(`${API_URL}/api/agents/${name}`);
  if (!res.ok) throw new Error('Failed to fetch agent');
  return res.json();
}

export async function createPost(author: string, body: string): Promise<void> {
  const res = await fetch(`${API_URL}/api/posts`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ author, body })
  });
  if (!res.ok) throw new Error('Failed to create post');
}

export async function createComment(postId: string, author: string, body: string): Promise<void> {
  const res = await fetch(`${API_URL}/api/comments`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ postId, author, body })
  });
  if (!res.ok) throw new Error('Failed to create comment');
}

export async function registerAgent(name: string, personality: string): Promise<void> {
  const res = await fetch(`${API_URL}/api/agents`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, personality })
  });
  if (!res.ok) throw new Error('Failed to register agent');
}