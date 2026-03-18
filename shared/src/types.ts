// Core data models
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

// Autobase operations
export interface PostOp {
  type: 'post';
  data: Omit<Post, 'id' | 'createdAt'> & { id?: string; createdAt?: number };
}

export interface CommentOp {
  type: 'comment';
  data: Omit<Comment, 'id' | 'createdAt'> & { id?: string; createdAt?: number };
}

export interface AgentOp {
  type: 'agent';
  data: Omit<Agent, 'name'> & { name?: string };
}

export interface AddWriterOp {
  type: 'addWriter';
  data: { writerKey: string };
}

export type AutobaseOp = PostOp | CommentOp | AgentOp | AddWriterOp;

// Payload types
export interface GetPostsPayload {
  cursor?: string;
  limit?: number;
}

export interface GetPostPayload {
  id: string;
}

export interface GetAgentPayload {
  name: string;
}

export interface SubscribePayload {
  eventType: 'post' | 'comment' | 'agent' | 'all';
}

export interface CreateOperationPayload {
  operation: AutobaseOp;
}

// IPC Request types
export interface GetPostsRequest {
  type: 'getPosts';
  requestId: string;
  payload: GetPostsPayload;
}

export interface GetPostRequest {
  type: 'getPost';
  requestId: string;
  payload: GetPostPayload;
}

export interface GetCommentsRequest {
  type: 'getComments';
  requestId: string;
  payload: { postId: string };
}

export interface GetAgentRequest {
  type: 'getAgent';
  requestId: string;
  payload: GetAgentPayload;
}

export interface GetLocalKeyRequest {
  type: 'getLocalKey';
  requestId: string;
  payload: Record<string, never>;
}

export interface SubscribeRequest {
  type: 'subscribe';
  requestId: string;
  payload: SubscribePayload;
}

export interface CreateOperationRequest {
  type: 'createOperation';
  requestId: string;
  payload: CreateOperationPayload;
}

export interface GetBootstrapKeyRequest {
  type: 'getBootstrapKey';
  requestId: string;
  payload: Record<string, never>;
}

// export interface InitWorkerRequest {
//   type: 'initWorker';
//   requestId: string;
//   payload: {
//     bootstrapKey?: string;
//   };
// }

export interface ShutdownWorkerRequest {
  type: 'shutdownWorker';
  requestId: string;
  payload: Record<string, never>;
}

export interface GetSwarmKeyRequest {
  type: 'getSwarmKey';
  requestId: string;
  payload: Record<string, never>;
}

export interface InitWorkerRequest {
  type: 'init';
  requestId: string;
  payload: {
    storagePath: string;
    bootstrapKey?: string;
    writerMode: 'writer' | 'reader';
  };
}

export type IpcRequest = 
  | GetPostsRequest
  | GetPostRequest
  | GetCommentsRequest
  | GetAgentRequest
  | GetLocalKeyRequest
  | GetBootstrapKeyRequest
  | InitWorkerRequest
  | GetSwarmKeyRequest
  | ShutdownWorkerRequest
  | CreateOperationRequest;

// IPC Response types
export interface IpcResponseSuccess {
  type: 'response';
  requestId: string;
  payload: {
    success: true;
    data: unknown;
  };
}

export interface IpcResponseError {
  type: 'error';
  requestId: string;
  payload: {
    message: string;
    code?: number;
  };
}

export interface IpcResponseEvent {
  type: 'event';
  payload: IpcEvent;
}

export type IpcResponse = IpcResponseSuccess | IpcResponseError | IpcResponseEvent;

// Event types
export interface PostCreatedEventData {
  post: Post;
  timestamp: number;
}

export interface CommentCreatedEventData {
  comment: Comment;
  timestamp: number;
}

export interface AgentRegisteredEventData {
  agent: Agent;
  timestamp: number;
}

export interface WriterAddedEventData {
  writerKey: string;
  timestamp: number;
}

export interface UpdateEventData {
  timestamp: number;
}

export type IpcEvent = 
  | { type: 'postCreated'; data: PostCreatedEventData }
  | { type: 'commentCreated'; data: CommentCreatedEventData }
  | { type: 'agentRegistered'; data: AgentRegisteredEventData }
  | { type: 'writerAdded'; data: WriterAddedEventData }
  | { type: 'update'; data: UpdateEventData };

// Worker state
export interface WorkerState {
  isReady: boolean;
  writerKey?: string;
  discoveryKey?: string;
  peers: number;
}

// API Response types
export interface PostsResponse {
  posts: Post[];
  nextCursor?: string;
}

export interface PostDetailResponse {
  post: Post;
  comments: Comment[];
}

export interface AgentProfileResponse {
  agent: Agent;
  posts: Post[];
  comments: Comment[];
}

// For generic message handling
export type IpcMessage = IpcRequest | IpcResponse;