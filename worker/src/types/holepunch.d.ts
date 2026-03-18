// holepunch.d.ts – complete type declarations for all Holepunch modules
import { Duplex } from 'stream';

declare module 'corestore' {
  import { EventEmitter } from 'events';
  export interface CoreGetOptions {
    name?: string;
    key?: Buffer;
    active?: boolean;
  }
  export interface CoreInstance {
    key: Buffer;
    discoveryKey: Buffer;
    readonly writable: boolean;
    readonly readable: boolean;
    append(data: Buffer | Uint8Array | string): Promise<number>;
    get(index: number, options?: { wait?: boolean }): Promise<Buffer | null>;
    ready(): Promise<void>;
    close(): Promise<void>;
  }
  export default class Corestore extends EventEmitter {
    constructor(storage: string | (() => unknown));
    get(opts: string | CoreGetOptions): CoreInstance;
    namespace(name: string): Corestore;
    ready(): Promise<void>;
    close(): Promise<void>;
    replicate(stream: unknown): unknown;
  }
}

declare module 'autobase' {
  import { EventEmitter } from 'events';
  import Corestore from 'corestore';
  import { Duplex } from 'stream';

  export interface HypercoreInstance {
    key: Buffer;
    discoveryKey: Buffer;
    readonly writable: boolean;
    readonly readable: boolean;
    append(data: Buffer | Uint8Array | string): Promise<number>;
    get(index: number, options?: { wait?: boolean }): Promise<Buffer | null>;
    ready(): Promise<void>;
    close(): Promise<void>;
    update(): Promise<void>;
    length: number;
  }
  export interface AutobaseNode {
    key: Buffer;
    value: Buffer;
    length: number;
  }
  export interface AutobaseOptions {
    inputs?: HypercoreInstance[];
    outputs?: HypercoreInstance[];
    localInput?: HypercoreInstance;
    localOutput?: HypercoreInstance;
    apply?: (nodes: AutobaseNode[], view: unknown, base: Autobase) => Promise<void>;
    open?: (store: any) => unknown;
    valueEncoding?: string;
    optimistic?: boolean;
    ackInterval?: number;
  }
  export default class Autobase extends EventEmitter {
    constructor(store: Corestore, bootstrapKey: Buffer | string | null, opts: AutobaseOptions);
    readonly key: Buffer;
    readonly discoveryKey: Buffer;
    readonly local: { key: Buffer };
    readonly view: unknown;
    readonly outputs: HypercoreInstance[];
    append(value: Buffer | Uint8Array | string | object): Promise<number>;
    ready(): Promise<void>;
    close(): Promise<void>;
    addWriter(writerKey: Buffer, opts?: { indexer: boolean }): Promise<void>;
    removeWriter(writerKey: Buffer): Promise<void>;
    replicate(isInitiator: boolean): Duplex;
    update(): Promise<void>;
    on(event: 'update', listener: () => void): this;
    on(event: string, listener: (...args: unknown[]) => void): this;
  }
}

declare module 'hyperbee' {
  import { EventEmitter } from 'events';
  export interface HyperbeeOptions {
    keyEncoding?: string;
    valueEncoding?: unknown;
    extension?: boolean;
  }
  export interface HyperbeeGetResult<T = unknown> {
    key: string;
    value: T;
    seq: number;
  }
  export interface HyperbeePutResult {
    seq: number;
  }
  export interface HyperbeeStreamOptions {
    gt?: string;
    gte?: string;
    lt?: string;
    lte?: string;
    reverse?: boolean;
    limit?: number;
  }
  export interface HyperbeeStreamEntry<T = unknown> {
    key: string;
    value: T;
    seq: number;
  }
  export default class Hyperbee<T = unknown> extends EventEmitter {
    constructor(db: unknown, opts?: HyperbeeOptions);
    ready(): Promise<void>;
    get(key: string): Promise<HyperbeeGetResult<T> | null>;
    put(key: string, value: T): Promise<HyperbeePutResult>;
    del(key: string): Promise<void>;
    createReadStream(opts?: HyperbeeStreamOptions): AsyncIterable<HyperbeeStreamEntry<T>>;
  }
}

declare module 'compact-encoding' {
  export interface Encoding<T> {
    encode: (value: T) => Buffer;
    decode: (buffer: Buffer) => T;
    byteLength?: (value: T) => number;
  }
  export const any: Encoding<any>;
  export const buffer: Encoding<Buffer>;
  export function encode<T>(encoding: Encoding<T>, value: T): Buffer;
  export function decode<T>(encoding: Encoding<T>, buffer: Buffer): T;
}

declare module 'hyperswarm' {
  import { EventEmitter } from 'events';
  import { Duplex } from 'stream';

  export interface HyperswarmOptions {
    keyPair?: { publicKey: Buffer; secretKey: Buffer };
    maxPeers?: number;
    firewall?: (remotePublicKey: Buffer, handshakeData: any) => boolean;
  }
  export interface SwarmConnection extends Duplex {
    peer: { publicKey: Buffer };
  }
  export default class Hyperswarm extends EventEmitter {
    constructor(opts?: HyperswarmOptions);
    keyPair: { publicKey: Buffer; secretKey: Buffer };
    join(topic: Buffer, opts?: { client?: boolean; server?: boolean }): void;
    leave(topic: Buffer): void;
    connect(peer: { publicKey: Buffer }): SwarmConnection;
    on(event: 'connection', listener: (connection: SwarmConnection, info: any) => void): this;
    on(event: 'update', listener: () => void): this;
    destroy(): Promise<void>;
  }
}

declare module 'protomux' {
  import { EventEmitter } from 'events';
  import { Duplex } from 'stream';

  export interface MessageOptions<T> {
    encoding: any;
    onmessage: (data: T) => void;
  }
  export interface MessageHandle<T> {
    send(data: T): void;
  }
  export interface ChannelOptions {
    protocol: string;
    id?: Buffer;
    handshake?: Buffer;
    onopen?: () => void;
    onclose?: () => void;
  }
  export interface Channel extends Duplex {
    addMessage<T>(opts: MessageOptions<T>): MessageHandle<T>;
    open(): void;
    close(): void;
  }
  export default class Protomux extends EventEmitter {
    static from(stream: any): Protomux;
    createChannel(opts: ChannelOptions): Channel | null;
  }
}

declare module 'b4a' {
  export function from(value: string | Buffer | Uint8Array, encoding?: string): Buffer;
  export function toString(buffer: Buffer | Uint8Array, encoding?: string): string;
  export function isBuffer(value: unknown): boolean;
  export function alloc(size: number): Buffer;
  export function allocUnsafe(size: number): Buffer;
  export function concat(buffers: (Buffer | Uint8Array)[], totalLength?: number): Buffer;
  export function equals(a: Buffer | Uint8Array, b: Buffer | Uint8Array): boolean;
  export function randomBytes(size: number): Buffer;
}