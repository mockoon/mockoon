// extend Express' Request type
declare namespace Express {
  export interface Request {
    proxied: boolean;
    body: any;
    rawBody: Buffer;
    stringBody: string;
    // store the route path matched by the wildcard route
    effectiveRoute: string;
  }
  export interface Response {
    body: any;
    routeUUID: string;
    routeResponseUUID: string;
  }
}

declare module 'node:http' {
  export interface Server {
    kill: (callback: () => void) => void;
  }
  export interface IncomingMessage {
    proxied: boolean;
    body: any;
    rawBody: Buffer;
    stringBody: string;
    // store the route path matched by the wildcard route
    effectiveRoute: string;
  }
  export interface ServerResponse {
    body: any;
    routeUUID: string;
    routeResponseUUID: string;
  }
}

declare module 'node:https' {
  export interface Server {
    kill: (callback: () => void) => void;
  }
}
