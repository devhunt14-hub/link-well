import { Server as SocketIOServer } from 'socket.io';

let ioInstance: SocketIOServer | null = null;

export function setSocketServer(io: SocketIOServer) {
  ioInstance = io;
}

export function getSocketServer(): SocketIOServer | null {
  return ioInstance;
}

export function emitToUser(userId: string, event: string, data: unknown) {
  if (!ioInstance) return;
  ioInstance.to(`user:${userId}`).emit(event, data);
}
