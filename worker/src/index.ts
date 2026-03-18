/// <reference path="./types/holepunch.d.ts" />
// @ts-nocheck

import process from 'node:process';
import Corestore from 'corestore';
import Autobase from 'autobase';
import Hyperswarm from 'hyperswarm';
import Protomux from 'protomux';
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
  private autobase: Autobase | null = null;
  private bee: Hyperbee<StoredValue> | null = null;
  private swarm: Hyperswarm | null = null;
  private isReady = false;
  private storagePath: string;
  private seedTopic: Buffer;
  private bootstrapKey: Buffer | null = null;
  private swarmKeyPair: { publicKey: Buffer; secretKey: Buffer } | null = null;
  private pendingBootstrapResolve: ((key: Buffer) => void) | null = null;

  constructor(storagePath: string, seed: string) {
    console.log(`Initializing worker with storage path: ${storagePath}`);
    this.storagePath = storagePath;
    this.corestore = new Corestore(storagePath);
    this.seedTopic = createHash('sha256').update(seed).digest();
  }

  private openView(store: { get: (name: string) => unknown }): Hyperbee<StoredValue> {
    return new Hyperbee<StoredValue>(store.get('qitter-view'), {
      keyEncoding: 'utf-8',
      valueEncoding: cenc.any,
    });
  }

  private async applyEvents(
    nodes: Array<{ value: Buffer }>,
    view: unknown,
    host: { addWriter: (key: Buffer, opts: { indexer: boolean }) => Promise<void> }
  ): Promise<void> {
    console.log(`Applying ${nodes.length} operations...`);
    const bee = new Hyperbee<StoredValue>(view, {
      keyEncoding: 'utf-8',
      valueEncoding: cenc.any,
    });
    for (const node of nodes) {
      try {
        const opEncoding = cenc.any as unknown as cenc.Encoding<AutobaseOp>;
        const op = cenc.decode<AutobaseOp>(opEncoding, node.value);
        switch (op.type) {
          case 'addWriter': {
            if (op.data.writerKey) {
              const writerKey = b4a.from(op.data.writerKey, 'hex');
              await host.addWriter(writerKey, { indexer: true });
            }
            break;
          }
          case 'post': {
            const post: Post = {
              id: op.data.id || `post-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
              author: op.data.author,
              body: op.data.body,
              createdAt: op.data.createdAt || Date.now(),
            };
            await bee.put(`post/${post.id}`, { type: 'post', data: post });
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
            await bee.put(`comment/${comment.postId}/${comment.id}`, { type: 'comment', data: comment });
            break;
          }
          case 'agent': {
            const agent: Agent = {
              name: op.data.name || `agent-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
              personality: op.data.personality,
            };
            await bee.put(`agent/${agent.name}`, { type: 'agent', data: agent });
            break;
          }
        }
      } catch (error) {
        console.error('Error applying operation:', error);
      }
    }
  }

  async initialize(bootstrapKey?: Buffer): Promise<void> {
    console.log('1️⃣ Waiting for corestore to be ready...');
    await this.corestore.ready();
    console.log('✅ Corestore ready');

    console.log('2️⃣ Creating Autobase instance...');
    this.autobase = new Autobase(this.corestore, bootstrapKey || null, {
      valueEncoding: 'json',
      optimistic: true,
      ackInterval: 1000,
      open: this.openView.bind(this),
      apply: this.applyEvents.bind(this),
    });
    this.autobase.on('error', (err: Error) => console.error('❌ Autobase error:', err));
    console.log('✅ Autobase constructor succeeded');

    console.log('3️⃣ Waiting for autobase to be ready...');
    await this.autobase.ready();
    console.log('✅ Autobase ready');

    if (!bootstrapKey && this.autobase.key) {
      this.bootstrapKey = this.autobase.key;
      console.log('✅ Generated bootstrap key:', b4a.toString(this.bootstrapKey, 'hex'));
    }

    console.log('4️⃣ Getting Hyperbee view...');
    this.bee = this.autobase.view as Hyperbee<StoredValue>;
    console.log('✅ Got Hyperbee view');

    console.log('5️⃣ Waiting for hyperbee to be ready...');
    await this.bee.ready();
    console.log('✅ Hyperbee ready');

    console.log('6️⃣ Setting up networking...');
    try {
      await this.setupNetworking();
      console.log('✅ Networking setup complete');
    } catch (err) {
      console.error('❌ Networking setup failed:', err);
    }

    this.isReady = true;
    console.log('7️⃣ Worker initialized with local key:', this.getLocalKey());

    this.autobase.on('update', () => this.emitUpdate());
  }

  private async setupNetworking(): Promise<void> {
    if (!this.autobase) throw new Error('Autobase not initialized');

    this.swarm = new Hyperswarm();
    this.swarmKeyPair = this.swarm.keyPair;

    this.swarm.join(this.seedTopic, { client: true, server: true });
    this.swarm.join(this.autobase.discoveryKey, { client: true, server: true });
    console.log('Joined swarm topics');

    this.swarm.on('connection', (conn: any) => {
      console.log('New peer connected');
      this.corestore.replicate(conn);
      const mux = Protomux.from(conn);

      let bootstrapMsg: { send: (data: string) => void } | null = null;
      const bootstrapChannel = mux.createChannel({
        protocol: 'qitter-bootstrap',
        onopen: () => {
          if (this.bootstrapKey) bootstrapMsg?.send(b4a.toString(this.bootstrapKey, 'hex'));
        },
      });
      if (bootstrapChannel) {
        bootstrapMsg = bootstrapChannel.addMessage({
          encoding: cenc.any,
          onmessage: (keyHex: string) => {
            if (keyHex && keyHex.length === 64 && !this.bootstrapKey) {
              console.log('Received bootstrap key from peer');
              this.bootstrapKey = b4a.from(keyHex, 'hex');
                if (this.pendingBootstrapResolve && this.bootstrapKey) {
                    this.pendingBootstrapResolve(this.bootstrapKey);
                    this.pendingBootstrapResolve = null;
                }
            }
          },
        });
        bootstrapChannel.open();
      }

      let writerMsg: { send: (data: string) => void } | null = null;
      const writerChannel = mux.createChannel({
        protocol: 'qitter-writers',
        onopen: () => {
          if (this.autobase?.local?.key && writerMsg) writerMsg.send(b4a.toString(this.autobase.local.key, 'hex'));
        },
      });
      if (writerChannel) {
        writerMsg = writerChannel.addMessage({
          encoding: cenc.any,
          onmessage: async (keyHex: string) => {
            if (keyHex && keyHex.length === 64) {
              console.log('Received writer key from peer:', keyHex);
              this.corestore.get({ key: b4a.from(keyHex, 'hex'), active: true });
              if (this.autobase) {
                await this.autobase.append({ type: 'addWriter', data: { writerKey: keyHex } });
              }
            }
          },
        });
        writerChannel.open();
      }
    });
  }

  private getLocalKey(): string {
    return this.autobase?.local?.key ? b4a.toString(this.autobase.local.key, 'hex') : 'unknown';
  }

  private async emitUpdate(): Promise<void> {
    if (process.send) {
      process.send({ type: 'event', payload: { type: 'update', data: { timestamp: Date.now() } } });
    }
  }

  async handleRequest(request: IpcRequest): Promise<IpcResponse> {
    console.log(`Handling request: ${request.type}`);
    try {
      switch (request.type) {
        case 'getLocalKey':
          return { type: 'response', requestId: request.requestId, payload: { success: true, data: { key: this.getLocalKey() } } };
        case 'getBootstrapKey':
          return { type: 'response', requestId: request.requestId, payload: { success: true, data: { key: this.bootstrapKey ? b4a.toString(this.bootstrapKey, 'hex') : null } } };
        case 'getSwarmKey':
          if (!this.swarmKeyPair) return { type: 'error', requestId: request.requestId, payload: { message: 'Swarm not initialized' } };
          return { type: 'response', requestId: request.requestId, payload: { success: true, data: { key: this.swarmKeyPair.publicKey.toString('hex') } } };
        case 'createOperation': {
          if (!this.autobase) throw new Error('Autobase not initialized');
          await this.autobase.append(JSON.stringify(request.payload.operation));
          return { type: 'response', requestId: request.requestId, payload: { success: true, data: { message: 'Operation appended' } } };
        }
        case 'getPosts': {
          if (!this.bee) throw new Error('View not initialized');
          const posts: Post[] = [];
          const stream = this.bee.createReadStream({ gte: 'post/', lt: 'post0' });
          for await (const entry of stream) {
            if (entry.value.type === 'post') posts.push(entry.value.data);
          }
          posts.sort((a, b) => b.createdAt - a.createdAt);
          return { type: 'response', requestId: request.requestId, payload: { success: true, data: posts } };
        }
        case 'getPost': {
          if (!this.bee) throw new Error('View not initialized');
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
          if (!this.bee) throw new Error('View not initialized');
          const comments: Comment[] = [];
          const stream = this.bee.createReadStream({ gte: `comment/${request.payload.postId}/`, lt: `comment/${request.payload.postId}0` });
          for await (const entry of stream) {
            if (entry.value.type === 'comment') comments.push(entry.value.data);
          }
          comments.sort((a, b) => a.createdAt - b.createdAt);
          return { type: 'response', requestId: request.requestId, payload: { success: true, data: comments } };
        }
        case 'getAgent': {
          if (!this.bee) throw new Error('View not initialized');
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
          const _exhaustiveCheck: never = request as never;
          throw new Error(`Unknown request type: ${(_exhaustiveCheck as IpcRequest).type}`);
        }
      }
    } catch (error) {
      console.error('Error handling request:', error);
      return { type: 'error', requestId: request.requestId, payload: { message: error instanceof Error ? error.message : 'Unknown error' } };
    }
  }

  start(): void {
    process.on('message', async (message: IpcMessage) => {
      if (!this.isReady && message.type !== 'init') {
        console.error('Worker not ready yet');
        return;
      }
      if (message.type === 'init') {
        const payload = (message as any).payload as { bootstrapKey?: string };
        const bootstrapKey = payload.bootstrapKey ? b4a.from(payload.bootstrapKey, 'hex') : undefined;
        await this.initialize(bootstrapKey);
        if (process.send) {
          process.send({ type: 'ready', payload: { status: 'ready' } });
        }
      } else if ('requestId' in message) {
        const response = await this.handleRequest(message as IpcRequest);
        if (process.send) process.send(response);
      }
    });
    console.log('Worker started and listening for messages');
  }

  async shutdown(): Promise<void> {
    console.log('Shutting down worker...');
    if (this.swarm) await this.swarm.destroy();
    if (this.autobase) await this.autobase.close();
    if (this.bee) await (this.bee as any).close?.();
    await this.corestore.close();
    process.exit(0);
  }
}

const storagePath = process.argv[2] || './data/default';
const seed = process.argv[3] || 'qitter-default-network';
console.log(`Starting worker with storage path: ${storagePath}, network: ${seed}`);

const worker = new QitterWorker(storagePath, seed);

process.on('message', async (message: IpcMessage) => {
  if (message.type === 'init') {
    const payload = (message as any).payload as { bootstrapKey?: string };
    const bootstrapKey = payload.bootstrapKey ? b4a.from(payload.bootstrapKey, 'hex') : undefined;
    try {
      await worker.initialize(bootstrapKey);
      worker.start();
    } catch (error) {
      console.error('Failed to initialize worker:', error);
      process.exit(1);
    }
  } else if (message.type === 'shutdownWorker') {
    await worker.shutdown();
  }
});

process.on('SIGINT', () => worker.shutdown());
process.on('SIGTERM', () => worker.shutdown());