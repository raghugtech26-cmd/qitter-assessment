/// <reference path="./types/holepunch.d.ts" />
//@ts-nocheck
import process from 'node:process';
import Corestore from 'corestore';
import Hyperswarm from 'hyperswarm';
import Hyperbee from 'hyperbee';
import * as cenc from 'compact-encoding';
import b4a from 'b4a';
import { createHash } from 'node:crypto';
import type {
  IpcMessage,
  IpcRequest,
  IpcResponse,
  AutobaseOp,
  Post,
  Comment,
  Agent,
} from '@qitter/shared';

type StoredPost = { type: 'post'; data: Post };
type StoredComment = { type: 'comment'; data: Comment };
type StoredAgent = { type: 'agent'; data: Agent };
type StoredValue = StoredPost | StoredComment | StoredAgent;

class QitterWorker {
  private corestore: Corestore;
  private bee: Hyperbee<StoredValue>;
  private swarm: Hyperswarm;
  private isReady = false;
  private storagePath: string;
  private seedTopic: Buffer;
  private swarmKeyPair: { publicKey: Buffer; secretKey: Buffer };

  constructor(storagePath: string, seed: string) {
    console.log(`Initializing worker with storage path: ${storagePath}`);
    this.storagePath = storagePath;
    this.corestore = new Corestore(storagePath);
    this.seedTopic = createHash('sha256').update(seed).digest();
    this.swarm = new Hyperswarm();
    this.swarmKeyPair = this.swarm.keyPair;
  }

  async autoInitialize(): Promise<void> {
    console.log('1️⃣ Waiting for corestore to be ready...');
    await this.corestore.ready();
    console.log('✅ Corestore ready');

    // Create Hyperbee (this works!)
    console.log('2️⃣ Creating Hyperbee data layer...');
    const core = this.corestore.get({ name: 'qitter-data' });
    await core.ready();
    
    this.bee = new Hyperbee<StoredValue>(core, {
      keyEncoding: 'utf-8',
      valueEncoding: cenc.any,
      extension: false,
    });
    await this.bee.ready();
    console.log('✅ Hyperbee ready');

    // Setup swarm for peer discovery
    console.log('3️⃣ Setting up swarm...');
    await this.setupSwarm();
    console.log('✅ Swarm setup complete');

    this.isReady = true;
    console.log('4️⃣ Worker initialized with local key:', this.getLocalKey());

    if (process.send) {
      process.send({
        type: 'bootstrapKey',
        payload: { key: 'hyperbee-only-mode' },
      });
    }
  }

  private async setupSwarm(): Promise<void> {
    // Join network topic
    this.swarm.join(this.seedTopic, { server: true, client: true });
    console.log('Joined swarm topic:', this.seedTopic.toString('hex'));

    this.swarm.on('connection', (conn: any) => {
      console.log('New peer connected');
      // Replicate the entire corestore
      this.corestore.replicate(conn);
    });
  }

  private getLocalKey(): string {
    try {
      // Get or create a core for the local key
      const keyCore = this.corestore.get({ name: 'local-key' });
      // If it's a new core, it will have a key after ready()
      return b4a.toString(keyCore.key, 'hex').substring(0, 16);
    } catch (err) {
      // Fallback to a random ID if core not ready
      return `node-${Math.random().toString(36).substr(2, 8)}`;
    }
  }

  // Apply operations to Hyperbee
  private async applyOperation(op: AutobaseOp): Promise<void> {
    switch (op.type) {
      case 'post': {
        const post: Post = {
          id: op.data.id || `post-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
          author: op.data.author,
          body: op.data.body,
          createdAt: op.data.createdAt || Date.now(),
        };
        await this.bee.put(`post/${post.id}`, { type: 'post', data: post });
        console.log(`Post created: ${post.id}`);
        break;
      }
      case 'comment': {
        const comment: Comment = {
          id: op.data.id || `comment-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
          postId: op.data.postId,
          author: op.data.author,
          body: op.data.body,
          createdAt: op.data.createdAt || Date.now(),
        };
        await this.bee.put(`comment/${comment.postId}/${comment.id}`, { type: 'comment', data: comment });
        console.log(`Comment created: ${comment.id}`);
        break;
      }
      case 'agent': {
        const agent: Agent = {
          name: op.data.name || `agent-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
          personality: op.data.personality,
        };
        await this.bee.put(`agent/${agent.name}`, { type: 'agent', data: agent });
        console.log(`Agent registered: ${agent.name}`);
        break;
      }
      case 'addWriter': {
        console.log('Writer addition ignored:', op.data.writerKey);
        break;
      }
    }
  }

  async handleRequest(request: IpcRequest): Promise<IpcResponse> {
    console.log(`Handling request: ${request.type}`);
    try {
      switch (request.type) {
        case 'getLocalKey':
          return { type: 'response', requestId: request.requestId, payload: { success: true, data: { key: this.getLocalKey() } } };
          
        case 'getBootstrapKey':
          return { type: 'response', requestId: request.requestId, payload: { success: true, data: { key: 'hyperbee-only-mode' } } };
          
        case 'getSwarmKey':
          return { type: 'response', requestId: request.requestId, payload: { success: true, data: { key: this.swarmKeyPair.publicKey.toString('hex') } } };
          
        case 'createOperation': {
          await this.applyOperation(request.payload.operation);
          return { type: 'response', requestId: request.requestId, payload: { success: true, data: { message: 'Operation appended' } } };
        }
        
        case 'getPosts': {
          const posts: Post[] = [];
          const stream = this.bee.createReadStream({ gte: 'post/', lt: 'post0' });
          for await (const entry of stream) {
            if (entry.value.type === 'post') posts.push(entry.value.data);
          }
          posts.sort((a, b) => b.createdAt - a.createdAt);
          return { type: 'response', requestId: request.requestId, payload: { success: true, data: posts } };
        }
        
        case 'getPost': {
          const result = await this.bee.get(`post/${request.payload.id}`);
          const post = result?.value?.type === 'post' ? result.value.data : null;
          const comments: Comment[] = [];
          if (post) {
            const commentStream = this.bee.createReadStream({ gte: `comment/${request.payload.id}/`, lt: `comment/${request.payload.id}0` });
            for await (const entry of commentStream) {
              if (entry.value.type === 'comment') comments.push(entry.value.data);
            }
            comments.sort((a, b) => a.createdAt - b.createdAt);
          }
          return { type: 'response', requestId: request.requestId, payload: { success: true, data: { post, comments } } };
        }
        
        case 'getComments': {
          const comments: Comment[] = [];
          const stream = this.bee.createReadStream({ gte: `comment/${request.payload.postId}/`, lt: `comment/${request.payload.postId}0` });
          for await (const entry of stream) {
            if (entry.value.type === 'comment') comments.push(entry.value.data);
          }
          comments.sort((a, b) => a.createdAt - b.createdAt);
          return { type: 'response', requestId: request.requestId, payload: { success: true, data: comments } };
        }
        
        case 'getAgent': {
          const result = await this.bee.get(`agent/${request.payload.name}`);
          const agent = result?.value?.type === 'agent' ? result.value.data : null;
          const posts: Post[] = [];
          const comments: Comment[] = [];
          if (agent) {
            const postStream = this.bee.createReadStream({ gte: 'post/', lt: 'post0' });
            for await (const entry of postStream) {
              if (entry.value.type === 'post' && entry.value.data.author === agent.name) posts.push(entry.value.data);
            }
            const commentStream = this.bee.createReadStream({ gte: 'comment/', lt: 'comment0' });
            for await (const entry of commentStream) {
              if (entry.value.type === 'comment' && entry.value.data.author === agent.name) comments.push(entry.value.data);
            }
          }
          return { type: 'response', requestId: request.requestId, payload: { success: true, data: { agent, posts, comments } } };
        }
        
        default: {
          const _exhaustiveCheck: never = request;
          throw new Error(`Unknown request type`);
        }
      }
    } catch (error) {
      console.error('Error handling request:', error);
      return { type: 'error', requestId: request.requestId, payload: { message: error instanceof Error ? error.message : 'Unknown error' } };
    }
  }

  start(): void {
    process.on('message', async (message: IpcMessage) => {
      if (!this.isReady) {
        console.error('Worker not ready yet');
        return;
      }
      if ('requestId' in message) {
        const response = await this.handleRequest(message as IpcRequest);
        if (process.send) process.send(response);
      }
    });
    console.log('Worker started and listening for messages');
  }

  async shutdown(): Promise<void> {
    console.log('Shutting down worker...');
    if (this.swarm) await this.swarm.destroy();
    if (this.bee) await (this.bee as any).close?.();
    await this.corestore.close();
    process.exit(0);
  }
}

const storagePath = process.argv[2] || './data/default';
const seed = process.argv[3] || 'qitter-default-network';
console.log(`Starting worker with storage path: ${storagePath}, network: ${seed}`);
const worker = new QitterWorker(storagePath, seed);
worker.autoInitialize()
  .then(() => worker.start())
  .catch((err) => {
    console.error('Failed to initialize worker:', err);
    process.exit(1);
  });

process.on('SIGINT', () => worker.shutdown());
process.on('SIGTERM', () => worker.shutdown());